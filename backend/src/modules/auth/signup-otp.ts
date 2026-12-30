import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { model, Schema } from "mongoose";
import { AppError, ErrorCodes, Errors } from "../../common/errors/app-error";
import { logger } from "../../common/utils/logger";
import { env } from "../../config/env";
import { sendEmail } from "../../common/utils/email";

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_ATTEMPTS = 5;

/** One document per email address. Only an HMAC of the code is stored. */
const signupOtpSchema = new Schema(
  {
    email: { type: String, required: true, unique: true },
    codeHash: { type: String },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, default: 1 },
  },
  { collection: "signupEmailOtps" }
);
// Kept for one send window so the hourly cap survives code expiry.
signupOtpSchema.index({ lastSentAt: 1 }, { expireAfterSeconds: SEND_WINDOW_MS / 1000 });
const SignupOtp = model("SignupEmailOtp", signupOtpSchema);

function hashCode(email: string, code: string): string {
  return createHmac("sha256", env.QR_SIGNING_SECRET).update(`signup:${email}:${code}`).digest("hex");
}

function tooManyRequests(message: string): AppError {
  return new AppError(ErrorCodes.RATE_LIMITED, message, 429);
}

function unavailable(message: string): AppError {
  return new AppError(ErrorCodes.SERVER_ERROR, message, 503);
}

function invalidCode(message: string): AppError {
  return Errors.validation(message, { otp: [message] });
}

export async function sendSignupOtp(email: string): Promise<{ expiresIn: number; resendIn: number; devCode?: string }> {
  const dryRun = !env.RESEND_API_KEY || !env.EMAIL_FROM;
  // A production server that cannot deliver codes must fail, never hand them to the browser.
  if (env.NODE_ENV === "production" && dryRun) {
    // Names and yes/no only, never values: shows a missing or misspelled variable.
    logger.error(
      {
        hasResendApiKey: Boolean(env.RESEND_API_KEY),
        hasEmailFrom: Boolean(env.EMAIL_FROM),
        similarNames: Object.keys(process.env).filter((name) => /resend|email/i.test(name)).map((name) => JSON.stringify(name)),
      },
      "Signup OTP cannot be sent: RESEND_API_KEY or EMAIL_FROM is not configured"
    );
    throw unavailable("Email verification is temporarily unavailable. Please contact support.");
  }

  const now = new Date();
  const code = String(randomInt(100000, 1000000));
  const next = { codeHash: hashCode(email, code), expiresAt: new Date(now.getTime() + OTP_TTL_MS), attempts: 0, lastSentAt: now };
  const cooldownMessage = "Please wait a minute before requesting another code.";

  const existing = await SignupOtp.findOne({ email });
  if (!existing) {
    try {
      await SignupOtp.create({ email, ...next, windowStartedAt: now, sendCount: 1 });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw tooManyRequests(cooldownMessage);
      throw err;
    }
  } else {
    if (now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS) throw tooManyRequests(cooldownMessage);
    const newWindow = now.getTime() - existing.windowStartedAt.getTime() >= SEND_WINDOW_MS;
    if (!newWindow && (existing.sendCount ?? 0) >= MAX_SENDS_PER_WINDOW) {
      throw tooManyRequests("Too many codes requested for this email. Try again in an hour.");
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

  if (!dryRun) {
    try {
      await sendEmail(email, "Your NimantranAI verification code", `Your verification code is ${code}. It is valid for 5 minutes.`);
    } catch (err) {
      logger.error({ err }, "Signup OTP email failed");
      throw unavailable("Could not send the code. Check the email address and try again.");
    }
  }

  return {
    expiresIn: OTP_TTL_MS / 1000,
    resendIn: RESEND_COOLDOWN_MS / 1000,
    ...(dryRun ? { devCode: code } : {}),
  };
}

/** Checks the code and consumes it. Throws when it is wrong, expired, used or out of attempts. */
export async function verifySignupOtp(email: string, code: string): Promise<void> {
  // Count the attempt atomically before comparing, so parallel guesses cannot exceed the limit.
  const doc = await SignupOtp.findOneAndUpdate(
    { email, codeHash: { $exists: true }, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!doc?.codeHash) throw invalidCode("Code expired or too many attempts. Request a new one.");

  if (!timingSafeEqual(Buffer.from(doc.codeHash, "hex"), Buffer.from(hashCode(email, code), "hex"))) {
    throw invalidCode("Incorrect code");
  }
  const consumed = await SignupOtp.updateOne({ _id: doc._id, codeHash: doc.codeHash }, { $unset: { codeHash: 1 } });
  if (consumed.modifiedCount === 0) throw invalidCode("Code already used. Request a new one.");
}
