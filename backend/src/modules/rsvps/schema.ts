import { z } from "zod";
import { RSVP_STATUSES } from "../../common/constants/enums";
import { objectIdSchema } from "../../common/validators/common";

export const requirementsSchema = z
  .object({
    dietaryPreference: z.enum(["vegetarian", "non_vegetarian", "vegan", "jain", "other"]),
    dietaryNotes: z.string().max(1000),
    needsAccommodation: z.boolean(),
    accommodationNotes: z.string().max(1000),
    needsTransport: z.boolean(),
    arrivalDetails: z.string().max(1000),
    specialRequests: z.string().max(2000),
  })
  .partial();

export const updateRsvpSchema = z.object({
  status: z.enum(RSVP_STATUSES),
  /** Total people attending including the guest (contract `count`). */
  count: z.number().int().min(0).max(51).optional(),
  attendingSessionIds: z.array(objectIdSchema).max(30).optional(),
  functions: z
    .array(
      z.object({
        sessionId: objectIdSchema,
        status: z.enum(["attending", "declined", "maybe"]),
        adultsCount: z.number().int().min(0).max(50).default(1),
        childrenCount: z.number().int().min(0).max(50).default(0),
      })
    )
    .max(30)
    .optional(),
  requirements: requirementsSchema.optional(),
  source: z.enum(["manual_staff_entry", "phone_call"]).default("manual_staff_entry"),
  reason: z.string().max(500).optional(),
});

export const listRsvpsQuerySchema = z.object({
  eventId: objectIdSchema.optional(),
  status: z.enum(RSVP_STATUSES).optional(),
  sessionId: objectIdSchema.optional(),
  search: z.string().max(100).optional(),
});

export const guestPortalRsvpSchema = z.object({
  functions: z
    .array(
      z.object({
        sessionId: objectIdSchema,
        status: z.enum(["attending", "declined", "maybe"]),
        adultsCount: z.number().int().min(0).max(50).default(1),
        childrenCount: z.number().int().min(0).max(50).default(0),
      })
    )
    .min(1)
    .max(30),
  adultsCount: z.number().int().min(0).max(50).optional(),
  childrenCount: z.number().int().min(0).max(50).optional(),
  needsAccommodation: z.boolean().optional(),
  accommodationNotes: z.string().max(1000).optional(),
  accommodationCheckIn: z.string().datetime().optional(),
  accommodationCheckOut: z.string().datetime().optional(),
  needsTransport: z.boolean().optional(),
  pickupLocation: z.string().max(300).optional(),
  pickupTime: z.string().datetime().optional(),
  arrivalDetails: z.string().max(1000).optional(),
  specialRequests: z.string().max(2000).optional(),
});

export const updateLogisticsSchema = z.object({
  accommodationStatus: z.enum(["none", "requested", "assigned", "confirmed"]).optional(),
  assignedHotel: z.string().max(200).optional(),
  assignedRoom: z.string().max(100).optional(),
  transportStatus: z.enum(["none", "requested", "assigned", "confirmed"]).optional(),
  assignedVehicle: z.string().max(200).optional(),
  assignedDriver: z.string().max(200).optional(),
  notifyGuest: z.boolean().default(false),
});

export const followUpSettingsSchema = z
  .object({
    enabled: z.boolean(),
    templateId: objectIdSchema.nullable(),
    detailsTemplateId: objectIdSchema.nullable(),
    stayTemplateId: objectIdSchema.nullable(),
  })
  .partial();

export const callOutcomeSchema = z.object({
  outcome: z.enum(["attending", "declined", "maybe", "no_answer"]),
  count: z.number().int().min(1).max(51).optional(),
  sessionIds: z.array(objectIdSchema).max(30).optional(),
  stay: z.enum(["accommodation", "transport", "both", "none"]).optional(),
  notes: z.string().trim().max(500).optional(),
});

export type RequirementsInput = z.infer<typeof requirementsSchema>;
export type UpdateRsvpInput = z.infer<typeof updateRsvpSchema>;
export type GuestPortalRsvpInput = z.infer<typeof guestPortalRsvpSchema>;
export type UpdateLogisticsInput = z.infer<typeof updateLogisticsSchema>;
