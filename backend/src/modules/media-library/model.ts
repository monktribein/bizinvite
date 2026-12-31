import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

/** An invitation card or video the organizer keeps for one event. Files live in the campaignMedia bucket. */
const mediaAssetSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    kind: { type: String, enum: ["card", "video"], required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    fileId: { type: Schema.Types.ObjectId, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    durationSeconds: { type: Number },
    /** Copy of the video with the subtitles written into the picture. */
    captionedFileId: { type: Schema.Types.ObjectId },
    cues: { type: [{ _id: false, start: Number, end: Number, text: { type: String, maxlength: 200 } }], default: undefined },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...baseSchemaOptions(), collection: "mediaAssets" }
);
mediaAssetSchema.index({ organizationId: 1, eventId: 1, createdAt: -1 });
mediaAssetSchema.plugin(tenantGuardPlugin);

export type MediaAssetDoc = HydratedDocument<InferSchemaType<typeof mediaAssetSchema>>;
export const MediaAsset = model("MediaAsset", mediaAssetSchema);
