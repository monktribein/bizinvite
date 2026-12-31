import type { Types } from "mongoose";
import { env } from "../../config/env";
import { Errors } from "../../common/errors/app-error";
import type { ActorContext } from "../../common/utils/context";
import { systemActor } from "../../common/utils/context";
import { logger } from "../../common/utils/logger";
import { CROSS_TENANT, isDuplicateKeyError, toObjectId } from "../../common/utils/model";
import { normalizeMobile } from "../../common/utils/mobile";
import type { Pagination } from "../../common/validators/common";
import { cancelPendingJobs, enqueueJob } from "../../scheduler/jobs";
import { recordAudit } from "../audit";
import { assertActiveSubscription } from "../billing/entitlements.service";
import { phoneNumberIdFor, sendTemplateToGuest } from "../conversations/messaging.service";
import { uploadMedia, WhatsAppSendError } from "../conversations/whatsapp.client";
import { Event, EventDoc } from "../events/model";
import { findEventOrThrow } from "../events/service";
import { applyPermanentSendFailure } from "../guests/consent.service";
import { issueGuestAccessToken, signFlowToken } from "../guests/guest-token";
import { EventGuest, Guest } from "../guests/model";
import { bulkAssignSessions } from "../guests/service";
import { Organization } from "../organizations/model";
import { assertTemplateCarriesPass, ensureCurrentPass, passToken, publicQrUrl, SAMPLE_PASS_CODE, sampleQrUrl } from "../passes/service";
import { Pass } from "../passes/model";
import { EventSession, EventSessionDoc } from "../sessions/model";
import { buildVariableContext } from "../templates/context";
import type { VariableContext } from "../templates/variables";
import { Template, TemplateDoc } from "../templates/model";
import { assertTemplateSendable, findTemplateOrThrow, templateSendProblem } from "../templates/service";
import {
  assertMediaMatchesTemplate,
  CampaignMediaType,
  ensureWhatsAppMedia,
  readCampaignMediaBuffer,
  resolveCampaignMedia,
  saveCampaignMedia,
  uploadStoredMediaToWhatsApp,
} from "./media";
import { buildDefaultRoyalCardPng } from "../invitations/default-card-png";
import { renderFunctionCard } from "../invitations/function-card";
import { buildPersonalizedVideo, personalizedVideoProblem } from "../invitations/video.service";
import { Message, MessageDoc } from "../conversations/model";
import { functionPlace } from "../../common/utils/maps";
import { SystemCardTemplate } from "../invitations/model";
import { getDefaultSystemTemplateForCategory, normalizeTemplateCategory } from "../invitations/system-templates";
import { Campaign, CampaignDoc, CampaignRecipient } from "./model";
import type { CreateCampaignInput, TargetSegmentInput, UpdateCampaignInput } from "./schema";

const RECIPIENT_BATCH = 500;
const STALE_CLAIM_MS = 15 * 60 * 1000;
/** Recipients sent per run of the campaign.dispatch job; the job reschedules itself until none are left. */
export const CAMPAIGN_SEND_BATCH = 50;
/** Parallel WhatsApp sends within a batch (keeps well under Cloud API throughput limits). */
const SEND_CONCURRENCY = 5;
/** Failure reason when the audience matched no invitation at dispatch time. */
export const NO_AUDIENCE_REASON =
  "No guests matched this campaign's audience (check the event, the segment filter such as 'not yet invited', and the guest selection)";
/** Transient send failures allowed per recipient before it is marked failed. */
const MAX_RECIPIENT_SEND_ATTEMPTS = 3;

type Metrics = {
  totalTargeted: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  suppressed: number;
  pending: number;
  attending: number;
  declined: number;
  maybe: number;
  noResponse: number;
};

async function metricsFor(organizationId: string, campaignIds: string[]): Promise<Map<string, Metrics>> {
  const objectIds = campaignIds.map(toObjectId);
  const [rows, rsvpRows] = await Promise.all([
    CampaignRecipient.aggregate<{ _id: { c: unknown; s: string }; n: number }>([
      { $match: { organizationId: toObjectId(organizationId), campaignId: { $in: objectIds } } },
      { $group: { _id: { c: "$campaignId", s: "$status" }, n: { $sum: 1 } } },
    ]),
    CampaignRecipient.aggregate<{ _id: { c: unknown; r: string }; n: number }>([
      { $match: { organizationId: toObjectId(organizationId), campaignId: { $in: objectIds } } },
      { $lookup: { from: EventGuest.collection.name, localField: "eventGuestId", foreignField: "_id", as: "guest" } },
      { $unwind: { path: "$guest", preserveNullAndEmptyArrays: true } },
      { $group: { _id: { c: "$campaignId", r: { $ifNull: ["$guest.rsvpStatus", "no_response"] } }, n: { $sum: 1 } } },
    ]),
  ]);
  const map = new Map<string, Metrics>();
  for (const id of campaignIds) {
    map.set(id, {
      totalTargeted: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      suppressed: 0,
      pending: 0,
      attending: 0,
      declined: 0,
      maybe: 0,
      noResponse: 0,
    });
  }
  for (const row of rows) {
    const m = map.get(String(row._id.c))!;
    m.totalTargeted += row.n;
    // Cumulative funnel: a read message was also sent and delivered.
    if (["sent", "delivered", "read"].includes(row._id.s)) m.sent += row.n;
    if (["delivered", "read"].includes(row._id.s)) m.delivered += row.n;
    if (row._id.s === "read") m.read += row.n;
    if (row._id.s === "failed") m.failed += row.n;
    if (row._id.s === "suppressed") m.suppressed += row.n;
    if (row._id.s === "pending") m.pending += row.n;
  }
  for (const row of rsvpRows) {
    const m = map.get(String(row._id.c));
    if (!m) continue;
    if (row._id.r === "attending") m.attending += row.n;
    else if (row._id.r === "declined") m.declined += row.n;
    else if (row._id.r === "maybe") m.maybe += row.n;
    else if (row._id.r === "no_response") m.noResponse += row.n;
  }
  return map;
}

/**
 * Checks that the template, attachment and QR-pass option make a message Meta accepts.
 * With includePass and no attachment, the QR image fills an IMAGE header.
 */
function assertCampaignContent(
  template: TemplateDoc,
  mediaType: CampaignMediaType | undefined,
  includePass: boolean,
  perFunctionCards = false
) {
  if (perFunctionCards) {
    const asVideo = template.headerType === "VIDEO";
    if ((asVideo ? mediaType === "image" : mediaType) || includePass) {
      throw Errors.validation("Function cards cannot be combined with an attachment or QR pass", { perFunctionCards: ["Remove the attachment and pass"] });
    }
    if (asVideo) return;
    if (template.source !== "local" && template.headerType !== "IMAGE") {
      throw Errors.validation(`Template "${template.name}" needs an IMAGE or VIDEO header to carry a card or video per function`, { perFunctionCards: ["Choose an image template"] });
    }
    return;
  }
  if (includePass) assertTemplateCarriesPass(template, Boolean(mediaType));
  if (includePass && !mediaType && template.headerType === "IMAGE") return;
  assertMediaMatchesTemplate(template, mediaType);
}

/** The QR image fills the template header when the campaign has no attachment of its own. */
function qrFillsHeader(template: Pick<TemplateDoc, "headerType">, campaign: { includePass?: boolean | null; media?: unknown }) {
  return Boolean(campaign.includePass) && !campaign.media && template.headerType === "IMAGE";
}

