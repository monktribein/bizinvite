import mongoose, { Types } from "mongoose";
import type { z } from "zod";
import { Errors } from "../../common/errors/app-error";
import type { ActorContext } from "../../common/utils/context";
import { sha256 } from "../../common/utils/crypto";
import { toObjectId } from "../../common/utils/model";
import { env } from "../../config/env";
import { enqueueJob } from "../../scheduler/jobs";
import { recordAudit } from "../audit";
import { Campaign } from "../campaigns/model";
import { Event } from "../events/model";
import { findEventOrThrow } from "../events/service";
import { issueGuestAccessToken } from "../guests/guest-token";
import { EventGuest } from "../guests/model";
import { Organization } from "../organizations/model";
import { EventSession } from "../sessions/model";
import { buildVariableContext } from "../templates/context";
import { buildDefaultRoyalCardPng } from "./default-card-png";
import { InvitationAsset, InvitationCardTemplate, SystemCardTemplate } from "./model";
import { renderInvitationCardSvg } from "./renderer";
import type {
  createCardTemplateSchema,
  generateCardsSchema,
  previewCardSchema,
  previewSystemCardSchema,
  saveEventCardSchema,
} from "./schema";
import { ensureSystemCardTemplates, normalizeTemplateCategory } from "./system-templates";

const BUCKET_NAME = "invitationAssets";
export const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;
const ALLOWED_ARTWORK_MIMES = ["image/jpeg", "image/png", "application/pdf"];

function bucket() {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database is not connected");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

async function saveGridFsFile(
  organizationId: string,
  filename: string,
  mimeType: string,
  buffer: Buffer,
  kind: "artwork" | "rendered_card"
): Promise<Types.ObjectId> {
  const upload = bucket().openUploadStream(filename.slice(0, 200), {
    metadata: { organizationId: toObjectId(organizationId), mimeType, kind },
  });
  await new Promise<void>((resolve, reject) => {
    upload.once("finish", () => resolve());
    upload.once("error", reject);
    upload.end(buffer);
  });
  return upload.id as Types.ObjectId;
}

export async function readInvitationFile(organizationId: string, fileId: string): Promise<{ mimeType: string; filename: string; buffer: Buffer }> {
  const files = await bucket()
    .find({ _id: toObjectId(fileId), "metadata.organizationId": toObjectId(organizationId) })
    .limit(1)
    .toArray();
  const file = files[0];
  if (!file) throw Errors.notFound("Invitation asset");

  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = bucket().openDownloadStream(file._id);
    stream.on("data", (c: Buffer) => chunks.push(c));
    stream.once("end", () => resolve());
    stream.once("error", reject);
  });
  const meta = (file.metadata ?? {}) as { mimeType?: string };
  return { mimeType: meta.mimeType ?? "application/octet-stream", filename: file.filename, buffer: Buffer.concat(chunks) };
}

export async function saveArtwork(actor: ActorContext, file: { buffer: Buffer; mimetype: string; originalname: string; size: number }) {
  if (!ALLOWED_ARTWORK_MIMES.includes(file.mimetype)) {
    throw Errors.validation("Only JPEG, PNG, or PDF artwork is supported", { file: ["Unsupported file type"] });
  }
  if (file.size > MAX_ARTWORK_BYTES) {
    throw Errors.validation("Artwork must be 5 MB or smaller", { file: ["Maximum size is 5 MB"] });
  }
  const fileId = await saveGridFsFile(actor.organizationId, file.originalname || "artwork", file.mimetype, file.buffer, "artwork");
  return { fileId: String(fileId), mimeType: file.mimetype, filename: file.originalname, size: file.size };
}

export async function createCardTemplate(actor: ActorContext, input: z.infer<typeof createCardTemplateSchema>) {
  await findEventOrThrow(actor.organizationId, input.eventId);

  let artwork: { fileId: Types.ObjectId; mimeType: string; filename: string; size: number } | undefined;
  if (input.artworkFileId) {
    const files = await bucket()
      .find({ _id: toObjectId(input.artworkFileId), "metadata.organizationId": toObjectId(actor.organizationId), "metadata.kind": "artwork" })
      .limit(1)
      .toArray();
    const file = files[0];
    if (!file) throw Errors.notFound("Artwork file");
    const meta = (file.metadata ?? {}) as { mimeType?: string };
    artwork = {
      fileId: file._id,
      mimeType: meta.mimeType ?? "application/octet-stream",
      filename: file.filename,
      size: file.length,
    };
  }

  const template = await InvitationCardTemplate.create({
    organizationId: actor.organizationId,
    eventId: input.eventId,
    name: input.name,
    language: input.language,
    artwork,
    accentColor: input.accentColor,
    textColor: input.textColor,
    greetingText: input.greetingText,
    footerText: input.footerText,
    createdBy: actor.userId,
  });

  await recordAudit(actor, {
    action: "invitation.template_created",
    resourceType: "event",
    resourceId: input.eventId,
    details: `Created invitation card template "${template.name}"`,
  });

  return template.toJSON();
}

