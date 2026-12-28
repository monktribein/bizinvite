import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { model, Schema } from "mongoose";
import { AppError, ErrorCodes, Errors } from "../../common/errors/app-error";
import { logger } from "../../common/utils/logger";
import { toWhatsAppNumber } from "../../common/utils/mobile";
import { env } from "../../config/env";
import { isWhatsAppDryRun } from "../../config/whatsapp";
import { sendTemplateMessage } from "../conversations/whatsapp.client";

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_ATTEMPTS = 5;

/** One document per mobile number. Only an HMAC of the code is stored. */
const signupOtpSchema = new Schema(
  {
    mobile: { type: String, required: true, unique: true },
    codeHash: { type: String },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, default: 1 },
  },
  { collection: "signupOtps" }
);
// Kept for one send window so the hourly cap survives code expiry.
signupOtpSchema.index({ lastSentAt: 1 }, { expireAfterSeconds: SEND_WINDOW_MS / 1000 });
const SignupOtp = model("SignupOtp", signupOtpSchema);

function hashCode(mobile: string, code: string): string {
  return createHmac("sha256", env.QR_SIGNING_SECRET).update(`signup:${mobile}:${code}`).digest("hex");
}

function tooManyRequests(message: string): AppError {
  return new AppError(ErrorCodes.RATE_LIMITED, message, 429);
}

function invalidCode(message: string): AppError {
  return Errors.validation(message, { otp: [message] });
}

export async function sendSignupOtp(mobile: string): Promise<{ expiresIn: number; resendIn: number; devCode?: string }> {
  const dryRun = isWhatsAppDryRun();
  // A production server that cannot deliver codes must fail, never hand them to the browser.
  if (env.NODE_ENV === "production" && (dryRun || !env.SIGNUP_OTP_TEMPLATE_NAME)) {
    logger.error("Signup OTP cannot be sent: WhatsApp or SIGNUP_OTP_TEMPLATE_NAME is not configured");
    throw Errors.whatsapp("Mobile verification is temporarily unavailable. Please contact support.");
  }

  const now = new Date();
  const code = String(randomInt(100000, 1000000));
  const next = { codeHash: hashCode(mobile, code), expiresAt: new Date(now.getTime() + OTP_TTL_MS), attempts: 0, lastSentAt: now };
  const cooldownMessage = "Please wait a minute before requesting another code.";

  const existing = await SignupOtp.findOne({ mobile });
  if (!existing) {
    try {
      await SignupOtp.create({ mobile, ...next, windowStartedAt: now, sendCount: 1 });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw tooManyRequests(cooldownMessage);
      throw err;
    }
  } else {
    if (now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS) throw tooManyRequests(cooldownMessage);
    const newWindow = now.getTime() - existing.windowStartedAt.getTime() >= SEND_WINDOW_MS;
    if (!newWindow && (existing.sendCount ?? 0) >= MAX_SENDS_PER_WINDOW) {
      throw tooManyRequests("Too many codes requested for this number. Try again in an hour.");
    }
    // Matching on lastSentAt stops two concurrent requests from both sending.
    const updated = await SignupOtp.updateOne(
      { _id: existing._id, lastSentAt: existing.lastSentAt },
      {
        $set: {
          ...next,
          windowStartedAt: newWindow ? now : existing.windowStartedAt,
          sendCount: newWindow ? 1 : (existing.sendCount ?? 0) + 1,
        },
      }
    );
    if (updated.modifiedCount === 0) throw tooManyRequests(cooldownMessage);
  }

  try {
    await sendTemplateMessage({
      to: toWhatsAppNumber(mobile),
      templateName: env.SIGNUP_OTP_TEMPLATE_NAME ?? "signup_otp",
      languageCode: env.SIGNUP_OTP_TEMPLATE_LANGUAGE,
      // Meta AUTHENTICATION templates take the code in the body and in the copy-code button.
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    });
  } catch (err) {
    logger.error({ err }, "Signup OTP send failed");
    throw Errors.whatsapp("Could not send the code. Check that this number has WhatsApp and try again.");
  }

  return {
    expiresIn: OTP_TTL_MS / 1000,
    resendIn: RESEND_COOLDOWN_MS / 1000,
    ...(dryRun && env.NODE_ENV !== "production" ? { devCode: code } : {}),
  };
}

/** Checks the code and consumes it. Throws when it is wrong, expired, used or out of attempts. */
export async function verifySignupOtp(mobile: string, code: string): Promise<void> {
  // Count the attempt atomically before comparing, so parallel guesses cannot exceed the limit.
  const doc = await SignupOtp.findOneAndUpdate(
    { mobile, codeHash: { $exists: true }, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!doc?.codeHash) throw invalidCode("Code expired or too many attempts. Request a new one.");

  if (!timingSafeEqual(Buffer.from(doc.codeHash, "hex"), Buffer.from(hashCode(mobile, code), "hex"))) {
    throw invalidCode("Incorrect code");
  }
  const consumed = await SignupOtp.updateOne({ _id: doc._id, codeHash: doc.codeHash }, { $unset: { codeHash: 1 } });
  if (consumed.modifiedCount === 0) throw invalidCode("Code already used. Request a new one.");
}
