import type { Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { ErrorCodes } from "../common/errors/app-error";
import { env } from "../config/env";

function rateLimitedResponse(req: Request, res: Response): void {
  res.status(429).json({
    success: false,
    error: { code: ErrorCodes.RATE_LIMITED, message: "Too many requests. Please try again later." },
    meta: { requestId: req.requestId, timestamp: new Date().toISOString() },
  });
}

const skipInTests = () => env.NODE_ENV === "test";

/**
 * Meta's webhook deliveries are exempt from the per-IP API limit: a large campaign produces
 * several status events per guest from a few Meta IPs, and a throttled delivery arrives late.
 * They are authenticated by their signature and processed asynchronously instead.
 * Public pass QR images are fetched by Meta once per invitation, so they have their own limit.
 */
export function isRateLimitExempt(path: string): boolean {
  return path.startsWith("/webhooks/") || path.startsWith("/passes/qr/");
}

/**
 * In-memory stores: limits apply per API instance. Use a shared store (for example
 * a MongoDB-backed one) if the API is scaled horizontally.
 */
export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) => skipInTests() || isRateLimitExempt(req.path),
  handler: rateLimitedResponse,
});

/** Brute-force protection for credential endpoints, keyed by IP + submitted email. */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase().slice(0, 254) : "";
    return `${req.ip}|${email}`;
  },
  handler: rateLimitedResponse,
});

/** Signup OTP sends cost money, so they are keyed by IP only (the body is attacker-controlled). */
export const signupOtpRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  handler: rateLimitedResponse,
});

/** Gate scanning is bursty but bounded; protects pass-code guessing. */
export const scanRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  handler: rateLimitedResponse,
});

/** Public pass QR images: WhatsApp downloads one per guest when a QR invitation campaign runs. */
export const qrImageRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 3000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  handler: rateLimitedResponse,
});

function otpRateKey(req: Request): string {
  const staff = req.auth?.userId ?? req.ip ?? "anon";
  const device = typeof req.body?.deviceLabel === "string" ? req.body.deviceLabel.slice(0, 50) : typeof req.body?.gateId === "string" ? req.body.gateId.slice(0, 50) : "gate";
  const guest = typeof req.body?.guestId === "string" ? req.body.guestId.slice(0, 32) : "guest";
  return `${staff}|${device}|${guest}`;
}

/** Gate OTP sends are bounded per staff/device/guest (in addition to the 3/hour per-guest DB cap). */
export const otpSendRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: otpRateKey,
  handler: rateLimitedResponse,
});

/** Gate OTP verifications are tightly bounded per staff/device/guest. */
export const otpVerifyRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: otpRateKey,
  handler: rateLimitedResponse,
});
