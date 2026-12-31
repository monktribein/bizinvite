import crypto from "node:crypto";
import { HydratedDocument, InferSchemaType, model, models, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

export const VEHICLE_TYPES = ["cab", "suv", "bus_20_plus"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const TRIP_LEG_TYPES = [
  "arrival_pickup",
  "hotel_to_event",
  "home_to_event_bus",
  "return_to_hotel",
  "departure_drop",
] as const;
export type TripLegType = (typeof TRIP_LEG_TYPES)[number];

export const TRIP_STATUSES = ["scheduled", "picked_up", "dropped", "cancelled"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

const driverSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    vehicleType: { type: String, enum: VEHICLE_TYPES, default: "cab" },
    vehicleNumber: { type: String, trim: true, maxlength: 40 },
    seatCapacity: { type: Number, required: true, min: 1, max: 100, default: 4 },
    vehicleBrand: { type: String, trim: true, maxlength: 60 },
    vehicleModel: { type: String, trim: true, maxlength: 60 },
    /** Car photo in the campaignMedia bucket. */
    photoFileId: { type: Schema.Types.ObjectId },
    driverToken: {
      type: String,
      required: true,
      unique: true,
      default: () => crypto.randomBytes(18).toString("hex"),
    },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
  },
  { ...baseSchemaOptions(), collection: "drivers" }
);

driverSchema.index({ organizationId: 1, eventId: 1, status: 1 });
driverSchema.plugin(tenantGuardPlugin);

export type DriverDoc = HydratedDocument<InferSchemaType<typeof driverSchema>>;
export const Driver = models.Driver || model("Driver", driverSchema);

const transportTripSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: "Session" },
    legType: { type: String, enum: TRIP_LEG_TYPES, required: true },
    driverId: { type: Schema.Types.ObjectId, ref: "Driver", required: true },
    driverName: { type: String, required: true, trim: true, maxlength: 120 },
    driverPhone: { type: String, required: true, trim: true, maxlength: 30 },
    vehicleType: { type: String, enum: VEHICLE_TYPES, required: true },
    vehicleNumber: { type: String, trim: true, maxlength: 40 },
    vehicleBrand: { type: String, trim: true, maxlength: 60 },
    vehicleModel: { type: String, trim: true, maxlength: 60 },
    seatCapacity: { type: Number, required: true, min: 1, max: 100 },
    eventGuestIds: [{ type: Schema.Types.ObjectId, ref: "EventGuest", required: true }],
    guestCount: { type: Number, required: true, min: 1, default: 1 },
    pickupLocation: { type: String, required: true, trim: true, maxlength: 300 },
    dropLocation: { type: String, required: true, trim: true, maxlength: 300 },
    /** Flight/train landing time or scheduled pickup time. */
    landingOrScheduledAt: { type: Date, required: true },
    /** Driver must arrive/dispatch 30 minutes before landingOrScheduledAt. */
    dispatchAt: { type: Date, required: true },
    estimatedDropAt: { type: Date, required: true },
    /** 30 min before pickup through 30 min after drop for conflict prevention. */
    bufferStartAt: { type: Date, required: true },
    bufferEndAt: { type: Date, required: true },
    status: { type: String, enum: TRIP_STATUSES, default: "scheduled" },
    pickedUpAt: { type: Date },
    droppedAt: { type: Date },
    guestConfirmedPickupAt: { type: Date },
    guestConfirmedDropAt: { type: Date },
    notes: { type: String, maxlength: 1000 },
    /** Outcome of sending the driver's details to each assigned guest. */
    notifications: [{ _id: false, eventGuestId: String, guestName: String, status: String, reason: String, at: Date }],
  },
  { ...baseSchemaOptions(), collection: "transportTrips" }
);

transportTripSchema.index({ organizationId: 1, eventId: 1, legType: 1, landingOrScheduledAt: 1 });
transportTripSchema.index({ driverId: 1, status: 1, bufferStartAt: 1, bufferEndAt: 1 });
transportTripSchema.index({ eventGuestIds: 1 });
transportTripSchema.plugin(tenantGuardPlugin);

export type TransportTripDoc = HydratedDocument<InferSchemaType<typeof transportTripSchema>>;
export const TransportTrip = models.TransportTrip || model("TransportTrip", transportTripSchema);

const hotelRoomSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    hotelName: { type: String, required: true, trim: true, maxlength: 200 },
    roomNumber: { type: String, required: true, trim: true, maxlength: 60 },
    /** Default 2 beds per room; 3 when guests are comfortable with 3-person sharing. */
    capacity: { type: Number, enum: [2, 3], default: 2 },
    assignedGuestIds: [{ type: Schema.Types.ObjectId, ref: "EventGuest" }],
    assignedPax: { type: Number, default: 0, min: 0 },
    guestConfirmedAt: { type: Date },
    guestConfirmedByName: { type: String, trim: true, maxlength: 120 },
    notes: { type: String, maxlength: 500 },
    roomType: { type: String, trim: true, maxlength: 80 },
    checkInAt: { type: Date },
    /** Set by auto-arrange until the hotel's real room number is entered. */
    placeholderNumber: { type: Boolean, default: false },
    /** Outcome of sending the room details to each guest in the room. */
    notifications: [{ _id: false, eventGuestId: String, guestName: String, status: String, reason: String, at: Date }],
  },
  { ...baseSchemaOptions(), collection: "hotelRooms" }
);

hotelRoomSchema.index({ organizationId: 1, eventId: 1, hotelName: 1, roomNumber: 1 }, { unique: true });
hotelRoomSchema.plugin(tenantGuardPlugin);

export type HotelRoomDoc = HydratedDocument<InferSchemaType<typeof hotelRoomSchema>>;
export const HotelRoom = models.HotelRoom || model("HotelRoom", hotelRoomSchema);
