import { HydratedDocument, InferSchemaType, model, models, Schema } from "mongoose";
import { baseSchemaOptions } from "../../common/utils/model";
import { SUPPORT_CHAT_RETENTION_DAYS } from "./suggestions";

export function computeChatExpiryDate(from: Date = new Date()): Date {
  return new Date(from.getTime() + SUPPORT_CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

const supportTicketSchema = new Schema(
  {
    ticketNumber: { type: String, required: true, unique: true, trim: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true, maxlength: 120 },
    createdByEmail: { type: String, required: true, trim: true, maxlength: 254 },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription" },
    packageCode: { type: String, trim: true, maxlength: 60 },
    packageName: { type: String, trim: true, maxlength: 120 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    suggestionId: { type: String, trim: true, maxlength: 80 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "medium",
    },
    status: {
      type: String,
      enum: ["open", "assigned", "in_progress", "resolved", "closed"],
      default: "open",
    },
    assignedToUserId: { type: Schema.Types.ObjectId, ref: "User" },
    assignedToName: { type: String, trim: true, maxlength: 120 },
    assignedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
    assignedAt: { type: Date },
    resolvedAt: { type: Date },
    closedAt: { type: Date },
    /** Chat messages remain active for 7 days from creation / last extension. */
    chatExpiresAt: { type: Date, required: true, default: () => computeChatExpiryDate() },
    lastMessageAt: { type: Date },
    messageCount: { type: Number, default: 0 },
  },
  { ...baseSchemaOptions(), collection: "support_tickets" }
);

supportTicketSchema.index({ organizationId: 1, createdAt: -1 });
supportTicketSchema.index({ status: 1, createdAt: -1 });
supportTicketSchema.index({ assignedToUserId: 1, status: 1, createdAt: -1 });
supportTicketSchema.index({ category: 1, createdAt: -1 });

export type SupportTicketDoc = HydratedDocument<InferSchemaType<typeof supportTicketSchema>>;
export const SupportTicket = models.SupportTicket || model("SupportTicket", supportTicketSchema);

const supportMessageSchema = new Schema(
  {
    ticketId: { type: Schema.Types.ObjectId, ref: "SupportTicket", required: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    senderUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    senderName: { type: String, required: true, trim: true, maxlength: 120 },
    senderRole: {
      type: String,
      enum: ["organizer", "admin", "support"],
      required: true,
    },
    body: { type: String, required: true, trim: true, maxlength: 4000 },
    /** Automatically expires chat messages 7 days after ticket chat window ends. */
    expiresAt: { type: Date, required: true, default: () => computeChatExpiryDate() },
  },
  { ...baseSchemaOptions(), collection: "support_messages" }
);

supportMessageSchema.index({ ticketId: 1, createdAt: 1 });
supportMessageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type SupportMessageDoc = HydratedDocument<InferSchemaType<typeof supportMessageSchema>>;
export const SupportMessage = models.SupportMessage || model("SupportMessage", supportMessageSchema);
