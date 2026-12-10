import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

/**
 * Single-use hashed OTP for gate check-in fallback when a QR pass cannot be scanned.
 * Plaintext OTPs are never persisted, logged, or returned in API responses.
 */
const checkInOtpSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventGuestId: { type: Schema.Types.ObjectId, ref: "EventGuest", required: true },
    functionId: { type: Schema.Types.ObjectId, ref: "EventSession" },
    otpHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    locked: { type: Boolean, default: false },
    usedAt: { type: Date },
    invalidatedAt: { type: Date },
    staffUserId: { type: Schema.Types.ObjectId, ref: "User" },
    deviceLabel: { type: String },
  },
  { ...baseSchemaOptions(["otpHash"]), collection: "checkInOtps" }
);

checkInOtpSchema.index({ organizationId: 1, eventId: 1, eventGuestId: 1, functionId: 1, createdAt: -1 });
checkInOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });
checkInOtpSchema.plugin(tenantGuardPlugin);

export type CheckInOtpDoc = HydratedDocument<InferSchemaType<typeof checkInOtpSchema>>;
export const CheckInOtp = model("CheckInOtp", checkInOtpSchema);
