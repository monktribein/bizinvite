import type { NextFunction, Request, Response } from "express";
import { Errors } from "../common/errors/app-error";
import { safeEqual } from "../common/utils/crypto";
import { objectIdSchema } from "../common/validators/common";
import { Event } from "../modules/events/model";
import { verifyGuestToken } from "../modules/guests/guest-token";
import { EventGuest } from "../modules/guests/model";

/**
 * Authenticates a guest self-service request using a signed, expiring token scoped
 * to a single organization + event + eventGuest invitation.
 *
 * Reads the token from `req.params.token`, `x-guest-token` header, or `Authorization: Bearer ...`.
 */
export async function authenticateGuest(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const paramToken = typeof req.params.token === "string" ? req.params.token.trim() : "";
  const headerToken = req.header("x-guest-token")?.trim() ?? "";
  const bearer = req.header("authorization");
  const bearerToken = bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : "";

  const token = paramToken || headerToken || bearerToken;
  if (!token) throw Errors.unauthorized("Guest token is required");

  const check = verifyGuestToken(token);
  if (!check.valid) {
    throw Errors.unauthorized(check.reason === "expired" ? "Invitation link has expired" : "Invalid invitation link");
  }

  const { o: organizationId, e: eventId, g: eventGuestId, n: nonce } = check.payload;
  if (
    !objectIdSchema.safeParse(organizationId).success ||
    !objectIdSchema.safeParse(eventId).success ||
    !objectIdSchema.safeParse(eventGuestId).success
  ) {
    throw Errors.unauthorized("Invalid invitation link");
  }

  const [invitation, event] = await Promise.all([
    EventGuest.findOne({ _id: eventGuestId, eventId, organizationId }),
    Event.findOne({ _id: eventId, organizationId }).select("status"),
  ]);

  if (!invitation || !invitation.guestAccessNonce || !safeEqual(invitation.guestAccessNonce, nonce)) {
    throw Errors.unauthorized("Invitation link is no longer valid");
  }
  if (invitation.guestAccessExpiresAt && invitation.guestAccessExpiresAt.getTime() < Date.now()) {
    throw Errors.unauthorized("Invitation link has expired");
  }
  if (!event || event.status === "cancelled") {
    throw Errors.unauthorized("Event is not available");
  }

  req.guestAuth = {
    organizationId,
    eventId,
    eventGuestId: invitation.id as string,
    guestId: String(invitation.guestId),
  };
  next();
}