export async function listCardTemplates(organizationId: string, eventId: string) {
  await findEventOrThrow(organizationId, eventId);
  const docs = await InvitationCardTemplate.find({ organizationId, eventId }).sort({ createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

export async function previewCard(organizationId: string, input: z.infer<typeof previewCardSchema>) {
  const template = await InvitationCardTemplate.findOne({ _id: input.templateId, organizationId });
  if (!template) throw Errors.notFound("Invitation card template");

  const [event, org] = await Promise.all([
    findEventOrThrow(organizationId, String(template.eventId)),
    Organization.findById(organizationId).select("name"),
  ]);

  let guestName = input.sampleGuestName || "Rajeev Sharma";
  let sessionNames: string[] = [];

  if (input.eventGuestId) {
    const invitation = await EventGuest.findOne({ _id: input.eventGuestId, eventId: event._id, organizationId });
    if (!invitation) throw Errors.notFound("Guest");
    guestName = invitation.name;
    if (invitation.invitedSessionIds?.length) {
      const sessions = await EventSession.find({ organizationId, _id: { $in: invitation.invitedSessionIds } }).select("name");
      sessionNames = sessions.map((s) => s.name);
    }
  } else {
    const sessions = await EventSession.find({ organizationId, eventId: event._id }).sort({ startTime: 1 }).limit(4).select("name");
    sessionNames = sessions.map((s) => s.name);
  }

  let artworkBase64: string | undefined;
  let artworkMimeType: string | undefined;
  if (template.artwork?.fileId && (template.artwork.mimeType === "image/jpeg" || template.artwork.mimeType === "image/png")) {
    const file = await readInvitationFile(organizationId, String(template.artwork.fileId));
    artworkBase64 = file.buffer.toString("base64");
    artworkMimeType = file.mimeType;
  }

  const ctx = buildVariableContext({
    event,
    invitation: { name: guestName, allowedCompanions: 0 },
    organizationName: org?.name,
    sessionNames,
  });

  const svgBuffer = renderInvitationCardSvg({
    language: template.language,
    guestName: ctx.guest_name ?? guestName,
    hostNames: ctx.host_names ?? "",
    eventName: ctx.event_name ?? event.name,
    eventDate: ctx.event_date ?? "",
    eventTime: ctx.event_time ?? "",
    venue: [ctx.venue, ctx.venue_city].filter(Boolean).join(", "),
    sessionsSummary: ctx.session_names ?? "",
    greetingText: template.greetingText ?? undefined,
    footerText: template.footerText ?? undefined,
    accentColor: template.accentColor ?? undefined,
    textColor: template.textColor ?? undefined,
    artworkBase64,
    artworkMimeType,
  });

  return { mimeType: "image/svg+xml", svg: svgBuffer.toString("utf8") };
}

export async function listSystemTemplates(category?: string) {
  await ensureSystemCardTemplates();
  const query: Record<string, unknown> = { isActive: true };
  if (category) {
    query.category = normalizeTemplateCategory(category);
  }
  const docs = await SystemCardTemplate.find(query).sort({ category: 1, sortOrder: 1 });
  return docs.map((d) => d.toJSON());
}

export async function previewSystemCard(organizationId: string, input: z.infer<typeof previewSystemCardSchema>) {
  await ensureSystemCardTemplates();
  const tpl = await SystemCardTemplate.findOne({ _id: input.templateId, isActive: true });
  if (!tpl) throw Errors.notFound("System card template");

  let eventCategory = tpl.category;
  if (input.eventId) {
    const ev = await findEventOrThrow(organizationId, input.eventId);
    eventCategory = normalizeTemplateCategory(ev.category);
  }

  const f = input.fieldValues;
  const pngBuffer = buildDefaultRoyalCardPng({
    eventName: f.eventTitle || "Celebration",
    hostNames: f.hostNames,
    eventDate: f.dateText,
    eventTime: f.timeText,
    venue: f.venueText,
    sessionsSummary: f.functionsText,
    guestName: input.personalizeName ? input.sampleGuestName || "Rajeev Sharma" : undefined,
    customMessage: f.customMessage,
    speakerLine: f.speakerLine,
    dressCode: f.dressCode,
    sevadarContact: f.sevadarContact,
    language: input.language,
    category: eventCategory,
    theme: tpl.theme ?? undefined,
  });

  return {
    mimeType: "image/png",
    dataUrl: `data:image/png;base64,${pngBuffer.toString("base64")}`,
  };
}

export async function saveEventInvitationCard(
  actor: ActorContext,
  eventId: string,
  input: z.infer<typeof saveEventCardSchema>
) {
  await ensureSystemCardTemplates();
  const event = await findEventOrThrow(actor.organizationId, eventId);
  const tpl = await SystemCardTemplate.findOne({ _id: input.templateId, isActive: true });
  if (!tpl) throw Errors.notFound("System card template");

  const sentCampaign = await Campaign.exists({
    organizationId: actor.organizationId,
    eventId: event._id,
    status: { $in: ["running", "completed", "paused", "scheduled"] },
  });
  if (sentCampaign && !input.allowUpdateAfterSend) {
    throw Errors.conflict("Invitation card cannot be modified after a campaign has been scheduled or sent for this event");
  }

  event.set("invitationCard", {
    templateId: tpl._id,
    templateSlug: tpl.slug,
    language: input.language,
    personalizeName: input.personalizeName,
    fieldValues: input.fieldValues,
    updatedAt: new Date(),
  });
  await event.save();

  await recordAudit(actor, {
    action: "event.invitation_card_saved",
    resourceType: "event",
    resourceId: eventId,
    details: `Saved invitation card "${tpl.name}" (${input.language})`,
  });

  return event.invitationCard;
}

export async function enqueueCardGeneration(actor: ActorContext, input: z.infer<typeof generateCardsSchema>) {
  const template = await InvitationCardTemplate.findOne({ _id: input.templateId, organizationId: actor.organizationId });
  if (!template) throw Errors.notFound("Invitation card template");

  const eventId = String(template.eventId);
  const campaignKey = input.campaignId ? String(input.campaignId) : "default";

  const guestQuery: Record<string, unknown> = {
    organizationId: actor.organizationId,
    eventId,
    rsvpStatus: { $ne: "cancelled" },
  };
  if (input.eventGuestIds?.length) {
    guestQuery._id = { $in: input.eventGuestIds.map(toObjectId) };
  }

  const guests = await EventGuest.find(guestQuery).select("_id guestId name");
  let queuedCount = 0;

  for (const g of guests) {
    await InvitationAsset.updateOne(
      { organizationId: actor.organizationId, eventId, campaignKey, eventGuestId: g._id },
      {
        $setOnInsert: {
          organizationId: actor.organizationId,
          eventId,
          ...(input.campaignId ? { campaignId: input.campaignId } : {}),
          campaignKey,
          templateId: template._id,
          eventGuestId: g._id,
          guestId: g.guestId,
          guestName: g.name,
          status: "queued",
        },
      },
      { upsert: true }
    );

    const job = await enqueueJob({
      type: "invitation.render-card",
      organizationId: actor.organizationId,
      dedupeKey: `render-card:${eventId}:${campaignKey}:${String(g._id)}`,
      payload: {
        templateId: String(template._id),
        eventId,
        campaignKey,
        eventGuestId: String(g._id),
      },
    });
    if (job) queuedCount += 1;
  }

  await recordAudit(actor, {
    action: "invitation.cards_queued",
    resourceType: "event",
    resourceId: eventId,
    details: `Queued personalized cards for ${guests.length} guest(s)`,
    metadata: { templateId: String(template._id), campaignKey, totalTargeted: guests.length, newlyQueued: queuedCount },
  });

  return { totalTargeted: guests.length, newlyQueued: queuedCount, campaignKey };
}

export async function listAssets(organizationId: string, eventId: string, campaignKey?: string) {
  await findEventOrThrow(organizationId, eventId);
  const query: Record<string, unknown> = { organizationId, eventId };
  if (campaignKey) query.campaignKey = campaignKey;
  const docs = await InvitationAsset.find(query).sort({ createdAt: -1 }).limit(500);
  return docs.map((d) => d.toJSON());
}

/**
 * Executed by the `invitation.render-card` background worker.
 * Renders a personalized SVG card for one guest; on error, stores a text + signed-link
 * fallback so the guest can still receive their invitation.
 */
export async function processRenderCardJob(data: {
  organizationId: string;
  templateId: string;
  eventId: string;
  campaignKey: string;
  eventGuestId: string;
}) {
  const asset = await InvitationAsset.findOne({
    organizationId: data.organizationId,
    eventId: data.eventId,
    campaignKey: data.campaignKey,
    eventGuestId: data.eventGuestId,
  });
  if (!asset) return { skipped: "asset_missing" };
  if (asset.status === "ready" && asset.fileId) return { skipped: "already_ready" };

  asset.status = "processing";
  await asset.save();

  const [template, event, invitation, org] = await Promise.all([
    InvitationCardTemplate.findOne({ _id: data.templateId, organizationId: data.organizationId }),
    Event.findOne({ _id: data.eventId, organizationId: data.organizationId }),
    EventGuest.findOne({ _id: data.eventGuestId, organizationId: data.organizationId }),
    Organization.findById(data.organizationId).select("name"),
  ]);

  if (!event || !invitation) {
    asset.status = "failed";
    asset.errorMessage = "Event or guest invitation not found";
    await asset.save();
    return { failed: asset.errorMessage };
  }

  const baseUrl = (env.FRONTEND_URL || env.PUBLIC_BASE_URL || "https://event.tirvona.com").replace(/\/$/, "");
  const { token } = await issueGuestAccessToken(invitation);
  const fallbackUrl = `${baseUrl}/guest/${token}`;
  const fallbackText = `Namaste ${invitation.name}, you are cordially invited to ${event.name}. View details & RSVP: ${fallbackUrl}`;

  try {
    if (!template) throw new Error("Invitation card template not found");

    let sessionNames: string[] = [];
    if (invitation.invitedSessionIds?.length) {
      const sessions = await EventSession.find({
        organizationId: data.organizationId,
        _id: { $in: invitation.invitedSessionIds },
      }).select("name");
      sessionNames = sessions.map((s) => s.name);
    }

    let artworkBase64: string | undefined;
    let artworkMimeType: string | undefined;
    if (template.artwork?.fileId && (template.artwork.mimeType === "image/jpeg" || template.artwork.mimeType === "image/png")) {
      const art = await readInvitationFile(data.organizationId, String(template.artwork.fileId));
      artworkBase64 = art.buffer.toString("base64");
      artworkMimeType = art.mimeType;
    }

    const ctx = buildVariableContext({
      event,
      invitation,
      organizationName: org?.name,
      sessionNames,
    });

    const contentHash = sha256(
      JSON.stringify({
        templateId: String(template._id),
        language: template.language,
        guestName: ctx.guest_name ?? invitation.name,
        eventName: ctx.event_name ?? event.name,
        sessions: ctx.session_names ?? "",
      })
    );
    const cached = await InvitationAsset.findOne({
      organizationId: data.organizationId,
      contentHash,
      status: "ready",
      fileId: { $exists: true },
    }).select("fileId mimeType");

    let fileId: Types.ObjectId;
    if (cached?.fileId) {
      fileId = cached.fileId;
    } else {
      const svgBuffer = renderInvitationCardSvg({
        language: template.language,
        guestName: ctx.guest_name ?? invitation.name,
        hostNames: ctx.host_names ?? "",
        eventName: ctx.event_name ?? event.name,
        eventDate: ctx.event_date ?? "",
        eventTime: ctx.event_time ?? "",
        venue: [ctx.venue, ctx.venue_city].filter(Boolean).join(", "),
        sessionsSummary: ctx.session_names ?? "",
        greetingText: template.greetingText ?? undefined,
        footerText: template.footerText ?? undefined,
        accentColor: template.accentColor ?? undefined,
        textColor: template.textColor ?? undefined,
        artworkBase64,
        artworkMimeType,
      });

      fileId = await saveGridFsFile(
        data.organizationId,
        `card-${String(invitation._id)}.svg`,
        "image/svg+xml",
        svgBuffer,
        "rendered_card"
      );
    }

    asset.status = "ready";
    asset.fileId = fileId;
    asset.mimeType = cached?.mimeType || "image/svg+xml";
    asset.contentHash = contentHash;
    asset.fallbackUrl = fallbackUrl;
    asset.fallbackText = fallbackText;
    asset.errorMessage = undefined;
    asset.renderedAt = new Date();
    await asset.save();
    return { rendered: true, assetId: asset.id };
  } catch (err) {
    asset.status = "failed";
    asset.errorMessage = (err as Error).message;
    asset.fallbackUrl = fallbackUrl;
    asset.fallbackText = fallbackText;
    await asset.save();
    return { failed: asset.errorMessage, fallback: true };
  }
}
