import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { RSVP_STATUSES } from "../../common/constants/enums";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

export const RSVP_SOURCES = [
  "whatsapp_flow",
  "whatsapp_button",
  "whatsapp_quick_reply",
  "whatsapp_text",
  "manual_staff_entry",
  "phone_call",
  "guest_portal",
] as const;
export type RsvpSource = (typeof RSVP_SOURCES)[number];

export const FUNCTION_RSVP_STATUSES = ["pending", "attending", "declined", "maybe", "cancelled"] as const;
export const DAILY_ATTENDANCE_STATUSES = ["pending", "attending", "declined"] as const;
export const LOGISTICS_STATUSES = ["none", "requested", "assigned", "confirmed"] as const;

const rsvpSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    guestId: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    status: { type: String, enum: RSVP_STATUSES, required: true },
    attendingCount: { type: Number, default: 0, min: 0 },
    companionsCount: { type: Number, default: 0, min: 0 },
    attendingSessionIds: [{ type: Schema.Types.ObjectId, ref: "EventSession" }],
    source: { type: String, enum: RSVP_SOURCES, required: true },
    respondedAt: { type: Date, required: true },
    updatedBy: { type: String },
    history: [
      {
        _id: false,
        previousStatus: String,
        newStatus: String,
        previousCount: Number,
        newCount: Number,
        changedAt: Date,
        changedBy: String,
        source: String,
        reason: String,
      },
    ],
  },
  { ...baseSchemaOptions(), collection: "rsvps" }
);

rsvpSchema.index({ organizationId: 1, eventGuestId: 1 }, { unique: true });
rsvpSchema.index({ organizationId: 1, eventId: 1, status: 1 });
rsvpSchema.plugin(tenantGuardPlugin);

export type RsvpDoc = HydratedDocument<InferSchemaType<typeof rsvpSchema>>;
export const Rsvp = model("Rsvp", rsvpSchema);

/** Optional per-guest requirements; only fields enabled in the event's rsvpConfig are stored. */
const guestRequirementSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    dietaryPreference: { type: String, enum: ["vegetarian", "non_vegetarian", "vegan", "jain", "other"] },
    dietaryNotes: { type: String, maxlength: 1000 },
    adultsCount: { type: Number, min: 0, max: 50 },
    childrenCount: { type: Number, min: 0, max: 50 },
    needsAccommodation: { type: Boolean },
    accommodationStatus: { type: String, enum: LOGISTICS_STATUSES, default: "none" },
    accommodationNotes: { type: String, maxlength: 1000 },
    accommodationCheckIn: { type: Date },
    accommodationCheckOut: { type: Date },
    assignedHotel: { type: String, maxlength: 200 },
    assignedRoom: { type: String, maxlength: 100 },
    needsTransport: { type: Boolean },
    transportStatus: { type: String, enum: LOGISTICS_STATUSES, default: "none" },
    pickupLocation: { type: String, maxlength: 300 },
    pickupTime: { type: Date },
    assignedVehicle: { type: String, maxlength: 200 },
    assignedDriver: { type: String, maxlength: 200 },
    arrivalDetails: { type: String, maxlength: 1000 },
    specialRequests: { type: String, maxlength: 2000 },
    accommodationComfortSharing: { type: Number, enum: [2, 3], default: 2 },
    guestOriginType: { type: String, enum: ["hotel", "home", "station_airport"], default: "hotel" },
    reachedHomeAt: { type: Date },
    returnTransportChoice: {
      type: String,
      enum: ["pending", "personal_or_friend", "reached_home", "requested_organizer_drop"],
      default: "pending",
    },
    departureNotificationSentAt: { type: Date },
    departureDropRequested: { type: Boolean, default: false },
    departureDropTime: { type: Date },
    departureDropLocation: { type: String, maxlength: 300 },
  },
  { ...baseSchemaOptions(), collection: "guestRequirements" }
);

guestRequirementSchema.index({ organizationId: 1, eventGuestId: 1 }, { unique: true });
guestRequirementSchema.index({ organizationId: 1, eventId: 1 });
guestRequirementSchema.plugin(tenantGuardPlugin);

export type GuestRequirementDoc = HydratedDocument<InferSchemaType<typeof guestRequirementSchema>>;
export const GuestRequirement = model("GuestRequirement", guestRequirementSchema);

/** Per-guest, per-function RSVP & morning-of-function daily attendance state. */
const functionRsvpSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    guestId: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: "EventSession", required: true },
    status: { type: String, enum: FUNCTION_RSVP_STATUSES, default: "pending" },
    adultsCount: { type: Number, default: 0, min: 0, max: 50 },
    childrenCount: { type: Number, default: 0, min: 0, max: 50 },
    dailyAttendanceStatus: { type: String, enum: DAILY_ATTENDANCE_STATUSES, default: "pending" },
    dailyConfirmedAt: { type: Date },
    source: { type: String, enum: RSVP_SOURCES, default: "guest_portal" },
    respondedAt: { type: Date },
    history: [
      {
        _id: false,
        previousStatus: String,
        newStatus: String,
        adultsCount: Number,
        childrenCount: Number,
        changedAt: Date,
        source: String,
        reason: String,
      },
    ],
  },
  { ...baseSchemaOptions(), collection: "functionRsvps" }
);

functionRsvpSchema.index({ organizationId: 1, eventGuestId: 1, sessionId: 1 }, { unique: true });
functionRsvpSchema.index({ organizationId: 1, eventId: 1, sessionId: 1, status: 1 });
functionRsvpSchema.plugin(tenantGuardPlugin);

export type FunctionRsvpDoc = HydratedDocument<InferSchemaType<typeof functionRsvpSchema>>;
export const FunctionRsvp = model("FunctionRsvp", functionRsvpSchema);

/** A guest the organizer's team should phone the day before a function because they never confirmed. */
const rsvpCallTaskSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    /** Function id, or "event" when the event has no functions. */
    functionKey: { type: String, required: true },
    functionName: { type: String, required: true },
    functionAt: { type: Date, required: true },
    guestName: { type: String, required: true },
    mobile: { type: String, required: true },
    status: { type: String, enum: ["pending", "done"], default: "pending" },
    outcome: { type: String, enum: ["attending", "declined", "maybe", "no_answer"] },
    callCount: { type: Number, default: 0 },
    lastCalledAt: { type: Date },
    calledBy: { type: String },
    notes: { type: String, maxlength: 500 },
  },
  { ...baseSchemaOptions(), collection: "rsvpCallTasks" }
);
rsvpCallTaskSchema.index({ organizationId: 1, eventGuestId: 1, functionKey: 1 }, { unique: true });
rsvpCallTaskSchema.index({ organizationId: 1, eventId: 1, status: 1, functionAt: 1 });
rsvpCallTaskSchema.plugin(tenantGuardPlugin);

export type RsvpCallTaskDoc = HydratedDocument<InferSchemaType<typeof rsvpCallTaskSchema>>;
export const RsvpCallTask = model("RsvpCallTask", rsvpCallTaskSchema);
