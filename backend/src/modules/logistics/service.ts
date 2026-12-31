import { Errors } from "../../common/errors/app-error";
import { CROSS_TENANT, isDuplicateKeyError, toObjectId } from "../../common/utils/model";
import { Event } from "../events/model";
import { EventGuest } from "../guests/model";
import { GuestRequirement } from "../rsvps/model";
import { sendSessionMessage } from "../conversations/whatsapp.client";
import { phoneNumberIdFor } from "../conversations/messaging.service";
import { computeTripWindows, windowsOverlap } from "./buffer";
import { Driver, HotelRoom, TransportTrip, TripLegType } from "./model";
import { notifyTripGuests, vehicleDescription } from "./notify";
import { saveCampaignMedia } from "../campaigns/media";
import type { ActorContext } from "../../common/utils/context";

/** Guests of a trip or room. The tenant guard also applies to populated queries. */
function withGuest(path: string, organizationId: unknown) {
  return { path, match: { organizationId }, populate: { path: "guestId", select: "name mobile city", match: { organizationId } } };
}

export async function listDrivers(organizationId: string, eventId?: string) {
  const filter: Record<string, unknown> = { organizationId };
  if (eventId) filter.eventId = eventId;
  return Driver.find(filter).sort({ createdAt: -1 }).lean();
}

export async function createDriver(
  organizationId: string,
  input: {
    eventId: string;
    name: string;
    phone: string;
    vehicleType: "cab" | "suv" | "bus_20_plus";
    vehicleNumber?: string;
    vehicleBrand?: string;
    vehicleModel?: string;
    seatCapacity: number;
  }
) {
  const event = await Event.findOne({ _id: input.eventId, organizationId });
  if (!event) throw Errors.notFound("Event");
  return Driver.create({
    organizationId,
    eventId: input.eventId,
    name: input.name,
    phone: input.phone,
    vehicleType: input.vehicleType,
    vehicleNumber: input.vehicleNumber,
    vehicleBrand: input.vehicleBrand,
    vehicleModel: input.vehicleModel,
    seatCapacity: input.seatCapacity,
  });
}

export async function setDriverPhoto(
  actor: ActorContext,
  driverId: string,
  file: { buffer: Buffer; mimetype: string; originalname: string; size: number }
) {
  const driver = await Driver.findOne({ _id: driverId, organizationId: actor.organizationId });
  if (!driver) throw Errors.notFound("Driver");
  if (!file.mimetype.startsWith("image/")) throw Errors.validation("The car photo must be a JPEG or PNG image", { file: ["Choose an image"] });
  const saved = await saveCampaignMedia(actor, file);
  driver.set("photoFileId", toObjectId(saved.id));
  await driver.save();
  return driver.toJSON();
}

export async function listTrips(organizationId: string, eventId?: string, legType?: TripLegType) {
  const filter: Record<string, unknown> = { organizationId };
  if (eventId) filter.eventId = eventId;
  if (legType) filter.legType = legType;
  return TransportTrip.find(filter)
    .populate(withGuest("eventGuestIds", organizationId))
    .sort({ landingOrScheduledAt: 1 })
    .lean();
}

