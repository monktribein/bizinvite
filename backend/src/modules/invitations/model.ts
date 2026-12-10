import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

export const CARD_LANGUAGES = ["en", "hi", "bilingual"] as const;
export const ASSET_STATUSES = ["queued", "processing", "ready", "failed"] as const;
export const TEMPLATE_CATEGORIES = ["wedding", "corporate", "spiritual"] as const;

/** Global read-only sample card templates (data + theme, never editable by tenants). */
const systemCardTemplateSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: String, enum: TEMPLATE_CATEGORIES, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    layoutId: { type: String, required: true, default: "royal-frame" },
    theme: {
      bgColor: { type: String, required: true },
      cardColor: { type: String, required: true },
      accentColor: { type: String, required: true },
      textColor: { type: String, required: true },
      borderColor: { type: String, required: true },
      headingFont: { type: String, default: "Georgia, serif" },
      bodyFont: { type: String, default: "Georgia, serif" },
    },
    supportedFields: { type: [String], default: [] },
    supportedLanguages: { type: [String], default: ["en", "hi", "bilingual"] },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { ...baseSchemaOptions(), collection: "systemCardTemplates" }
);
systemCardTemplateSchema.index({ category: 1, isActive: 1, sortOrder: 1 });
export type SystemCardTemplateDoc = HydratedDocument<InferSchemaType<typeof systemCardTemplateSchema>>;
export const SystemCardTemplate = model("SystemCardTemplate", systemCardTemplateSchema);

const invitationCardTemplateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    language: { type: String, enum: CARD_LANGUAGES, default: "bilingual" },
    artwork: {
      type: new Schema(
        {
          fileId: { type: Schema.Types.ObjectId, required: true },
          mimeType: { type: String, required: true },
          filename: { type: String, required: true },
          size: { type: Number, required: true },
        },
        { _id: false }
      ),
      default: undefined,
    },
    accentColor: { type: String, default: "#7c2d12" },
    textColor: { type: String, default: "#1e293b" },
    greetingText: { type: String, maxlength: 500 },
    footerText: { type: String, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...baseSchemaOptions(), collection: "invitationCardTemplates" }
);

invitationCardTemplateSchema.index({ organizationId: 1, eventId: 1, createdAt: -1 });
invitationCardTemplateSchema.plugin(tenantGuardPlugin);

export type InvitationCardTemplateDoc = HydratedDocument<InferSchemaType<typeof invitationCardTemplateSchema>>;
export const InvitationCardTemplate = model("InvitationCardTemplate", invitationCardTemplateSchema);

const invitationAssetSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: "Campaign" },
    /** Normalized key ("default" when campaignId is absent) for unique indexing. */
    campaignKey: { type: String, required: true, default: "default" },
    templateId: { type: Schema.Types.ObjectId, ref: "InvitationCardTemplate", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    guestId: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    guestName: { type: String, required: true },
    status: { type: String, enum: ASSET_STATUSES, default: "queued" },
    fileId: { type: Schema.Types.ObjectId },
    mimeType: { type: String },
    contentHash: { type: String },
    fallbackText: { type: String },
    fallbackUrl: { type: String },
    errorMessage: { type: String },
    renderedAt: { type: Date },
  },
  { ...baseSchemaOptions(), collection: "invitationAssets" }
);

invitationAssetSchema.index({ organizationId: 1, eventId: 1, campaignKey: 1, eventGuestId: 1 }, { unique: true });
invitationAssetSchema.index({ organizationId: 1, eventId: 1, status: 1 });
invitationAssetSchema.plugin(tenantGuardPlugin);

export type InvitationAssetDoc = HydratedDocument<InferSchemaType<typeof invitationAssetSchema>>;
export const InvitationAsset = model("InvitationAsset", invitationAssetSchema);
