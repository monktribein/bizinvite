import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

export const VOICE_CALL_STATUSES = ["queued", "in_progress", "completed", "failed", "escalated", "cancelled"] as const;
export const VOICE_CALL_OUTCOMES = ["attending", "declined", "unclear", "no_answer", "busy", "opted_out"] as const;

const voiceCallSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    guestId: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    guestName: { type: String, required: true },
    mobile: { type: String, required: true },
    language: { type: String, enum: ["hi", "en"], default: "hi" },
    attemptNumber: { type: Number, default: 1, min: 1 },
    status: { type: String, enum: VOICE_CALL_STATUSES, default: "queued" },
    outcome: { type: String, enum: VOICE_CALL_OUTCOMES },
    reportedHeadcount: { type: Number, min: 0 },
    transcript: { type: String, maxlength: 8000 },
    provider: { type: String, default: "mock" },
    providerCallId: { type: String },
    calledAt: { type: Date },
    completedAt: { type: Date },
    errorMessage: { type: String },
  },
  { ...baseSchemaOptions(), collection: "voiceCalls" }
);

voiceCallSchema.index({ organizationId: 1, eventId: 1, createdAt: -1 });
voiceCallSchema.index({ organizationId: 1, eventGuestId: 1, attemptNumber: 1 });
voiceCallSchema.plugin(tenantGuardPlugin);

export type VoiceCallDoc = HydratedDocument<InferSchemaType<typeof voiceCallSchema>>;
export const VoiceCall = model("VoiceCall", voiceCallSchema);

export const TICKET_SOURCES = ["voice_escalation", "whatsapp_assistant"] as const;
export const TICKET_STATUSES = ["open", "in_progress", "resolved"] as const;

const supportTicketSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event" },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest" },
    guestId: { type: Schema.Types.ObjectId, ref: "Guest" },
    guestName: { type: String },
    mobile: { type: String },
    source: { type: String, enum: TICKET_SOURCES, required: true },
    status: { type: String, enum: TICKET_STATUSES, default: "open" },
    subject: { type: String, required: true, maxlength: 200 },
    question: { type: String, maxlength: 4000 },
    transcript: { type: String, maxlength: 8000 },
    resolutionNotes: { type: String, maxlength: 2000 },
    resolvedAt: { type: Date },
  },
  { ...baseSchemaOptions(), collection: "supportTickets" }
);

supportTicketSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
supportTicketSchema.plugin(tenantGuardPlugin);

export type SupportTicketDoc = HydratedDocument<InferSchemaType<typeof supportTicketSchema>>;
export const SupportTicket = model("SupportTicket", supportTicketSchema);