/** Frontend `Campaign` shape. */
async function toCampaignDtos(organizationId: string, campaigns: CampaignDoc[]) {
  const ids = campaigns.map((c) => c.id as string);
  const selectedIds = [...new Set(campaigns.flatMap((c) => (c.targetSegment?.eventGuestIds ?? []).slice(0, 5)))];
  const [metrics, events, recipientPreviewRows, selectedGuests] = await Promise.all([
    metricsFor(organizationId, ids),
    Event.find({ organizationId, _id: { $in: [...new Set(campaigns.map((c) => String(c.eventId)))] } }).select("name"),
    ids.length
      ? CampaignRecipient.aggregate<{ _id: unknown; names: string[] }>([
          { $match: { organizationId: toObjectId(organizationId), campaignId: { $in: ids.map(toObjectId) } } },
          { $sort: { guestName: 1 } },
          { $group: { _id: "$campaignId", names: { $push: "$guestName" } } },
          { $project: { names: { $slice: ["$names", 5] } } },
        ])
      : Promise.resolve([]),
    selectedIds.length
      ? EventGuest.find({ organizationId, _id: { $in: selectedIds } }).select("name")
      : Promise.resolve([]),
  ]);
  const eventNames = new Map(events.map((e) => [e.id as string, e.name]));
  const namesByCampaign = new Map(recipientPreviewRows.map((r) => [String(r._id), r.names]));
  const selectedNameById = new Map(selectedGuests.map((g) => [String(g._id), g.name]));
  return campaigns.map((c) => {
    const m = metrics.get(c.id)!;
    const fromRecipients = namesByCampaign.get(c.id) ?? [];
    const recipientNames =
      fromRecipients.length > 0
        ? fromRecipients
        : (c.targetSegment?.eventGuestIds ?? [])
            .slice(0, 5)
            .map((gid) => selectedNameById.get(String(gid)))
            .filter((n): n is string => Boolean(n));
    return {
      id: c.id as string,
      organizationId: String(c.organizationId),
      eventId: String(c.eventId),
      eventName: eventNames.get(String(c.eventId)) ?? "",
      name: c.name,
      templateId: String(c.templateId),
      templateName: c.templateName,
      status: c.status,
      targetSegment: {
        category: c.targetSegment?.category ?? undefined,
        rsvpStatus: c.targetSegment?.rsvpStatus ?? undefined,
        onlyVip: c.targetSegment?.onlyVip ?? undefined,
        sessionIds: (c.targetSegment?.sessionIds ?? []).map(String),
        groupIds: (c.targetSegment?.groupIds ?? []).map(String),
        onlyUninvited: c.targetSegment?.onlyUninvited ?? undefined,
        onlyInvited: c.targetSegment?.onlyInvited ?? undefined,
        /** Number of explicitly selected guests (the ids themselves are returned by GET /campaigns/:id). */
        selectedGuestCount: c.targetSegment?.eventGuestIds?.length ?? 0,
      },
      media: c.media?.fileId
        ? { id: String(c.media.fileId), type: c.media.type, mimeType: c.media.mimeType, size: c.media.size, filename: c.media.filename ?? undefined }
        : undefined,
      includePass: c.includePass ?? false,
      perFunctionCards: c.perFunctionCards ?? false,
      personalizedVideo: Boolean(c.personalizedVideo),
      scheduledFor: c.scheduledFor?.toISOString(),
      startedAt: c.startedAt?.toISOString(),
      completedAt: c.completedAt?.toISOString(),
      /** Unset while a running campaign's dispatch job has not yet built the recipient list. */
      recipientsBuiltAt: c.recipientsBuiltAt?.toISOString(),
      metrics: { ...m, totalTargeted: Math.max(m.totalTargeted, c.totalTargeted ?? 0) },
      recipientNames,
      failureReason: c.failureReason ?? undefined,
      createdAt: (c.get("createdAt") as Date).toISOString(),
    };
  });
}

async function findCampaignOrThrow(organizationId: string, campaignId: string) {
  const campaign = await Campaign.findOne({ _id: campaignId, organizationId });
  if (!campaign) throw Errors.notFound("Campaign");
  return campaign;
}

