import type { Request, Response } from "express";
import { Errors } from "../../common/errors/app-error";
import { actorFromRequest } from "../../common/utils/context";
import { sendSuccess } from "../../common/utils/response";
import { parseId } from "../../common/validators/common";
import {
  createCardTemplateSchema,
  generateCardsSchema,
  previewCardSchema,
  previewSystemCardSchema,
  saveEventCardSchema,
} from "./schema";
import * as invitationService from "./service";

export async function uploadArtwork(req: Request, res: Response) {
  if (!req.file) throw Errors.validation("Artwork file is required", { file: ["File is required"] });
  const data = await invitationService.saveArtwork(actorFromRequest(req), req.file);
  sendSuccess(req, res, data, { status: 201, message: "Artwork uploaded" });
}

export async function createTemplate(req: Request, res: Response) {
  const body = createCardTemplateSchema.parse(req.body);
  const data = await invitationService.createCardTemplate(actorFromRequest(req), body);
  sendSuccess(req, res, data, { status: 201, message: "Card template created" });
}

export async function listTemplates(req: Request, res: Response) {
  const eventId = parseId(String(req.query.eventId ?? ""), "Event");
  const data = await invitationService.listCardTemplates(req.tenant!.organizationId, eventId);
  sendSuccess(req, res, data);
}

export async function preview(req: Request, res: Response) {
  const body = previewCardSchema.parse(req.body);
  const data = await invitationService.previewCard(req.tenant!.organizationId, body);
  sendSuccess(req, res, data);
}

export async function generate(req: Request, res: Response) {
  const body = generateCardsSchema.parse(req.body);
  const data = await invitationService.enqueueCardGeneration(actorFromRequest(req), body);
  sendSuccess(req, res, data, { status: 202, message: "Personalized cards queued" });
}

export async function listAssets(req: Request, res: Response) {
  const eventId = parseId(String(req.query.eventId ?? ""), "Event");
  const campaignKey = typeof req.query.campaignKey === "string" ? req.query.campaignKey : undefined;
  const data = await invitationService.listAssets(req.tenant!.organizationId, eventId, campaignKey);
  sendSuccess(req, res, data);
}

export async function getAssetFile(req: Request, res: Response) {
  const fileId = parseId(req.params.fileId, "Asset");
  const file = await invitationService.readInvitationFile(req.tenant!.organizationId, fileId);
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.send(file.buffer);
}

export async function listSystemTemplates(req: Request, res: Response) {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const data = await invitationService.listSystemTemplates(category);
  sendSuccess(req, res, data);
}

export async function previewSystemTemplate(req: Request, res: Response) {
  const body = previewSystemCardSchema.parse(req.body);
  const data = await invitationService.previewSystemCard(req.tenant!.organizationId, body);
  sendSuccess(req, res, data);
}

export async function saveEventCard(req: Request, res: Response) {
  const eventId = parseId(req.params.eventId, "Event");
  const body = saveEventCardSchema.parse(req.body);
  const data = await invitationService.saveEventInvitationCard(actorFromRequest(req), eventId, body);
  sendSuccess(req, res, data, { message: "Invitation card saved to event" });
}

export async function previewPersonalizedVideo(req: Request, res: Response) {
  const { z } = await import("zod");
  const videoService = await import("./video.service");
  const body = z
    .object({
      guestName: z.string().trim().min(1).max(120),
      eventTitle: z.string().trim().min(1).max(200),
      language: z.enum(["en", "hi"]).default("en"),
      voiceId: z.string().trim().max(64).optional(),
    })
    .parse(req.body);

  const [tts, ffmpegReady] = await Promise.all([
    videoService.generateElevenLabsGreeting(body),
    videoService.isFfmpegAvailable(),
  ]);

  sendSuccess(req, res, {
    usedElevenLabs: tts.usedElevenLabs,
    audioBytes: tts.audioBuffer?.length ?? 0,
    ffmpegAvailable: ffmpegReady,
    audioBase64: tts.audioBuffer ? tts.audioBuffer.toString("base64") : null,
  });
}

/** Renders one personalized copy of an uploaded video so the host can watch it before sending. */
export async function renderPersonalizedVideo(req: Request, res: Response) {
  const { z } = await import("zod");
  const videoService = await import("./video.service");
  const media = await import("../campaigns/media");
  const body = z
    .object({
      mediaId: z.string().regex(/^[a-f\d]{24}$/i),
      guestName: z.string().trim().min(1).max(120),
      eventTitle: z.string().trim().min(1).max(200),
      functionNames: z.array(z.string().trim().max(200)).max(30).optional(),
      script: z.string().trim().max(600).optional(),
      subtitles: z.boolean().default(true),
      language: z.enum(["en", "hi"]).default("hi"),
      voiceId: z.string().trim().max(100).optional(),
    })
    .parse(req.body);

  const problem = await videoService.personalizedVideoProblem();
  if (problem) throw Errors.validation(problem, { mediaId: [problem] });
  const file = await media.resolveCampaignMedia(req.tenant!.organizationId, body.mediaId);
  if (file.type !== "video") throw Errors.validation("Upload a video first", { mediaId: ["A video is required"] });

  const video = await videoService.buildPersonalizedVideo({
    ...body,
    baseVideo: await media.readCampaignMediaBuffer(file.fileId),
  });
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(video);
}
