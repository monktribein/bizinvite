import type { Request, Response } from "express";
import { Errors } from "../../common/errors/app-error";
import { safeEqual } from "../../common/utils/crypto";
import { logger } from "../../common/utils/logger";
import { whatsappConfig } from "../../config/whatsapp";
import { env } from "../../config/env";
import { enqueueWebhookEvents, ingestWebhook, verifySignature } from "./service";

/** Meta's subscription handshake: echo hub.challenge when the verify token matches. */
export function verify(req: Request, res: Response) {
  const mode = req.query["hub.mode"];
  const token = typeof req.query["hub.verify_token"] === "string" ? req.query["hub.verify_token"].trim() : "";
  const challenge = req.query["hub.challenge"];
  const expected = (whatsappConfig.webhookVerifyToken ?? "").trim();
  const matched = mode === "subscribe" && Boolean(expected) && safeEqual(token, expected) && typeof challenge === "string";
  logger.info({ path: req.path, mode, hasChallenge: typeof challenge === "string", matched }, "WhatsApp webhook verification");
  if (matched) {
    res.status(200).type("text/plain").send(challenge.slice(0, 200));
    return;
  }
  res.sendStatus(403);
}

export async function receive(req: Request, res: Response) {
  if (whatsappConfig.appSecret) {
    if (!verifySignature(req.rawBody, req.header("x-hub-signature-256"))) {
      logger.warn({ requestId: req.requestId }, "Rejected WhatsApp webhook with invalid signature");
      throw Errors.unauthorized("Invalid webhook signature");
    }
  } else if (env.NODE_ENV === "production") {
    // Live production cannot start without the app secret (see whatsappEnvIssues), so this is a
    // dry-run deployment: nothing was sent, and unsigned payloads are never trusted in production.
    throw Errors.unauthorized("Webhook signature verification is not configured");
  }

  const ids = await ingestWebhook(req.body);
  await enqueueWebhookEvents(ids);
  // Meta only needs a fast 2xx; processing happens in whatsapp.process-webhook jobs.
  res.status(200).json({ success: true, data: { received: ids.length } });
}