export async function createTrip(
  organizationId: string,
  input: {
    eventId: string;
    sessionId?: string;
    legType: TripLegType;
    driverId: string;
    eventGuestIds: string[];
    guestCount: number;
    pickupLocation: string;
    dropLocation: string;
    landingOrScheduledAt: string;
    estimatedDurationMinutes?: number;
    notes?: string;
  }
) {
  const driver = await Driver.findOne({ _id: input.driverId, organizationId, status: "active" });
  if (!driver) throw Errors.notFound("Driver");

  if (input.legType === "home_to_event_bus" && (driver.vehicleType !== "bus_20_plus" || driver.seatCapacity < 20)) {
    throw Errors.validation("Home-to-event shuttle requires a Bus / Travels vehicle with 20+ seats", {
      driverId: ["Select a 20+ seater Bus / Travels"],
    });
  }
  if (input.guestCount > driver.seatCapacity) {
    throw Errors.validation(`Selected vehicle has ${driver.seatCapacity} seats, cannot fit ${input.guestCount} guests`, {
      guestCount: [`Max ${driver.seatCapacity} seats for this vehicle`],
    });
  }

  const known = await EventGuest.countDocuments({ organizationId, eventId: input.eventId, _id: { $in: input.eventGuestIds } });
  if (driver.eventId.toString() !== input.eventId || known !== new Set(input.eventGuestIds).size) {
    throw Errors.validation("The driver and guests must belong to this event", { eventGuestIds: ["Unknown guest or driver"] });
  }

  const landingDate = new Date(input.landingOrScheduledAt);
  const windows = computeTripWindows(landingDate, input.estimatedDurationMinutes ?? 45);

  // Enforce 30-min pre-pickup & 30-min post-drop buffer on the same driver.
  const activeDriverTrips = await TransportTrip.find({
    organizationId,
    driverId: driver._id,
    status: { $in: ["scheduled", "picked_up"] },
  }).lean();

  const conflict = activeDriverTrips.find((t) =>
    windowsOverlap(windows.bufferStartAt, windows.bufferEndAt, new Date(t.bufferStartAt), new Date(t.bufferEndAt))
  );
  if (conflict) {
    throw Errors.conflict(
      `Driver ${driver.name} is busy until ${new Date(conflict.bufferEndAt).toLocaleTimeString()} (includes 30 min pre-pickup and 30 min post-drop buffer).`
    );
  }

  const trip = await TransportTrip.create({
    organizationId,
    eventId: input.eventId,
    sessionId: input.sessionId,
    legType: input.legType,
    driverId: driver._id,
    driverName: driver.name,
    driverPhone: driver.phone,
    vehicleType: driver.vehicleType,
    vehicleNumber: driver.vehicleNumber,
    vehicleBrand: driver.vehicleBrand,
    vehicleModel: driver.vehicleModel,
    seatCapacity: driver.seatCapacity,
    eventGuestIds: input.eventGuestIds,
    guestCount: input.guestCount,
    pickupLocation: input.pickupLocation,
    dropLocation: input.dropLocation,
    landingOrScheduledAt: landingDate,
    dispatchAt: windows.dispatchAt,
    estimatedDropAt: windows.estimatedDropAt,
    bufferStartAt: windows.bufferStartAt,
    bufferEndAt: windows.bufferEndAt,
    notes: input.notes,
  });

  // Sync summary fields onto GuestRequirement for each guest.
  for (const eventGuestId of input.eventGuestIds) {
    await GuestRequirement.findOneAndUpdate(
      { organizationId, eventGuestId },
      {
        $set: {
          eventId: input.eventId,
          needsTransport: true,
          transportStatus: "assigned",
          assignedDriver: `${driver.name} (${driver.phone})`,
          assignedVehicle: [vehicleDescription(driver), driver.vehicleNumber].filter(Boolean).join(" • "),
          pickupLocation: input.pickupLocation,
          pickupTime: landingDate,
        },
      },
      { upsert: true }
    );
  }

  const notifications = await notifyTripGuests(organizationId, trip.id as string);
  return { ...trip.toJSON(), notifications };
}

export async function listRooms(organizationId: string, eventId?: string) {
  const filter: Record<string, unknown> = { organizationId };
  if (eventId) filter.eventId = eventId;
  return HotelRoom.find(filter)
    .populate(withGuest("assignedGuestIds", organizationId))
    .sort({ hotelName: 1, roomNumber: 1 })
    .lean();
}

export async function createRoom(
  organizationId: string,
  input: { eventId: string; hotelName: string; roomNumber: string; capacity: 2 | 3; notes?: string }
) {
  return HotelRoom.create({
    organizationId,
    eventId: input.eventId,
    hotelName: input.hotelName,
    roomNumber: input.roomNumber,
    capacity: input.capacity,
    notes: input.notes,
  });
}

