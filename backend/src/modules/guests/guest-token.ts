import { env } from "../../config/env";
import { hmacSha256, randomToken, safeEqual, sha256 } from "../../common/utils/crypto";
import type { EventGuestDoc } from "./model";

/**
 * Signed guest self-service token: "v1.<base64url(json payload)>.<base64url(HMAC-SHA256)>".
 * Scoped to one organization + event + eventGuest invitation. The backend always
 * verifies the nonce against the EventGuest document so links can be rotated or revoked.
 */
export interface GuestTokenPayload {
  /** organizationId */
  o: string;
  /** eventId */
  e: string;
  /** eventGuestId */
  g: string;
  /** expiry, epoch seconds */
  exp: number;
  /** rotating nonce stored on EventGuest.guestAccessNonce */
  n: string;
}

const VERSION = "v1";
const DEFAULT_TTL_DAYS = 90;

function defaultSecret(): string {
  return env.GUEST_TOKEN_SECRET ?? env.QR_SIGNING_SECRET;
}

export function signGuestToken(payload: GuestTokenPayload, secret = defaultSecret()): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = hmacSha256(secret, `${VERSION}.${body}`, "base64url");
  return `${VERSION}.${body}.${signature}`;
}

export type GuestTokenCheck =
  | { valid: true; payload: GuestTokenPayload }
  | { valid: false; reason: "malformed" | "bad_signature" | "expired" };

export function verifyGuestToken(token: string, now = new Date(), secret = defaultSecret()): GuestTokenCheck {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION || token.length > 1024) {
    return { valid: false, reason: "malformed" };
  }
  const expected = hmacSha256(secret, `${parts[0]}.${parts[1]}`, "base64url");
  if (!safeEqual(parts[2], expected)) {
    return { valid: false, reason: "bad_signature" };
  }
  let payload: GuestTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as GuestTokenPayload;
  } catch {
    return { valid: false, reason: "malformed" };
  }
  if (
    typeof payload.o !== "string" ||
    typeof payload.e !== "string" ||
    typeof payload.g !== "string" ||
    typeof payload.n !== "string" ||
    typeof payload.exp !== "number"
  ) {
    return { valid: false, reason: "malformed" };
  }
  if (payload.exp * 1000 < now.getTime()) {
    return { valid: false, reason: "expired" };
  }
  return { valid: true, payload };
}

export function hashGuestToken(token: string): string {
  return sha256(token);
}

/**
 * Ensures the invitation has an active, non-expired guestAccessNonce (or rotates it when
 * `rotate` is true) and returns a freshly signed guest self-service token.
 */
export async function issueGuestAccessToken(
  invitation: EventGuestDoc,
  options: { expiresAt?: Date; rotate?: boolean; now?: Date } = {}
): Promise<{ token: string; expiresAt: Date }> {
  const now = options.now ?? new Date();
  const defaultExpiry = new Date(now.getTime() + DEFAULT_TTL_DAYS * 24 * 60 * 60 * 1000);
  const expiresAt = options.expiresAt ?? invitation.guestAccessExpiresAt ?? defaultExpiry;

  const needsNewNonce =
    options.rotate ||
    !invitation.guestAccessNonce ||
    !invitation.guestAccessExpiresAt ||
    invitation.guestAccessExpiresAt.getTime() <= now.getTime();

  if (needsNewNonce) {
    invitation.guestAccessNonce = randomToken(16);
    invitation.guestAccessExpiresAt = options.expiresAt ?? defaultExpiry;
    await invitation.save();
  }

  const finalExpiry = invitation.guestAccessExpiresAt ?? expiresAt;
  const token = signGuestToken({
    o: String(invitation.organizationId),
    e: String(invitation.eventId),
    g: String(invitation._id),
    exp: Math.floor(finalExpiry.getTime() / 1000),
    n: invitation.guestAccessNonce!,
  });

  return { token, expiresAt: finalExpiry };
}

export interface FlowTokenPayload {
  o: string;
  e: string;
  g: string;
  c?: string;
  exp: number;
}

export function signFlowToken(payload: Omit<FlowTokenPayload, "exp"> & { ttlDays?: number }, secret = defaultSecret()): string {
  const exp = Math.floor(Date.now() / 1000) + (payload.ttlDays ?? DEFAULT_TTL_DAYS) * 86400;
  const body = Buffer.from(
    JSON.stringify({ o: payload.o, e: payload.e, g: payload.g, ...(payload.c ? { c: payload.c } : {}), exp })
  ).toString("base64url");
  const signature = hmacSha256(secret, `${VERSION}.${body}`, "base64url");
  return `${VERSION}.${body}.${signature}`;
}

export type FlowTokenCheck =
  | { valid: true; payload: FlowTokenPayload }
  | { valid: false; reason: "malformed" | "bad_signature" | "expired" };

export function verifyFlowToken(token: string, now = new Date(), secret = defaultSecret()): FlowTokenCheck {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION || token.length > 1024) {
    return { valid: false, reason: "malformed" };
  }
  const expected = hmacSha256(secret, `${parts[0]}.${parts[1]}`, "base64url");
  if (!safeEqual(parts[2], expected)) {
    return { valid: false, reason: "bad_signature" };
  }
  let payload: FlowTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as FlowTokenPayload;
  } catch {
    return { valid: false, reason: "malformed" };
  }
  if (typeof payload.o !== "string" || typeof payload.e !== "string" || typeof payload.g !== "string" || typeof payload.exp !== "number") {
    return { valid: false, reason: "malformed" };
  }
  if (payload.exp * 1000 < now.getTime()) {
    return { valid: false, reason: "expired" };
  }
  return { valid: true, payload };
}
