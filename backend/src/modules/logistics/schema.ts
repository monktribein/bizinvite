import { z } from "zod";
import { objectIdSchema } from "../../common/validators/common";
import { TRIP_LEG_TYPES, VEHICLE_TYPES } from "./model";

export const createDriverSchema = z
  .object({
    eventId: objectIdSchema,
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(30),
    vehicleType: z.enum(VEHICLE_TYPES).default("cab"),
    vehicleNumber: z.string().trim().max(40).optional(),
    vehicleBrand: z.string().trim().max(60).optional(),
    vehicleModel: z.string().trim().max(60).optional(),
    seatCapacity: z.number().int().min(1).max(100).default(4),
  })
  .refine((v) => v.vehicleType !== "bus_20_plus" || v.seatCapacity >= 20, {
    message: "Bus / Travels must have 20 or more seats",
    path: ["seatCapacity"],
  });

export const createTripSchema = z.object({
  eventId: objectIdSchema,
  sessionId: objectIdSchema.optional(),
  legType: z.enum(TRIP_LEG_TYPES),
  driverId: objectIdSchema,
  eventGuestIds: z.array(objectIdSchema).min(1, "Select at least one guest"),
  guestCount: z.number().int().min(1).max(100).default(1),
  pickupLocation: z.string().trim().min(2).max(300),
  dropLocation: z.string().trim().min(2).max(300),
  landingOrScheduledAt: z.string().datetime(),
  estimatedDurationMinutes: z.number().int().min(15).max(360).default(45),
  notes: z.string().max(1000).optional(),
});

export const createRoomSchema = z.object({
  eventId: objectIdSchema,
  hotelName: z.string().trim().min(2).max(200),
  roomNumber: z.string().trim().min(1).max(60),
  capacity: z.union([z.literal(2), z.literal(3)]).default(2),
  notes: z.string().max(500).optional(),
});

export const updateRoomSchema = z
  .object({
    hotelName: z.string().trim().min(2).max(200),
    roomNumber: z.string().trim().min(1).max(60),
    roomType: z.string().trim().max(80),
    checkInAt: z.string().datetime().nullable(),
  })
  .partial();

export const allocateRoomSchema = z.object({
  eventGuestIds: z.array(objectIdSchema).min(1),
  paxCount: z.number().int().min(1).max(3).optional(),
});

export const autoArrangeRoomsSchema = z.object({
  eventId: objectIdSchema,
  hotelName: z.string().trim().min(2).max(200),
  eventGuestIds: z.array(objectIdSchema).min(1),
  totalPax: z.number().int().min(1).max(500),
  sharingMode: z.enum(["2_per_room", "3_per_room_if_comfortable"]).default("2_per_room"),
  roomPrefix: z.string().trim().max(20).default("RM"),
});

export const departurePromptSchema = z.object({
  eventId: objectIdSchema,
  eventGuestIds: z.array(objectIdSchema).optional(),
});