export async function allocateGuestsToRoom(
  organizationId: string,
  roomId: string,
  input: { eventGuestIds: string[]; paxCount?: number }
) {
  const room = await HotelRoom.findOne({ _id: roomId, organizationId });
  if (!room) throw Errors.notFound("Hotel room");

  const nextPax = input.paxCount ?? input.eventGuestIds.length;
  if (nextPax > room.capacity) {
    throw Errors.validation(`Room ${room.roomNumber} has capacity ${room.capacity}, cannot assign ${nextPax} guests`, {
      paxCount: [`Maximum ${room.capacity} guests per room`],
    });
  }

  // Guests moved out of this room must not keep its number.
  const staying = new Set(input.eventGuestIds);
  const movedOut = room.assignedGuestIds.map(String).filter((id: string) => !staying.has(id));
  if (movedOut.length) {
    await GuestRequirement.updateMany(
      { organizationId, eventGuestId: { $in: movedOut }, assignedHotel: room.hotelName, assignedRoom: room.roomNumber },
      { $set: { accommodationStatus: "requested" }, $unset: { assignedHotel: 1, assignedRoom: 1 } }
    );
  }

  room.set({
    notifications: [],
    assignedGuestIds: input.eventGuestIds,
    assignedPax: nextPax,
  });
  await room.save();

  for (const eventGuestId of input.eventGuestIds) {
    await GuestRequirement.findOneAndUpdate(
      { organizationId, eventGuestId },
      {
        $set: {
          eventId: room.eventId,
          needsAccommodation: true,
          accommodationStatus: "assigned",
          assignedHotel: room.hotelName,
          assignedRoom: room.roomNumber,
        },
      },
      { upsert: true }
    );
  }
  return room.toJSON();
}

export async function updateRoom(
  organizationId: string,
  roomId: string,
  input: { hotelName?: string; roomNumber?: string; roomType?: string; checkInAt?: string | null }
) {
  const room = await HotelRoom.findOne({ _id: roomId, organizationId });
  if (!room) throw Errors.notFound("Hotel room");
  const before = { hotelName: room.hotelName as string, roomNumber: room.roomNumber as string };

  if (input.hotelName !== undefined) room.set("hotelName", input.hotelName);
  if (input.roomNumber !== undefined) room.set({ roomNumber: input.roomNumber, placeholderNumber: false });
  if (input.roomType !== undefined) room.set("roomType", input.roomType || undefined);
  if (input.checkInAt !== undefined) room.set("checkInAt", input.checkInAt ? new Date(input.checkInAt) : undefined);
  // What was sent earlier no longer describes this room.
  if (room.isModified()) room.set("notifications", []);
  try {
    await room.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) throw Errors.conflict(`Room ${input.roomNumber ?? before.roomNumber} already exists in this hotel`);
    throw err;
  }

  await GuestRequirement.updateMany(
    { organizationId, eventGuestId: { $in: room.assignedGuestIds }, assignedHotel: before.hotelName, assignedRoom: before.roomNumber },
    { $set: { assignedHotel: room.hotelName, assignedRoom: room.roomNumber } }
  );
  return room.toJSON();
}

/**
 * Splits totalPax into rooms following 2+2+1 (2_per_room) or 3+2 (3_per_room_if_comfortable).
 */
export async function autoArrangeRooms(
  organizationId: string,
  input: {
    eventId: string;
    hotelName: string;
    eventGuestIds: string[];
    totalPax: number;
    sharingMode: "2_per_room" | "3_per_room_if_comfortable";
    roomPrefix?: string;
  }
) {
  const maxPerRoom = input.sharingMode === "3_per_room_if_comfortable" ? 3 : 2;
  const distribution: number[] = [];
  let remaining = input.totalPax;
  while (remaining > 0) {
    const take = Math.min(maxPerRoom, remaining);
    distribution.push(take);
    remaining -= take;
  }

  const createdRooms = [];
  let guestCursor = 0;
  const baseStamp = String(Date.now()).slice(-4);
  for (let i = 0; i < distribution.length; i++) {
    const paxInRoom = distribution[i];
    const slice = input.eventGuestIds.slice(guestCursor, guestCursor + Math.max(1, Math.min(paxInRoom, input.eventGuestIds.length - guestCursor)));
    guestCursor += slice.length;
    const roomNumber = `${input.roomPrefix || "RM"}-${baseStamp}-${i + 1}`;
    const room = await HotelRoom.create({
      organizationId,
      eventId: input.eventId,
      hotelName: input.hotelName,
      roomNumber,
      capacity: maxPerRoom,
      assignedGuestIds: slice,
      assignedPax: paxInRoom,
      placeholderNumber: true,
    });
    for (const egId of slice) {
      await GuestRequirement.findOneAndUpdate(
        { organizationId, eventGuestId: egId },
        {
          $set: {
            eventId: input.eventId,
            needsAccommodation: true,
            accommodationStatus: "assigned",
            assignedHotel: input.hotelName,
            assignedRoom: roomNumber,
          },
        },
        { upsert: true }
      );
    }
    createdRooms.push(room.toJSON());
  }

  return {
    pattern: distribution.join("+"),
    rooms: createdRooms,
  };
}

