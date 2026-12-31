import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { SESSION_STATUSES } from "../../common/constants/enums";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

/** A function within a multi-function event (Mehendi, Sangeet, Reception...). */
const eventSessionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, maxlength: 2000 },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    venueName: { type: String },
    venueAddress: { type: String },
    googleMapsUrl: { type: String },
    timezone: { type: String },
    status: { type: String, enum: SESSION_STATUSES, default: "scheduled" },
    dressCode: { type: String },
    capacity: { type: Number, min: 0 },
    /** Host artwork for this function's invitation card (campaignMedia bucket). Without it a card is generated. */
    cardMediaId: { type: Schema.Types.ObjectId },
    /** Host video for this function (campaignMedia bucket), used when invitations go out as videos per function. */
    videoMediaId: { type: Schema.Types.ObjectId },
  },
  { ...baseSchemaOptions(), collection: "eventSessions" }
);

eventSessionSchema.index({ organizationId: 1, eventId: 1, startTime: 1 });
eventSessionSchema.plugin(tenantGuardPlugin);

export type EventSessionDoc = HydratedDocument<InferSchemaType<typeof eventSessionSchema>>;
export const EventSession = model("EventSession", eventSessionSchema);

export function toSessionDto(s: EventSessionDoc) {
  return {
    id: s.id as string,
    eventId: String(s.eventId),
    name: s.name,
    description: s.description ?? undefined,
    startTime: s.startTime.toISOString(),
    endTime: s.endTime.toISOString(),
    venueName: s.venueName ?? undefined,
    venueAddress: s.venueAddress ?? undefined,
    googleMapsUrl: s.googleMapsUrl ?? undefined,
    timezone: s.timezone ?? undefined,
    status: s.status ?? "scheduled",
    dressCode: s.dressCode ?? undefined,
    capacity: s.capacity ?? undefined,
    hasCustomCard: Boolean(s.cardMediaId),
    cardMediaId: s.cardMediaId ? String(s.cardMediaId) : undefined,
    videoMediaId: s.videoMediaId ? String(s.videoMediaId) : undefined,
  };
}