export async function listCampaigns(organizationId: string, filters: { eventId?: string; status?: string }, page: Pagination) {
  const query: Record<string, unknown> = { organizationId };
  if (filters.eventId) query.eventId = filters.eventId;
  if (filters.status) query.status = filters.status;
  const [campaigns, total] = await Promise.all([
    Campaign.find(query)
      .sort({ createdAt: -1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit),
    Campaign.countDocuments(query),
  ]);
  return { items: await toCampaignDtos(organizationId, campaigns), total };
}

export async function getCampaign(organizationId: string, campaignId: string) {
  const campaign = await findCampaignOrThrow(organizationId, campaignId);
  const [dto] = await toCampaignDtos(organizationId, [campaign]);
  const eventGuestIds = campaign.targetSegment?.eventGuestIds;
  return eventGuestIds?.length ? { ...dto, targetSegment: { ...dto.targetSegment, eventGuestIds: eventGuestIds.map(String) } } : dto;
}

async function validateSegment(organizationId: string, eventId: string, segment: TargetSegmentInput) {
  if (segment.sessionIds?.length) {
    const n = await EventSession.countDocuments({ organizationId, eventId, _id: { $in: segment.sessionIds } });
    if (n !== new Set(segment.sessionIds).size) throw Errors.validation("Unknown session in segment", { "targetSegment.sessionIds": ["Unknown session"] });
  }
  if (segment.eventGuestIds?.length) {
    // Every selected guest must be an invitation to this event in this organization.
    const n = await EventGuest.countDocuments({ organizationId, eventId, _id: { $in: segment.eventGuestIds } });
    const unknown = segment.eventGuestIds.length - n;
    if (unknown > 0) {
      throw Errors.validation(`${unknown} selected guest${unknown === 1 ? " is" : "s are"} not invited to this event`, {
        "targetSegment.eventGuestIds": ["Every selected guest must belong to the campaign's event"],
      });
    }
  }
}

/**
 * Stores the campaign.dispatch job for the current generation, due at scheduledFor
 * (or now). Jobs of earlier generations are cancelled; they would be no-ops anyway.
 */
async function enqueueDispatch(campaign: CampaignDoc) {
  const organizationId = String(campaign.organizationId);
  await cancelPendingJobs(
    { organizationId, type: "campaign.dispatch", "payload.campaignId": campaign.id, "payload.generation": { $ne: campaign.dispatchGeneration } },
    "superseded"
  );
  const now = new Date();
  await enqueueJob({
    type: "campaign.dispatch",
    organizationId,
    payload: { campaignId: campaign.id, generation: campaign.dispatchGeneration },
    runAt: campaign.scheduledFor && campaign.scheduledFor > now ? campaign.scheduledFor : now,
    dedupeKey: `campaign:${campaign.id}:${campaign.dispatchGeneration}`,
    maxAttempts: 5,
  });
}

export async function createCampaign(actor: ActorContext, input: CreateCampaignInput) {
  if (!input.draft) {
    await assertActiveSubscription(actor.organizationId);
  }
  const event = await findEventOrThrow(actor.organizationId, input.eventId);
  if (["cancelled", "completed"].includes(event.status)) throw Errors.conflict(`Cannot create a campaign for a ${event.status} event`);
  const template = await findTemplateOrThrow(actor.organizationId, input.templateId);
  assertTemplateSendable(template);
  await validateSegment(actor.organizationId, input.eventId, input.targetSegment);
  let media = input.mediaId ? await resolveCampaignMedia(actor.organizationId, input.mediaId) : undefined;
  const savedCard = event.invitationCard;
  const sysTpl =
    (savedCard?.templateId ? await SystemCardTemplate.findById(savedCard.templateId) : null) ??
    (await getDefaultSystemTemplateForCategory(event.category));

  const invitationCardSnapshot = savedCard
    ? {
        templateId: savedCard.templateId ? String(savedCard.templateId) : sysTpl.id,
        templateSlug: savedCard.templateSlug || sysTpl.slug,
        language: savedCard.language || "bilingual",
        personalizeName: savedCard.personalizeName ?? true,
        fieldValues: savedCard.fieldValues ?? {},
        theme: sysTpl.theme,
        category: normalizeTemplateCategory(event.category),
      }
    : undefined;

  if (!media && input.useBuiltInCard && !input.perFunctionCards && !input.includePass && template.headerType === "IMAGE") {
    const sessions = await EventSession.find({ organizationId: actor.organizationId, eventId: event._id }).sort({ startTime: 1 }).select("name");
    const ctx = buildVariableContext({
      event,
      sessionNames: sessions.map((s) => s.name),
    });
    const fv = savedCard?.fieldValues;
    const png = buildDefaultRoyalCardPng({
      eventName: fv?.eventTitle || ctx.event_name || event.name,
      hostNames: fv?.hostNames || ctx.host_names || undefined,
      eventDate: fv?.dateText || ctx.event_date || undefined,
      eventTime: fv?.timeText || ctx.event_time || undefined,
      venue: fv?.venueText || [ctx.venue, ctx.venue_city].filter(Boolean).join(", "),
      sessionsSummary: fv?.functionsText || ctx.session_names || undefined,
      customMessage: fv?.customMessage || undefined,
      speakerLine: fv?.speakerLine || undefined,
      dressCode: fv?.dressCode || undefined,
      sevadarContact: fv?.sevadarContact || undefined,
      language: (savedCard?.language as "en" | "hi" | "bilingual") || "bilingual",
      category: normalizeTemplateCategory(event.category),
      theme: sysTpl.theme ?? undefined,
    });
    const saved = await saveCampaignMedia(actor, {
      buffer: png,
      mimetype: "image/png",
      originalname: "aamantra-royal-invitation.png",
      size: png.length,
    });
    media = await resolveCampaignMedia(actor.organizationId, saved.id);
  }
  assertCampaignContent(template, media?.type, input.includePass, input.perFunctionCards);
  if (input.perFunctionCards && !(await EventSession.exists({ organizationId: actor.organizationId, eventId: event._id, status: { $ne: "cancelled" } }))) {
    throw Errors.validation("This event has no functions to make cards for", { perFunctionCards: ["Add functions first"] });
  }
  if (input.perFunctionCards && template.headerType === "VIDEO" && !media) {
    const without = await EventSession.find({
      organizationId: actor.organizationId,
      eventId: event._id,
      status: { $ne: "cancelled" },
      videoMediaId: { $exists: false },
      ...(input.inviteSessionIds?.length ? { _id: { $in: input.inviteSessionIds } } : {}),
    }).select("name");
    if (without.length) {
      const names = without.map((s) => s.name).join(", ");
      throw Errors.validation(`Choose a video for: ${names}. Or attach one video to use for them.`, { mediaId: [`No video for ${names}`] });
    }
  }
  if (input.personalizedVideo) {
    const functionVideos = input.perFunctionCards && template.headerType === "VIDEO";
    if (!functionVideos && media?.type !== "video") throw Errors.validation("Attach the video to personalize", { mediaId: ["A video is required"] });
    const problem = await personalizedVideoProblem();
    if (problem) throw Errors.validation(problem, { personalizedVideo: [problem] });
  }

  if (input.inviteSessionIds) {
    // The invitation itself tells guests about their functions, so no separate update is sent.
    await bulkAssignSessions(actor, {
      eventId: input.eventId,
      eventGuestIds: input.targetSegment.eventGuestIds!,
      sessionIds: input.inviteSessionIds,
      mode: "replace",
      notifyAdded: false,
    });
  }

  const scheduled = input.scheduledFor && input.scheduledFor.getTime() > Date.now();
  const status = input.draft ? "draft" : scheduled ? "scheduled" : "running";
  const campaign = await Campaign.create({
    organizationId: actor.organizationId,
    eventId: event._id,
    name: input.name,
    templateId: template._id,
    templateName: template.name,
    status,
    targetSegment: input.targetSegment,
    media,
    includePass: input.includePass,
    useBuiltInCard: input.useBuiltInCard,
    perFunctionCards: input.perFunctionCards,
    personalizedVideo: input.personalizedVideo,
    invitationCardSnapshot,
    isResend: Boolean(input.isResend),
    resendReason: input.resendReason?.trim() || undefined,
    scheduledFor: input.scheduledFor,
    startedAt: status === "running" ? new Date() : undefined,
    createdBy: actor.userId,
  });
  if (status !== "draft") await enqueueDispatch(campaign);

  await recordAudit(actor, {
    action: input.isResend ? "campaign.invitation_resent" : status === "running" ? "campaign.sent" : "campaign.created",
    resourceType: "campaign",
    resourceId: campaign.id,
    details: `${input.isResend ? "Resent" : status === "running" ? "Launched" : status === "scheduled" ? "Scheduled" : "Created"} campaign "${campaign.name}"`,
    metadata: {
      status,
      scheduledFor: input.scheduledFor,
      templateName: template.name,
      ...(input.isResend ? { isResend: true, resendReason: input.resendReason } : {}),
      eventId: event.id,
      mediaType: media?.type,
      includePass: input.includePass,
      selectedGuestCount: input.targetSegment.eventGuestIds?.length,
    },
  });
  return getCampaign(actor.organizationId, campaign.id);
}

export async function updateCampaign(actor: ActorContext, campaignId: string, changes: UpdateCampaignInput) {
  const campaign = await findCampaignOrThrow(actor.organizationId, campaignId);
  if (!["draft", "scheduled"].includes(campaign.status)) throw Errors.conflict(`A ${campaign.status} campaign cannot be edited`);
  if (changes.templateId) {
    const template = await findTemplateOrThrow(actor.organizationId, changes.templateId);
    assertTemplateSendable(template);
    campaign.templateId = template._id;
    campaign.templateName = template.name;
  }
  if (changes.mediaId !== undefined) {
    campaign.set("media", changes.mediaId ? await resolveCampaignMedia(actor.organizationId, changes.mediaId) : undefined);
  }
  if (changes.includePass !== undefined) campaign.includePass = changes.includePass;
  if (changes.templateId || changes.mediaId !== undefined || changes.includePass !== undefined) {
    const template = await findTemplateOrThrow(actor.organizationId, String(campaign.templateId));
    assertCampaignContent(template, campaign.media?.type as CampaignMediaType | undefined, campaign.includePass ?? false, campaign.perFunctionCards ?? false);
  }
  if (changes.targetSegment) {
    await validateSegment(actor.organizationId, String(campaign.eventId), changes.targetSegment);
    campaign.set("targetSegment", changes.targetSegment);
  }
  if (changes.name) campaign.name = changes.name;
  if (changes.scheduledFor !== undefined) campaign.scheduledFor = changes.scheduledFor ?? undefined;

  if (campaign.status === "scheduled") {
    campaign.dispatchGeneration += 1;
    if (!campaign.scheduledFor) campaign.status = "draft";
  }
  await campaign.save();
  if (campaign.status === "scheduled") await enqueueDispatch(campaign);
  await recordAudit(actor, { action: "campaign.updated", resourceType: "campaign", resourceId: campaign.id, details: `Updated campaign "${campaign.name}"`, metadata: { fields: Object.keys(changes) } });
  return getCampaign(actor.organizationId, campaignId);
}

/** Starts a draft/scheduled campaign now, or schedules it when scheduledFor is in the future. */
export async function sendCampaign(actor: ActorContext, campaignId: string) {
  await assertActiveSubscription(actor.organizationId);
  const campaign = await findCampaignOrThrow(actor.organizationId, campaignId);
  if (!["draft", "scheduled"].includes(campaign.status)) throw Errors.conflict(`A ${campaign.status} campaign cannot be sent`);
  const template = await findTemplateOrThrow(actor.organizationId, String(campaign.templateId));
  assertTemplateSendable(template);
  assertCampaignContent(template, campaign.media?.type as CampaignMediaType | undefined, campaign.includePass ?? false, campaign.perFunctionCards ?? false);
  campaign.dispatchGeneration += 1;
  campaign.scheduledFor = undefined;
  campaign.status = "running";
  campaign.startedAt = new Date();
  await campaign.save();
  await enqueueDispatch(campaign);
  await recordAudit(actor, { action: "campaign.sent", resourceType: "campaign", resourceId: campaign.id, details: `Launched campaign "${campaign.name}"` });
  return getCampaign(actor.organizationId, campaignId);
}

export async function pauseCampaign(actor: ActorContext, campaignId: string) {
  const campaign = await Campaign.findOneAndUpdate(
    { _id: campaignId, organizationId: actor.organizationId, status: { $in: ["running", "scheduled"] } },
    { $set: { status: "paused", pausedAt: new Date() }, $inc: { dispatchGeneration: 1 } },
    { new: true }
  );
  if (!campaign) {
    await findCampaignOrThrow(actor.organizationId, campaignId);
    throw Errors.conflict("Only running or scheduled campaigns can be paused");
  }
  await recordAudit(actor, { action: "campaign.paused", resourceType: "campaign", resourceId: campaign.id, details: `Paused campaign "${campaign.name}"` });
  return getCampaign(actor.organizationId, campaignId);
}

export async function resumeCampaign(actor: ActorContext, campaignId: string) {
  const current = await findCampaignOrThrow(actor.organizationId, campaignId);
  if (current.status !== "paused") throw Errors.conflict("Only paused campaigns can be resumed");
  const stillScheduled = !current.recipientsBuiltAt && current.scheduledFor && current.scheduledFor.getTime() > Date.now();
  const campaign = await Campaign.findOneAndUpdate(
    { _id: campaignId, organizationId: actor.organizationId, status: "paused" },
    {
      $set: { status: stillScheduled ? "scheduled" : "running", ...(stillScheduled ? {} : { startedAt: current.startedAt ?? new Date() }) },
      $unset: { pausedAt: 1, failureReason: 1 },
      $inc: { dispatchGeneration: 1 },
    },
    { new: true }
  );
  if (!campaign) throw Errors.conflict("Campaign state changed; please retry");
  await enqueueDispatch(campaign);
  await recordAudit(actor, { action: "campaign.resumed", resourceType: "campaign", resourceId: campaign.id, details: `Resumed campaign "${campaign.name}"` });
  return getCampaign(actor.organizationId, campaignId);
}

export async function cancelCampaign(actor: ActorContext, campaignId: string) {
  const campaign = await Campaign.findOneAndUpdate(
    { _id: campaignId, organizationId: actor.organizationId, status: { $in: ["draft", "scheduled", "running", "paused"] } },
    { $set: { status: "cancelled", cancelledAt: new Date() }, $inc: { dispatchGeneration: 1 } },
    { new: true }
  );
  if (!campaign) {
    await findCampaignOrThrow(actor.organizationId, campaignId);
    throw Errors.conflict("This campaign can no longer be cancelled");
  }
  await CampaignRecipient.updateMany(
    { organizationId: actor.organizationId, campaignId: campaign._id, status: "pending" },
    { $set: { status: "suppressed", suppressionReason: "campaign_cancelled" } }
  );
  await recordAudit(actor, { action: "campaign.cancelled", resourceType: "campaign", resourceId: campaign.id, details: `Cancelled campaign "${campaign.name}"` });
  return getCampaign(actor.organizationId, campaignId);
}

export async function cancelActiveCampaignsForEvent(actor: ActorContext, eventId: string) {
  const active = await Campaign.find({ organizationId: actor.organizationId, eventId, status: { $in: ["draft", "scheduled", "running", "paused"] } }).select("_id");
  for (const c of active) await cancelCampaign(actor, c.id as string);
}

/** Opt-out / suppression: pending sends to this contact are withdrawn. */
export async function suppressPendingRecipientsForGuest(organizationId: string, guestId: string, reason: string) {
  await CampaignRecipient.updateMany(
    { organizationId, guestId, status: "pending" },
    { $set: { status: "suppressed", suppressionReason: reason } }
  );
}

export async function listRecipients(organizationId: string, campaignId: string, filters: { status?: string }, page: Pagination) {
  await findCampaignOrThrow(organizationId, campaignId);
  const query: Record<string, unknown> = { organizationId, campaignId };
  if (filters.status) query.status = filters.status;
  const [items, total] = await Promise.all([
    CampaignRecipient.find(query)
      .sort({ guestName: 1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit),
    CampaignRecipient.countDocuments(query),
  ]);
  const guestIds = items.map((r) => r.eventGuestId);
  const guests = guestIds.length
    ? await EventGuest.find({ organizationId, _id: { $in: guestIds } }).select("rsvpStatus")
    : [];
  const rsvpByGuestId = new Map(guests.map((g) => [String(g._id), g.rsvpStatus]));
  return {
    items: items.map((r) => ({
      id: r.id as string,
      campaignId: String(r.campaignId),
      guestId: String(r.eventGuestId),
      guestName: r.guestName,
      mobile: r.mobile,
      status: r.status,
      rsvpStatus: rsvpByGuestId.get(String(r.eventGuestId)) ?? "no_response",
      sentAt: r.sentAt?.toISOString(),
      deliveredAt: r.deliveredAt?.toISOString(),
      readAt: r.readAt?.toISOString(),
      failedAt: r.failedAt?.toISOString(),
      errorCode: r.errorCode ?? undefined,
      suppressionReason: r.suppressionReason ?? undefined,
      errorMessage: r.errorMessage ?? r.suppressionReason ?? undefined,
    })),
    total,
  };
}

/** Renders and uploads one function's card for one recipient. */
async function functionCardHeader(event: EventDoc, session: EventSessionDoc, guestName: string, phoneNumberId: string | undefined) {
  const card = await renderFunctionCard({ event, session, guestName });
  const id = await uploadMedia({ phoneNumberId, buffer: card.buffer, mimeType: card.mimeType, filename: card.filename });
  return { type: "image" as const, id };
}

const functionVideoUploads = new Map<string, { id: string; at: number }>();

/** One function's video: greeting this guest when the campaign is personalized, otherwise uploaded once and reused. */
async function functionVideoHeader(
  event: EventDoc,
  session: EventSessionDoc,
  guestName: string,
  phoneNumberId: string | undefined,
  campaign?: Pick<CampaignDoc, "media" | "personalizedVideo">
) {
  const fileId = session.videoMediaId ?? campaign?.media?.fileId;
  if (!fileId) throw new Error(`Choose a video for ${session.name}`);
  if (campaign?.personalizedVideo) return personalizedVideoHeader(videoConfig(campaign, fileId), event, guestName, [session.name], phoneNumberId);
  const key = `${String(fileId)}:${phoneNumberId ?? ""}`;
  const known = functionVideoUploads.get(key);
  if (known && Date.now() - known.at < 24 * 3600 * 1000) return { type: "video" as const, id: known.id };
  const id = await uploadMedia({ phoneNumberId, buffer: await readCampaignMediaBuffer(fileId), mimeType: "video/mp4", filename: "invitation.mp4" });
  functionVideoUploads.set(key, { id, at: Date.now() });
  return { type: "video" as const, id };
}

async function firstFunctionHeader(template: TemplateDoc, event: EventDoc, phoneNumberId: string | undefined, campaign?: CampaignDoc) {
  if (template.headerType !== "VIDEO") return firstFunctionCardHeader(event, phoneNumberId);
  const session = await EventSession.findOne({
    organizationId: event.organizationId,
    eventId: event._id,
    status: { $ne: "cancelled" },
    ...(campaign?.media ? {} : { videoMediaId: { $exists: true } }),
  }).sort({ startTime: 1 });
  if (!session) throw Errors.validation("Choose a video for the functions first");
  return functionVideoHeader(event, session, "Test Guest", phoneNumberId, campaign);
}

async function firstFunctionCardHeader(event: EventDoc, phoneNumberId: string | undefined) {
  const session = await EventSession.findOne({ organizationId: event.organizationId, eventId: event._id, status: { $ne: "cancelled" } }).sort({ startTime: 1 });
  if (!session) throw Errors.validation("This event has no functions to make cards for");
  return functionCardHeader(event, session, "Test Guest", phoneNumberId);
}

/** The campaign video with a spoken greeting for this guest, uploaded to WhatsApp. */
async function personalizedVideoHeader(
  config: { fileId: Types.ObjectId; voiceId?: string | null; language?: string | null; script?: string | null; subtitles?: boolean | null },
  event: EventDoc,
  guestName: string,
  functionNames: string[],
  phoneNumberId: string | undefined
) {
  const video = await buildPersonalizedVideo({
    baseVideo: await readCampaignMediaBuffer(config.fileId),
    guestName,
    eventTitle: event.name,
    functionNames,
    voiceId: config.voiceId ?? undefined,
    language: config.language === "en" ? "en" : "hi",
    script: config.script ?? undefined,
    subtitles: config.subtitles !== false,
  });
  const id = await uploadMedia({ phoneNumberId, buffer: video, mimeType: "video/mp4", filename: "invitation.mp4" });
  return { type: "video" as const, id };
}

function videoConfig(campaign: Pick<CampaignDoc, "media" | "personalizedVideo">, fileId = campaign.media!.fileId) {
  const p = campaign.personalizedVideo;
  return { fileId, voiceId: p?.voiceId, language: p?.language, script: p?.script, subtitles: p?.subtitles };
}

/** Sends a template with sample guest data to one number. Returns the normalized number. */
async function sendTestTemplate(
  actor: ActorContext,
  input: {
    eventId: string;
    template: TemplateDoc;
    rawMobile: string;
    headerMediaFor: (phoneNumberId: string | undefined) => Promise<{ type: CampaignMediaType; id: string } | undefined>;
    campaignId?: CampaignDoc["_id"];
    /** Fill pass fields (and a QR image header) with a sample pass. */
    includePass?: boolean;
  }
) {
  assertTemplateSendable(input.template);
  const org = await Organization.findById(actor.organizationId);
  const mobile = normalizeMobile(input.rawMobile, org?.settings?.defaultCountryCode ?? "91");
  if (!mobile.valid) throw Errors.validation("Invalid mobile number", { mobile: [mobile.error] });
  const event = await findEventOrThrow(actor.organizationId, input.eventId);
  try {
    const headerMedia = await input.headerMediaFor(await phoneNumberIdFor(actor.organizationId));
    const samplePass = input.includePass ? { passCode: SAMPLE_PASS_CODE, url: sampleQrUrl() } : undefined;
    await sendTemplateToGuest({
      organizationId: actor.organizationId,
      mobile: mobile.e164,
      guestName: "Test recipient",
      headerMedia,
      headerMediaUrl: samplePass && !headerMedia && input.template.headerType === "IMAGE" ? samplePass.url : undefined,
      eventId: event._id,
      template: input.template,
      context: buildVariableContext({ event, invitation: { name: "Test Guest", allowedCompanions: 1 }, organizationName: org?.name, pass: samplePass }),
      purpose: "test",
      campaignId: input.campaignId,
    });
  } catch (err) {
    if (err instanceof WhatsAppSendError) throw Errors.whatsapp(`Test message failed: ${err.message}`, { code: err.code });
    throw err;
  }
  return mobile.e164;
}

/** Sends the campaign template to an arbitrary number for preview. Not counted in metrics. */
export async function sendTestMessage(actor: ActorContext, campaignId: string, rawMobile: string) {
  const campaign = await findCampaignOrThrow(actor.organizationId, campaignId);
  const template = await findTemplateOrThrow(actor.organizationId, String(campaign.templateId));
  assertCampaignContent(template, campaign.media?.type as CampaignMediaType | undefined, campaign.includePass ?? false, campaign.perFunctionCards ?? false);
  const mobile = await sendTestTemplate(actor, {
    eventId: String(campaign.eventId),
    template,
    rawMobile,
    headerMediaFor: async (phoneNumberId) => {
      if (!campaign.perFunctionCards && !campaign.personalizedVideo) return ensureWhatsAppMedia(campaign, phoneNumberId);
      const event = await findEventOrThrow(actor.organizationId, String(campaign.eventId));
      if (campaign.perFunctionCards) return firstFunctionHeader(template, event, phoneNumberId, campaign);
      const sessions = await EventSession.find({ organizationId: actor.organizationId, eventId: event._id, status: { $ne: "cancelled" } }).sort({ startTime: 1 });
      return personalizedVideoHeader(videoConfig(campaign), event, "Test Guest", sessions.map((s) => s.name), phoneNumberId);
    },
    campaignId: campaign._id,
    includePass: campaign.includePass ?? false,
  });
  await recordAudit(actor, { action: "campaign.test_sent", resourceType: "campaign", resourceId: campaign.id, details: `Sent test message to ${mobile}` });
  return { success: true, message: "Test WhatsApp message sent" };
}

/** Test send from the campaign form: uses the chosen event, template and attachment before the campaign exists. */
export async function sendDraftTestMessage(
  actor: ActorContext,
  input: { eventId: string; templateId: string; mediaId?: string; mobile: string; includePass?: boolean; perFunctionCards?: boolean }
) {
  const template = await findTemplateOrThrow(actor.organizationId, input.templateId);
  const media = input.mediaId ? await resolveCampaignMedia(actor.organizationId, input.mediaId) : undefined;
  assertCampaignContent(template, media?.type, input.includePass ?? false, input.perFunctionCards ?? false);
  const mobile = await sendTestTemplate(actor, {
    eventId: input.eventId,
    template,
    rawMobile: input.mobile,
    headerMediaFor: async (phoneNumberId) => {
      if (input.perFunctionCards) {
        return firstFunctionHeader(template, await findEventOrThrow(actor.organizationId, input.eventId), phoneNumberId);
      }
      return input.mediaId ? uploadStoredMediaToWhatsApp(actor.organizationId, input.mediaId, phoneNumberId) : undefined;
    },
    includePass: input.includePass,
  });
  await recordAudit(actor, {
    action: "campaign.test_sent",
    resourceType: "campaign",
    details: `Sent test message to ${mobile} using template "${template.name}"`,
    metadata: { eventId: input.eventId, templateId: input.templateId, mediaType: media?.type },
  });
  return { success: true, message: `Test WhatsApp message sent to ${mobile}` };
}

// ---------------------------------------------------------------------------
// Background side (campaign.dispatch job)
// ---------------------------------------------------------------------------

type SegmentFilter = {
  category?: string | null;
  rsvpStatus?: string | null;
  onlyVip?: boolean | null;
  sessionIds?: Array<string | Types.ObjectId> | null;
  groupIds?: Array<string | Types.ObjectId> | null;
  onlyUninvited?: boolean | null;
  onlyInvited?: boolean | null;
  eventGuestIds?: Array<string | Types.ObjectId> | null;
};

/**
 * EventGuest filter for a campaign audience. An explicit selection (eventGuestIds) is one
 * more condition, so every other filter and the cancelled-invitation rule still apply.
 * Values are ObjectIds so the filter also works in aggregations.
 */
function segmentQuery(
  organizationId: string | Types.ObjectId,
  eventId: string | Types.ObjectId,
  s: SegmentFilter = {},
  options: { isResend?: boolean } = {}
): Record<string, unknown> {
  const query: Record<string, unknown> = {
    organizationId: toObjectId(organizationId),
    eventId: toObjectId(eventId),
    rsvpStatus: s.rsvpStatus ?? { $ne: "cancelled" },
  };
  if (s.category) query.category = s.category;
  if (s.onlyVip) query.isVip = true;
  if (s.sessionIds?.length) query.invitedSessionIds = { $in: s.sessionIds.map(toObjectId) };
  if (s.groupIds?.length) query.groupId = { $in: s.groupIds.map(toObjectId) };
  if (s.onlyUninvited || (!options.isResend && !s.onlyInvited)) query.invitedAt = { $exists: false };
  else if (s.onlyInvited) query.invitedAt = { $exists: true };
  if (s.eventGuestIds?.length) query._id = { $in: s.eventGuestIds.map(toObjectId) };
  return query;
}

/**
 * Who a segment reaches, before anything is sent: matched invitations, and how many of them
 * the consent rules would suppress (the same rules the dispatch job applies).
 */
export async function previewAudience(
  organizationId: string,
  input: { eventId: string; targetSegment: TargetSegmentInput; isResend?: boolean }
) {
  await findEventOrThrow(organizationId, input.eventId);
  await validateSegment(organizationId, input.eventId, input.targetSegment);
  const skipAlreadyInvited = !input.isResend && !input.targetSegment.onlyInvited;
  const [rows, alreadyInvitedSkipped] = await Promise.all([
    EventGuest.aggregate<{ _id: string | null; n: number }>([
      { $match: segmentQuery(organizationId, input.eventId, input.targetSegment, { isResend: input.isResend }) },
      { $lookup: { from: Guest.collection.name, localField: "guestId", foreignField: "_id", as: "contact" } },
      { $unwind: { path: "$contact", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: {
            $switch: {
              branches: [
                { case: { $eq: [{ $ifNull: ["$contact._id", null] }, null] }, then: "contact_missing" },
                { case: { $eq: ["$contact.optedOut", true] }, then: "opted_out" },
                { case: { $eq: ["$contact.communicationSuppressed", true] }, then: "suppressed" },
                { case: { $eq: ["$contact.mobileValid", false] }, then: "invalid_mobile" },
              ],
              default: null,
            },
          },
          n: { $sum: 1 },
        },
      },
    ]),
    skipAlreadyInvited
      ? EventGuest.countDocuments({
          ...segmentQuery(organizationId, input.eventId, input.targetSegment, { isResend: true }),
          invitedAt: { $exists: true },
        })
      : Promise.resolve(0),
  ]);
  const suppressed: Record<string, number> = {};
  let matched = 0;
  let eligible = 0;
  for (const row of rows) {
    matched += row.n;
    if (row._id) suppressed[row._id] = row.n;
    else eligible += row.n;
  }
  return {
    matched,
    eligible,
    alreadyInvitedSkipped,
    suppressed,
    // Selected guests the other filters exclude (for example a cancelled invitation).
    selectedNotMatched: input.targetSegment.eventGuestIds ? input.targetSegment.eventGuestIds.length - matched : 0,
  };
}

async function currentCampaign(organizationId: string, campaignId: string, generation: number) {
  const campaign = await Campaign.findOne({ _id: campaignId, organizationId });
  if (!campaign || campaign.dispatchGeneration !== generation) return null;
  return campaign;
}

export type DispatchResult =
  | { skipped: string }
  | { sent: number; remaining: boolean; transientFailures: number };

/**
 * campaign.dispatch job: materializes recipients once (idempotent via the unique
 * campaignId+eventGuestId index), then sends one batch of pending recipients.
 * `remaining` tells the scheduler to run the job again for the next batch.
 */
export async function dispatchCampaign(
  data: { organizationId: string; campaignId: string; generation: number },
  batchSize = CAMPAIGN_SEND_BATCH
): Promise<DispatchResult> {
  let campaign = await currentCampaign(data.organizationId, data.campaignId, data.generation);
  if (!campaign) return { skipped: "stale_or_missing" };

  if (campaign.status === "scheduled") {
    campaign = await Campaign.findOneAndUpdate(
      { _id: campaign._id, organizationId: data.organizationId, status: "scheduled", dispatchGeneration: data.generation },
      { $set: { status: "running", startedAt: new Date() } },
      { new: true }
    );
    if (!campaign) return { skipped: "state_changed" };
  }
  if (campaign.status !== "running") return { skipped: campaign.status };

  const event = await Event.findOne({ _id: campaign.eventId, organizationId: data.organizationId });
  if (!event || event.status === "cancelled") {
    await Campaign.updateOne({ _id: campaign._id, organizationId: data.organizationId }, { $set: { status: "cancelled", cancelledAt: new Date(), failureReason: "Event cancelled" } });
    return { skipped: "event_cancelled" };
  }
  const template = await Template.findOne({ _id: campaign.templateId, organizationId: data.organizationId });
  const templateProblem = templateSendProblem(template);
  if (templateProblem) {
    await Campaign.updateOne({ _id: campaign._id, organizationId: data.organizationId }, { $set: { status: "failed", failureReason: templateProblem.slice(0, 500) } });
    return { skipped: "template_not_approved" };
  }

  if (!campaign.recipientsBuiltAt) {
    let lastId: unknown = null;
    let total = 0;
    const audience = segmentQuery(data.organizationId, campaign.eventId, campaign.targetSegment ?? {}, {
      isResend: Boolean(campaign.isResend),
    });
    const selection = audience._id as Record<string, unknown> | undefined;
    for (;;) {
      // Keyset pagination on _id, merged with (never replacing) an explicit guest selection.
      const batch = await EventGuest.find({ ...audience, ...(lastId ? { _id: { ...selection, $gt: lastId } } : {}) })
        .sort({ _id: 1 })
        .limit(RECIPIENT_BATCH);
      if (batch.length === 0) break;
      lastId = batch[batch.length - 1]._id;
      const contacts = await Guest.find({ organizationId: data.organizationId, _id: { $in: batch.map((b) => b.guestId) } }).select(
        "optedOut communicationSuppressed mobileValid"
      );
      const byId = new Map(contacts.map((c) => [c.id as string, c]));
      const docs = batch.map((eg) => {
        const c = byId.get(String(eg.guestId));
        const reason = !c ? "contact_missing" : c.optedOut ? "opted_out" : c.communicationSuppressed ? "suppressed" : c.mobileValid === false ? "invalid_mobile" : null;
        return {
          organizationId: data.organizationId,
          campaignId: campaign!._id,
          eventId: campaign!.eventId,
          eventGuestId: eg._id,
          guestId: eg.guestId,
          guestName: eg.name,
          mobile: eg.mobile,
          status: reason ? "suppressed" : "pending",
          suppressionReason: reason ?? undefined,
        };
      });
      try {
        await CampaignRecipient.insertMany(docs, { ordered: false });
      } catch (err) {
        // A retried dispatch hits the unique index for already-created recipients: expected.
        if (!isDuplicateKeyError(err) && !(err as { writeErrors?: unknown[] }).writeErrors) throw err;
      }
      total += batch.length;
    }
    if (total === 0) {
      // Nothing matched: say so instead of finishing as an empty "completed" campaign.
      await Campaign.updateOne(
        { _id: campaign._id, organizationId: data.organizationId, status: "running" },
        {
          $set: {
            status: "failed",
            recipientsBuiltAt: new Date(),
            totalTargeted: 0,
            completedAt: new Date(),
            failureReason: NO_AUDIENCE_REASON,
          },
        }
      );
      return { skipped: "no_matching_guests" };
    }
    await Campaign.updateOne({ _id: campaign._id, organizationId: data.organizationId }, { $set: { recipientsBuiltAt: new Date(), totalTargeted: total } });
  }

  // A process that crashed mid-send leaves a stale claim. Delivery is unknown, so the
  // recipient is marked failed rather than risking a duplicate message.
  await CampaignRecipient.updateMany(
    { organizationId: data.organizationId, campaignId: campaign._id, status: "pending", claimedAt: { $lt: new Date(Date.now() - STALE_CLAIM_MS) } },
    { $set: { status: "failed", failedAt: new Date(), errorMessage: "Send interrupted; delivery unknown" } }
  );

  // Upload the attachment to WhatsApp once, before parallel sends reuse its media id.
  try {
    if (!campaign.personalizedVideo && !campaign.perFunctionCards) await ensureWhatsAppMedia(campaign, await phoneNumberIdFor(data.organizationId));
  } catch (err) {
    if (err instanceof WhatsAppSendError && err.accountLevel) {
      await pauseForAccountProblem(data.organizationId, campaign.id, err);
      return { skipped: "whatsapp_account_error" };
    }
    if (err instanceof WhatsAppSendError && err.permanent) {
      await Campaign.updateOne(
        { _id: campaign._id, organizationId: data.organizationId },
        { $set: { status: "failed", failureReason: `Invitation media upload failed: ${err.message}`.slice(0, 500) } }
      );
      return { skipped: "media_upload_failed" };
    }
    throw err;
  }

  const batch = await CampaignRecipient.find({ organizationId: data.organizationId, campaignId: campaign._id, status: "pending", claimedAt: { $exists: false } })
    .sort({ _id: 1 })
    .limit(batchSize)
    .select("_id");

  let sent = 0;
  let transientFailures = 0;
  const todo = batch.map((r) => r.id as string);
  const sendNext = async (): Promise<void> => {
    for (let recipientId = todo.shift(); recipientId; recipientId = todo.shift()) {
      try {
        const res = await sendCampaignRecipient({ organizationId: data.organizationId, campaignId: campaign.id, recipientId, generation: data.generation });
        if ("sent" in res) sent++;
      } catch {
        // Already logged and released (or failed) by sendCampaignRecipient.
        transientFailures++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SEND_CONCURRENCY, batch.length) }, sendNext));

  const done = await completeCampaignIfDone(data.organizationId, campaign.id);
  const remaining = !done && (await CampaignRecipient.exists({ organizationId: data.organizationId, campaignId: campaign._id, status: "pending" })) !== null;
  return { sent, remaining, transientFailures };
}

/**
 * The WhatsApp account itself rejected a send (invalid token, unregistered number, blocked or
 * unpaid account). Every further send would fail the same way, so the campaign is paused with
 * the reason; unsent guests stay pending and "Resume" continues once the account is fixed.
 */
async function pauseForAccountProblem(organizationId: string, campaignId: string, err: WhatsAppSendError) {
  const paused = await Campaign.findOneAndUpdate(
    { _id: campaignId, organizationId, status: "running" },
    {
      $set: {
        status: "paused",
        pausedAt: new Date(),
        failureReason: `Paused: WhatsApp rejected the sending account (${err.message}). Fix the WhatsApp configuration, then resume.`.slice(0, 500),
      },
      $inc: { dispatchGeneration: 1 },
    },
    { new: true }
  );
  if (paused) {
    logger.error({ campaignId, code: err.code, err: err.message }, "Campaign paused: WhatsApp account error");
    await recordAudit(systemActor(organizationId, "campaign-scheduler"), {
      action: "campaign.paused",
      resourceType: "campaign",
      resourceId: campaignId,
      details: `Campaign "${paused.name}" paused: WhatsApp account error ${err.code ?? ""}`.trim(),
      metadata: { code: err.code, message: err.message.slice(0, 300) },
    });
  }
}

export async function completeCampaignIfDone(organizationId: string, campaignId: string) {
  const pending = await CampaignRecipient.countDocuments({ organizationId, campaignId, status: "pending" });
  if (pending > 0) return false;
  const done = await Campaign.findOneAndUpdate(
    { _id: campaignId, organizationId, status: "running", recipientsBuiltAt: { $exists: true } },
    { $set: { status: "completed", completedAt: new Date() } },
    { new: true }
  );
  if (done) {
    await recordAudit(systemActor(organizationId, "campaign-scheduler"), {
      action: "campaign.completed",
      resourceType: "campaign",
      resourceId: campaignId,
      details: `Campaign "${done.name}" finished sending`,
    });
  }
  return Boolean(done);
}

/**
 * whatsapp.send-campaign-message job. Claims the recipient atomically so a message is
 * sent at most once even if the job is retried or duplicated.
 */
export async function sendCampaignRecipient(data: { organizationId: string; campaignId: string; recipientId: string; generation: number }) {
  const campaign = await currentCampaign(data.organizationId, data.campaignId, data.generation);
  if (!campaign || campaign.status !== "running") return { skipped: "campaign_not_running" };

  const recipient = await CampaignRecipient.findOneAndUpdate(
    { _id: data.recipientId, organizationId: data.organizationId, campaignId: campaign._id, status: "pending", claimedAt: { $exists: false } },
    { $set: { claimedAt: new Date() } },
    { new: true }
  );
  if (!recipient) return { skipped: "already_processed" };

  const [contact, invitation, event, template, org] = await Promise.all([
    Guest.findOne({ _id: recipient.guestId, organizationId: data.organizationId }),
    EventGuest.findOne({ _id: recipient.eventGuestId, organizationId: data.organizationId }),
    Event.findOne({ _id: campaign.eventId, organizationId: data.organizationId }),
    Template.findOne({ _id: campaign.templateId, organizationId: data.organizationId }),
    Organization.findById(data.organizationId).select("name"),
  ]);

  const blockReason = !contact
    ? "contact_missing"
    : contact.optedOut
      ? "opted_out"
      : contact.communicationSuppressed
        ? "suppressed"
        : contact.mobileValid === false
          ? "invalid_mobile"
          : !invitation || invitation.rsvpStatus === "cancelled"
            ? "invitation_cancelled"
            : !event || event.status === "cancelled"
              ? "event_cancelled"
              : templateSendProblem(template)
                ? "template_not_approved"
                : null;
  if (blockReason) {
    await CampaignRecipient.updateOne({ _id: recipient._id, organizationId: data.organizationId }, { $set: { status: "suppressed", suppressionReason: blockReason } });
    await completeCampaignIfDone(data.organizationId, campaign.id);
    return { skipped: blockReason };
  }

  const sessions = await EventSession.find({
    organizationId: data.organizationId,
    eventId: event!._id,
    status: { $ne: "cancelled" },
    ...(invitation!.invitedSessionIds?.length ? { _id: { $in: invitation!.invitedSessionIds } } : {}),
  }).sort({ startTime: 1 });
  if (campaign.perFunctionCards && sessions.length === 0) {
    await CampaignRecipient.updateOne({ _id: recipient._id, organizationId: data.organizationId }, { $set: { status: "suppressed", suppressionReason: "no_functions" } });
    await completeCampaignIfDone(data.organizationId, campaign.id);
    return { skipped: "no_functions" };
  }
  // A guest picked for only some functions must never get a card listing the others.
  const limitedInvite = Boolean(invitation!.invitedSessionIds?.length);

  const { token: portalToken } = await issueGuestAccessToken(invitation!);
  const portalBase = (env.FRONTEND_URL ?? env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
  const guestPortalUrl = portalBase ? `${portalBase}/guest/${portalToken}` : `/guest/${portalToken}`;

  const hasFlowButton = (template!.buttons ?? []).some((b) => b.type === "FLOW");
  // The accommodation / transportation form is static: Meta rejects data its screen does not declare.
  const isStayForm = String(event!.rsvpFollowUp?.stayTemplateId ?? "") === String(template!._id);
  const useFlow = hasFlowButton && !isStayForm && (event!.rsvpConfig?.rsvpMode ?? "buttons_and_link") === "flow";
  // Every Flow button carries the token that ties the answer to this guest.
  const flowToken = hasFlowButton
    ? signFlowToken({ o: data.organizationId, e: event!.id as string, g: invitation!.id as string, c: campaign.id as string })
    : undefined;
  const tz = event!.timezone ?? "Asia/Kolkata";
  const flowActionData = useFlow
    ? {
        event_name: event!.name,
        guest_name: invitation!.name,
        max_pax: 1 + invitation!.allowedCompanions,
        functions: sessions.map((s) => ({
          id: s.id as string,
          title: s.name,
          description: `${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(s.startTime)} • ${s.venueName || event!.venue?.name || ""}`.slice(0, 72),
        })),
        collect_accommodation: Boolean(event!.rsvpConfig?.collectAccommodation),
        collect_transport: Boolean(event!.rsvpConfig?.collectTransport),
        portal_url: guestPortalUrl,
      }
    : undefined;

  try {
    // The guest's QR entry pass is issued on first send and reused on later ones.
    const pass = campaign.includePass ? await ensureCurrentPass(data.organizationId, event!, invitation!) : null;
    if (campaign.includePass && !pass) {
      await CampaignRecipient.updateOne({ _id: recipient._id, organizationId: data.organizationId }, { $set: { status: "suppressed", suppressionReason: "pass_not_active" } });
      await completeCampaignIfDone(data.organizationId, campaign.id);
      return { skipped: "pass_not_active" };
    }
    const passUrl = pass ? publicQrUrl(passToken(pass)) : undefined;
    const senderPhoneId = await phoneNumberIdFor(data.organizationId);
    // Personalized and per-function media are made for each guest below.
    let headerMedia = campaign.personalizedVideo || campaign.perFunctionCards ? undefined : await ensureWhatsAppMedia(campaign, senderPhoneId);
    const snap = campaign.invitationCardSnapshot as
      | {
          personalizeName?: boolean;
          language?: "en" | "hi" | "bilingual";
          category?: "wedding" | "corporate" | "spiritual";
          theme?: Record<string, string>;
          fieldValues?: Record<string, string>;
        }
      | undefined;

    if (
      campaign.useBuiltInCard &&
      !campaign.perFunctionCards &&
      !campaign.includePass &&
      template!.headerType === "IMAGE" &&
      (snap?.personalizeName || limitedInvite)
    ) {
      const ctx = buildVariableContext({
        event: event!,
        invitation,
        organizationName: org?.name,
        sessionNames: sessions.map((s) => s.name),
      });
      const fv = snap?.fieldValues ?? {};
      const personalPng = buildDefaultRoyalCardPng({
        eventName: fv.eventTitle || ctx.event_name || event!.name,
        hostNames: fv.hostNames || ctx.host_names || undefined,
        eventDate: fv.dateText || ctx.event_date || undefined,
        eventTime: fv.timeText || ctx.event_time || undefined,
        venue: fv.venueText || [ctx.venue, ctx.venue_city].filter(Boolean).join(", "),
        sessionsSummary: (limitedInvite ? undefined : fv.functionsText) || ctx.session_names || undefined,
        guestName: snap?.personalizeName ? invitation!.name : undefined,
        customMessage: fv.customMessage || undefined,
        speakerLine: fv.speakerLine || undefined,
        dressCode: fv.dressCode || undefined,
        sevadarContact: fv.sevadarContact || undefined,
        language: snap?.language || "bilingual",
        category: snap?.category || normalizeTemplateCategory(event!.category),
        theme: snap?.theme,
      });
      const uploadedId = await uploadMedia({
        phoneNumberId: senderPhoneId,
        buffer: personalPng,
        mimeType: "image/png",
        filename: `invite-${String(invitation!._id)}.png`,
      });
      headerMedia = { type: "image", id: uploadedId };
    }
    if (campaign.personalizedVideo && campaign.media?.type === "video" && !campaign.perFunctionCards) {
      headerMedia = await personalizedVideoHeader(videoConfig(campaign), event!, invitation!.name, sessions.map((s) => s.name), senderPhoneId);
    }

    const sendInvitation = (
      header: typeof headerMedia,
      context: VariableContext,
      sessionId?: EventSessionDoc["_id"],
      purpose: "invitation" | "function_invitation" = "invitation"
    ) =>
      sendTemplateToGuest({
        organizationId: data.organizationId,
        headerMedia: header,
        headerMediaUrl: pass && qrFillsHeader(template!, campaign) ? passUrl : undefined,
        flowToken,
        flowActionData,
        passId: pass?._id,
        mobile: contact!.mobile,
        guestName: contact!.name,
        guestId: contact!._id,
        eventGuestId: invitation!._id,
        eventId: event!._id,
        template: template!,
        context,
        purpose,
        isResend: Boolean(campaign.isResend),
        resendReason: campaign.resendReason ?? undefined,
        campaignId: campaign._id,
        campaignRecipientId: recipient._id,
        sessionId,
      });
    const contextFor = (names: string[]) =>
      buildVariableContext({
        event: event!,
        invitation,
        organizationName: org?.name,
        sessionNames: names,
        pass: pass ? { passCode: pass.passCode, url: passUrl } : undefined,
        guestPortalUrl,
      });

    let message: MessageDoc | null = null;
    if (campaign.perFunctionCards) {
      // Cards already delivered to this recipient are skipped when a failed send is retried.
      const earlier = await Message.find({
        organizationId: data.organizationId,
        campaignRecipientId: recipient._id,
        status: { $in: ["sent", "delivered", "read"] },
      });
      for (const session of sessions) {
        const already = earlier.find((m) => String(m.sessionId) === session.id);
        if (already) {
          message ??= already;
          continue;
        }
        const place = functionPlace(session, event!.venue);
        const when = (style: Intl.DateTimeFormatOptions) =>
          new Intl.DateTimeFormat("en-IN", { ...style, timeZone: session.timezone || tz }).format(session.startTime);
        const sent = await sendInvitation(
          template!.headerType === "VIDEO"
            ? await functionVideoHeader(event!, session, invitation!.name, senderPhoneId, campaign)
            : await functionCardHeader(event!, session, invitation!.name, senderPhoneId),
          {
            ...contextFor([session.name]),
            event_name: `${session.name} - ${event!.name}`,
            event_date: when({ dateStyle: "medium" }),
            event_time: when({ timeStyle: "short" }),
            venue: place.name ?? "",
            venue_address: place.address ?? "",
            dress_code: session.dressCode ?? event!.dressCode ?? "",
          },
          session._id,
          message ? "function_invitation" : "invitation"
        );
        message ??= sent;
      }
    } else {
      message = await sendInvitation(headerMedia, contextFor(sessions.map((s) => s.name)));
    }
    if (!message) throw new Error("No invitation message was sent");
    await CampaignRecipient.updateOne(
      { _id: recipient._id, organizationId: data.organizationId, status: "pending" },
      { $set: { status: "sent", sentAt: message.sentAt, messageId: message._id, waMessageId: message.waMessageId } }
    );
    const sentTime = message.sentAt ?? new Date();
    await EventGuest.updateOne(
      { _id: invitation!._id, organizationId: data.organizationId, invitedAt: { $exists: false } },
      { $set: { invitedAt: sentTime } }
    );
    await EventGuest.updateOne(
      { _id: invitation!._id, organizationId: data.organizationId },
      { $set: { lastInvitedAt: sentTime }, $inc: { invitationSentCount: 1 } }
    );
    if (pass) {
      await Pass.updateOne({ _id: pass._id, organizationId: data.organizationId }, { $set: { deliveryStatus: "sent", lastSentAt: message.sentAt ?? new Date() } });
    }
  } catch (err) {
    if (err instanceof WhatsAppSendError && err.accountLevel) {
      // Not this guest's fault: keep them pending (unclaimed, no attempt counted) and stop the campaign.
      await CampaignRecipient.updateOne({ _id: recipient._id, organizationId: data.organizationId }, { $unset: { claimedAt: 1 } });
      await pauseForAccountProblem(data.organizationId, campaign.id, err);
      return { skipped: "whatsapp_account_error" };
    }
    if (err instanceof WhatsAppSendError && err.permanent) {
      await CampaignRecipient.updateOne(
        { _id: recipient._id, organizationId: data.organizationId },
        { $set: { status: "failed", failedAt: new Date(), errorCode: err.code, errorMessage: err.message.slice(0, 500) } }
      );
      await applyPermanentSendFailure(systemActor(data.organizationId, "campaign-scheduler"), contact!, err.code);
    } else if ((recipient.sendAttempts ?? 0) + 1 >= MAX_RECIPIENT_SEND_ATTEMPTS) {
      await CampaignRecipient.updateOne(
        { _id: recipient._id, organizationId: data.organizationId },
        { $set: { status: "failed", failedAt: new Date(), errorMessage: (err as Error).message.slice(0, 500) }, $inc: { sendAttempts: 1 } }
      );
      logger.warn({ err: (err as Error).message, recipientId: recipient.id }, "Campaign send failed on final attempt");
    } else {
      // Transient failure: release the claim so a later batch retries it.
      await CampaignRecipient.updateOne({ _id: recipient._id, organizationId: data.organizationId }, { $unset: { claimedAt: 1 }, $inc: { sendAttempts: 1 } });
      logger.warn({ err: (err as Error).message, recipientId: recipient.id }, "Campaign send failed; will retry");
      throw err;
    }
  }
  await completeCampaignIfDone(data.organizationId, campaign.id);
  return { sent: true };
}

/** Validates a job payload before trusting its ids. */
export async function assertCampaignJob(data: Record<string, unknown>) {
  const ok = typeof data.organizationId === "string" && typeof data.campaignId === "string" && typeof data.generation === "number";
  if (!ok) throw new Error("Invalid campaign job payload");
  const exists = await Campaign.exists({ _id: data.campaignId, organizationId: data.organizationId }).setOptions(CROSS_TENANT);
  if (!exists) throw new Error("Campaign not found for organization");
}