export async function sendDeparturePrompts(organizationId: string, eventId: string, eventGuestIds?: string[]) {
  const filter: Record<string, unknown> = { organizationId, eventId };
  if (eventGuestIds && eventGuestIds.length > 0) {
    filter._id = { $in: eventGuestIds };
  }
  const invitations = await EventGuest.find(filter)
    .populate({ path: "guestId", select: "name mobile optedOut", match: { organizationId } })
    .limit(200)
    .lean();

  let phoneNumberId: string | undefined;
  try {
    phoneNumberId = await phoneNumberIdFor(organizationId);
  } catch {
    phoneNumberId = undefined;
  }

  let prompted = 0;
  for (const inv of invitations) {
    const guest = inv.guestId as unknown as { name?: string; mobile?: string; optedOut?: boolean } | null;
    await GuestRequirement.findOneAndUpdate(
      { organizationId, eventGuestId: inv._id },
      { $set: { eventId, departureNotificationSentAt: new Date() } },
      { upsert: true }
    );
    if (phoneNumberId && guest?.mobile && !guest.optedOut) {
      try {
        await sendSessionMessage({
          phoneNumberId,
          to: guest.mobile.replace(/[^\d]/g, ""),
          text: `Namaste ${guest.name || "Guest"}, did you want transportation from the event/pickup location to your station or airport? Please confirm on your NimantranAI invitation link.`,
        });
      } catch {
        // Never fail bulk prompt if one WhatsApp session window isn't open
      }
    }
    prompted++;
  }

  return { prompted };
}

/** Public Driver Portal: resolves driver by token and returns assigned trips. */
export async function getDriverPortal(driverToken: string) {
  const driver = await Driver.findOne({ driverToken, status: "active" }).setOptions(CROSS_TENANT);
  if (!driver) throw Errors.notFound("Driver portal link");

  const trips = await TransportTrip.find({
    organizationId: driver.organizationId,
    driverId: driver._id,
    status: { $ne: "cancelled" },
  })
    .setOptions(CROSS_TENANT)
    .populate(withGuest("eventGuestIds", driver.organizationId))
    .sort({ landingOrScheduledAt: 1 })
    .lean();

  return { driver, trips };
}

export async function updateDriverTripStatus(
  driverToken: string,
  tripId: string,
  action: "picked_up" | "dropped"
) {
  const driver = await Driver.findOne({ driverToken, status: "active" }).setOptions(CROSS_TENANT);
  if (!driver) throw Errors.notFound("Driver portal link");

  const trip = await TransportTrip.findOne({
    _id: tripId,
    driverId: driver._id,
    organizationId: driver.organizationId,
  }).setOptions(CROSS_TENANT);
  if (!trip) throw Errors.notFound("Trip");

  const now = new Date();
  if (action === "picked_up") {
    trip.set({ status: "picked_up", pickedUpAt: now });
  } else {
    trip.set({ status: "dropped", droppedAt: now, pickedUpAt: trip.pickedUpAt ?? now });
    for (const egId of trip.eventGuestIds) {
      await GuestRequirement.updateOne(
        { organizationId: driver.organizationId, eventGuestId: egId },
        { $set: { transportStatus: "confirmed" } }
      ).setOptions(CROSS_TENANT);
    }
  }
  await trip.save();
  return trip.toJSON();
}

export async function listEventLogisticsOverview(organizationId: string, eventId: string) {
  const [drivers, trips, rooms, requirements] = await Promise.all([
    listDrivers(organizationId, eventId),
    listTrips(organizationId, eventId),
    listRooms(organizationId, eventId),
    GuestRequirement.find({ organizationId, eventId })
      .populate(withGuest("eventGuestId", organizationId))
      .lean(),
  ]);
  return { drivers, trips, rooms, requirements };
}
