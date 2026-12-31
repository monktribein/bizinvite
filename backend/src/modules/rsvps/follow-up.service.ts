import { Errors } from "../../common/errors/app-error";
import { RESPONDED_RSVP_STATUSES } from "../../common/constants/enums";
import type { ActorContext } from "../../common/utils/context";
import { systemActor } from "../../common/utils/context";
import { CROSS_TENANT, isDuplicateKeyError } from "../../common/utils/model";
import { functionPlace } from "../../common/utils/maps";
import { atLocalTime, isWithinQuietHours, nextLocalTime } from "../../common/utils/time";
import { enqueueJob } from "../../scheduler/jobs";
import { recordAudit } from "../audit";
import { phoneNumberIdFor, sendTemplateToGuest } from "../conversations/messaging.service";
import { Message } from "../conversations/model";
import { uploadMedia, WhatsAppSendError } from "../conversations/whatsapp.client";
import { Event, EventDoc } from "../events/model";
import { findEventOrThrow } from "../events/service";
import { applyPermanentSendFailure } from "../guests/consent.service";
import { signFlowToken } from "../guests/guest-token";
import { EventGuest, Guest } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { renderFunctionCard } from "../invitations/function-card";
import { Organization } from "../organizations/model";
import { EventSession, EventSessionDoc } from "../sessions/model";
import { buildVariableContext } from "../templates/context";
import { Template, TemplateDoc } from "../templates/model";
import { inferQuickReplyAction, paxRangeFromLabel } from "../templates/variables";
import { templateSendProblem } from "../templates/service";
import { FunctionRsvp, RsvpCallTask, RsvpCallTaskDoc } from "./model";
import { guestPortalLink, saveStayChoice, StayChoice, upcomingFunctions } from "./questions";
import { setRsvp } from "./service";

/**
 * Chases guests who have not answered, or answered "Maybe": a WhatsApp reminder 10, 5 and 2 days
 * before their next function, then a phone call by the organizer's team 1 day before. "Yes" and
 * "No" both stop it. Each guest follows the dates of the functions they are invited to, so it
 * keeps going until their last function.
 */

export const FOLLOW_UP_DAYS = [10, 5, 2] as const;
export const CALL_DAYS_BEFORE = 1;
const SEND_AT = "10:00";
const QUIET_START = "21:00";
const QUIET_END = "09:00";
const DAY_MS = 24 * 3600 * 1000;
const CHASE_STATUSES = ["no_response", "maybe", "incomplete"];

interface FunctionAnchor {
  id: string;
  name: string;
  startTime: Date;
  timeZone: string;
}

/** When each stage of a function falls: 10:00 local time, N calendar days before it. */
export function stageTime(startTime: Date, timeZone: string, daysBefore: number): Date {
  return atLocalTime(new Date(startTime.getTime() - daysBefore * DAY_MS), timeZone, SEND_AT);
}

/** The stage due now for a function, if any. A reminder missed by more than a day is not sent late. */
export function dueStage(fn: { startTime: Date; timeZone: string }, now: Date): { daysBefore: number; at: Date } | null {
  if (now >= fn.startTime) return null;
  for (const daysBefore of [...FOLLOW_UP_DAYS, CALL_DAYS_BEFORE]) {
    const at = stageTime(fn.startTime, fn.timeZone, daysBefore);
    const until = daysBefore === CALL_DAYS_BEFORE ? fn.startTime : new Date(at.getTime() + DAY_MS);
    if (now >= at && now < until) return { daysBefore, at };
  }
  return null;
}

/** Functions still to come; an event without functions counts as one. */
async function anchorsFor(event: EventDoc, now: Date): Promise<FunctionAnchor[]> {
  const timeZone = event.timezone || "Asia/Kolkata";
  const sessions = await EventSession.find({ organizationId: event.organizationId, eventId: event._id, status: "scheduled" }).sort({ startTime: 1, _id: 1 });
  const all = sessions.length
    ? sessions.map((s) => ({ id: s.id as string, name: s.name, startTime: s.startTime, timeZone: s.timezone || timeZone }))
    : [{ id: "event", name: event.name, startTime: event.startDate, timeZone }];
  return all.filter((a) => a.startTime > now);
}

export async function planRsvpFollowUps(now = new Date()) {
  const events = await Event.find({
    status: { $in: ["upcoming", "active"] },
    endDate: { $gt: now },
    "rsvpFollowUp.enabled": { $ne: false },
  }).setOptions(CROSS_TENANT);
  let reminders = 0;
  let calls = 0;
  let details = 0;

  for (const event of events) {
    const organizationId = String(event.organizationId);
    if (isWithinQuietHours(now, event.timezone || "Asia/Kolkata", QUIET_START, QUIET_END)) continue;
    const anchors = await anchorsFor(event, now);
    if (anchors.length) details += await planDetailTemplates(event, now);
    const due = new Map(anchors.map((a) => [a.id, dueStage(a, now)]));
    if (![...due.values()].some(Boolean)) continue;

    const guests = await EventGuest.find({ organizationId, eventId: event._id, rsvpStatus: { $in: CHASE_STATUSES }, invitedAt: { $exists: true } }).select(
      "_id guestId name mobile invitedSessionIds invitedAt rsvpFollowUps"
    );
    const settled = await FunctionRsvp.find({ organizationId, eventId: event._id, status: { $in: ["attending", "declined", "cancelled"] } }).select("eventGuestId sessionId");
    const answered = new Set(settled.map((r) => `${String(r.eventGuestId)}:${String(r.sessionId)}`));

    for (const guest of guests) {
      const invited = new Set((guest.invitedSessionIds ?? []).map(String));
      const next = anchors.find((a) => (invited.size === 0 || a.id === "event" || invited.has(a.id)) && !answered.has(`${guest.id as string}:${a.id}`));
      const stage = next && due.get(next.id);
      // A guest invited after a stage's time has just heard from the host already.
      if (!next || !stage || guest.invitedAt! >= stage.at) continue;

      if (stage.daysBefore === CALL_DAYS_BEFORE) {
        const contact = await Guest.findOne({ _id: guest.guestId, organizationId }).select("optedOut communicationSuppressed");
        if (!contact || contact.optedOut || contact.communicationSuppressed) continue;
        try {
          const res = await RsvpCallTask.updateOne(
            { organizationId, eventGuestId: guest._id, functionKey: next.id },
            {
              $setOnInsert: {
                eventId: event._id,
                guestName: guest.name,
                mobile: guest.mobile,
                functionName: next.name,
                functionAt: next.startTime,
              },
            },
            { upsert: true }
          );
          calls += res.upsertedCount;
        } catch (err) {
          if (!isDuplicateKeyError(err)) throw err;
        }
        continue;
      }
      if (!event.rsvpFollowUp?.templateId) continue;
      if ((guest.rsvpFollowUps ?? []).some((f) => f.functionKey === next.id && f.daysBefore === stage.daysBefore)) continue;
      const job = await enqueueJob({
        type: "rsvp.followup-send",
        organizationId,
        runAt: now,
        dedupeKey: `rsvp-followup:${guest.id as string}:${next.id}:${stage.daysBefore}`,
        maxAttempts: 4,
        payload: { eventGuestId: guest.id as string, functionKey: next.id, daysBefore: stage.daysBefore },
      });
      if (job) reminders += 1;
    }
  }
  return { reminders, calls, details };
}

/**
 * Guests who said Yes but left a question open for a day. WhatsApp's 24-hour window has closed by
 * then, so only an approved template can reach them. Each open question is asked again once.
 */
async function planDetailTemplates(event: EventDoc, now: Date): Promise<number> {
  const steps = [...(event.rsvpFollowUp?.detailsTemplateId ? ["pax", "functions"] : []), ...(event.rsvpFollowUp?.stayTemplateId ? ["stay"] : [])];
  if (!steps.length) return 0;
  const organizationId = String(event.organizationId);
  const guests = await EventGuest.find({
    organizationId,
    eventId: event._id,
    rsvpStatus: "attending",
    "rsvpQuestion.step": { $in: steps },
    "rsvpQuestion.askedAt": { $lte: new Date(now.getTime() - DAY_MS) },
    "rsvpQuestion.nudgedAt": { $exists: false },
  }).select("_id rsvpQuestion");
  let queued = 0;
  for (const guest of guests) {
    const job = await enqueueJob({
      type: "rsvp.details-send",
      organizationId,
      runAt: now,
      dedupeKey: `rsvp-details:${guest.id as string}:${guest.rsvpQuestion!.askedAt!.getTime()}`,
      maxAttempts: 4,
      payload: { eventGuestId: guest.id as string },
    });
    if (job) queued += 1;
  }
  return queued;
}

/** Why a template cannot ask for people / functions ("details") or accommodation / transport ("stay"), or null. */
export function detailTemplateProblem(kind: "details" | "stay", template: TemplateDoc): string | null {
  const problem = templateSendProblem(template);
  if (problem) return problem;
  if (["IMAGE", "VIDEO", "DOCUMENT"].includes(template.headerType ?? "") && !template.headerMediaUrl) return "Choose a template without an image, video or document header";
  const buttons = template.buttons ?? [];
  if (kind === "stay") return buttons.some((b) => b.type === "FLOW") ? null : "This template needs a form (Flow) button";
  const usable = buttons.some(
    (b) => b.type === "QUICK_REPLY" && ((b.payload ?? inferQuickReplyAction(b.text ?? "")) === "ACTION_RSVP_YES" || paxRangeFromLabel(b.text ?? ""))
  );
  return usable ? null : 'This template needs buttons like "1-2 Pax (All events)" or "Select function / Pax"';
}

/** rsvp.details-send: repeats the open question with the organizer's template. */
export async function sendRsvpDetailsTemplate(
  data: { organizationId: string; eventGuestId: string; jobId: string; attempt: number; lastAttempt: boolean },
  now = new Date()
): Promise<{ sent?: boolean; skipped?: string; failed?: string; deferUntil?: Date }> {
  const { organizationId } = data;
  const invitation = await EventGuest.findOne({ _id: data.eventGuestId, organizationId });
  const step = invitation?.rsvpQuestion?.step;
  if (!invitation || !step || step === "done" || invitation.rsvpStatus !== "attending" || invitation.rsvpQuestion?.nudgedAt) return { skipped: "nothing_to_ask" };
  // Answered since this was planned: the next question has its own 24 hours.
  if (now.getTime() - (invitation.rsvpQuestion?.askedAt?.getTime() ?? 0) < DAY_MS) return { skipped: "guest_is_answering" };
  const record = (error?: string) =>
    EventGuest.updateOne(
      { _id: invitation._id, organizationId, "rsvpQuestion.step": step },
      // askedAt restarts the time in which a typed reply counts as an answer.
      { $set: { "rsvpQuestion.nudgedAt": new Date(), "rsvpQuestion.askedAt": new Date(), ...(error ? { "rsvpQuestion.nudgeError": error.slice(0, 300) } : {}) } }
    );
  if (data.attempt > 1 && (await Message.exists({ organizationId, scheduledJobId: data.jobId, status: { $ne: "failed" } }))) {
    await record();
    return { sent: true };
  }
  const [event, contact, org] = await Promise.all([
    Event.findOne({ _id: invitation.eventId, organizationId }),
    Guest.findOne({ _id: invitation.guestId, organizationId }),
    Organization.findById(organizationId).select("name"),
  ]);
  if (!event || ["cancelled", "completed"].includes(event.status) || event.rsvpFollowUp?.enabled === false) return { skipped: "event_unavailable" };
  const block = communicationBlockReason(contact);
  if (block) return { skipped: block };
  const sessions = await upcomingFunctions(invitation, now);
  if (!sessions.length && event.startDate <= now) return { skipped: "function_unavailable" };
  const timeZone = event.timezone || "Asia/Kolkata";
  if (isWithinQuietHours(now, timeZone, QUIET_START, QUIET_END)) return { deferUntil: nextLocalTime(now, timeZone, QUIET_END) };

  const kind = step === "stay" ? "stay" : "details";
  const templateId = kind === "stay" ? event.rsvpFollowUp?.stayTemplateId : event.rsvpFollowUp?.detailsTemplateId;
  if (!templateId) return { skipped: "no_template" };
  const template = await Template.findOne({ _id: templateId, organizationId });
  const problem = template ? detailTemplateProblem(kind, template) : "Template not found";
  if (!template || problem) {
    await record(problem ?? undefined);
    return { failed: problem ?? "Template not found" };
  }
  try {
    await sendTemplateToGuest({
      organizationId,
      mobile: contact!.mobile,
      guestName: contact!.name,
      guestId: contact!._id,
      eventGuestId: invitation._id,
      eventId: event._id,
      template,
      flowToken: kind === "stay" ? signFlowToken({ o: organizationId, e: event.id as string, g: invitation.id as string }) : undefined,
      context: buildVariableContext({
        event,
        invitation,
        organizationName: org?.name,
        sessionNames: sessions.map((s) => s.name),
        guestPortalUrl: await guestPortalLink(invitation),
      }),
      purpose: "reminder",
      scheduledJobId: data.jobId,
    });
  } catch (err) {
    const permanent = err instanceof WhatsAppSendError && err.permanent;
    if (!permanent && !data.lastAttempt) throw err;
    await record((err as Error).message);
    if (permanent) await applyPermanentSendFailure(systemActor(organizationId, "rsvp-follow-up"), contact!, (err as WhatsAppSendError).code);
    return { failed: (err as Error).message };
  }
  await record();
  return { sent: true };
}

/** Why a template cannot be used for RSVP reminders, or null. */
export function followUpTemplateProblem(template: TemplateDoc): string | null {
  const problem = templateSendProblem(template);
  if (problem) return problem;
  const actions = new Set((template.buttons ?? []).filter((b) => b.type === "QUICK_REPLY").map((b) => b.payload ?? inferQuickReplyAction(b.text ?? "")));
  const missing = [
    ["ACTION_RSVP_YES", "Yes"],
    ["ACTION_RSVP_NO", "No"],
    ["ACTION_RSVP_MAYBE", "Maybe"],
  ].filter(([a]) => !actions.has(a as never));
  if (missing.length) return `This template needs Yes, No and Maybe quick-reply buttons (missing: ${missing.map(([, label]) => label).join(", ")})`;
  if (["VIDEO", "DOCUMENT"].includes(template.headerType ?? "") && !template.headerMediaUrl) return "Choose a reminder template without a video or document header";
  return null;
}

export async function sendRsvpFollowUp(
  data: { organizationId: string; eventGuestId: string; functionKey: string; daysBefore: number; jobId: string; attempt: number; lastAttempt: boolean },
  now = new Date()
): Promise<{ sent?: boolean; skipped?: string; failed?: string; deferUntil?: Date }> {
  const { organizationId } = data;
  if (data.attempt > 1 && (await Message.exists({ organizationId, scheduledJobId: data.jobId, status: { $ne: "failed" } }))) return { sent: true };
  const invitation = await EventGuest.findOne({ _id: data.eventGuestId, organizationId });
  if (!invitation) return { skipped: "invitation_missing" };
  if (!CHASE_STATUSES.includes(invitation.rsvpStatus)) return { skipped: "rsvp_received" };
  const [event, contact, org] = await Promise.all([
    Event.findOne({ _id: invitation.eventId, organizationId }),
    Guest.findOne({ _id: invitation.guestId, organizationId }),
    Organization.findById(organizationId).select("name"),
  ]);
  if (!event || ["cancelled", "completed"].includes(event.status) || event.rsvpFollowUp?.enabled === false) return { skipped: "event_unavailable" };
  const block = communicationBlockReason(contact);
  if (block) return { skipped: block };

  const sessions = await upcomingFunctions(invitation, now);
  const session = sessions.find((s) => s.id === data.functionKey);
  if (data.functionKey === "event" ? event.startDate <= now : !session) return { skipped: "function_unavailable" };
  const timeZone = session?.timezone || event.timezone || "Asia/Kolkata";
  if (isWithinQuietHours(now, timeZone, QUIET_START, QUIET_END)) return { deferUntil: nextLocalTime(now, timeZone, QUIET_END) };

  const record = (status: "sent" | "failed", error?: string) =>
    EventGuest.updateOne(
      { _id: invitation._id, organizationId },
      {
        $push: {
          rsvpFollowUps: {
            daysBefore: data.daysBefore,
            functionKey: data.functionKey,
            functionName: session?.name ?? event.name,
            sentAt: new Date(),
            status,
            error: error?.slice(0, 300),
          },
        },
        $set: { reminderStatus: status, ...(status === "sent" ? { lastReminderAt: new Date() } : {}) },
      }
    );

  const template = event.rsvpFollowUp?.templateId ? await Template.findOne({ _id: event.rsvpFollowUp.templateId, organizationId }) : null;
  const problem = template ? followUpTemplateProblem(template) : "Choose an RSVP reminder template";
  if (!template || problem) {
    await record("failed", problem ?? undefined);
    return { failed: problem ?? "Template not found" };
  }

  try {
    let headerMedia: { type: "image"; id: string } | undefined;
    if (template.headerType === "IMAGE" && session) {
      const card = await renderFunctionCard({ event, session, guestName: invitation.name });
      headerMedia = {
        type: "image",
        id: await uploadMedia({ phoneNumberId: await phoneNumberIdFor(organizationId), buffer: card.buffer, mimeType: card.mimeType, filename: card.filename }),
      };
    }
    await sendTemplateToGuest({
      organizationId,
      mobile: contact!.mobile,
      guestName: contact!.name,
      guestId: contact!._id,
      eventGuestId: invitation._id,
      eventId: event._id,
      template,
      headerMedia,
      context: {
        ...buildVariableContext({
          event,
          invitation,
          organizationName: org?.name,
          sessionNames: sessions.map((s) => s.name),
          guestPortalUrl: await guestPortalLink(invitation),
        }),
        ...(session ? functionVariables(session, event, timeZone) : {}),
      },
      purpose: "reminder",
      scheduledJobId: data.jobId,
    });
  } catch (err) {
    const permanent = err instanceof WhatsAppSendError && err.permanent;
    if (!permanent && !data.lastAttempt) throw err;
    await record("failed", (err as Error).message);
    if (permanent) await applyPermanentSendFailure(systemActor(organizationId, "rsvp-follow-up"), contact!, (err as WhatsAppSendError).code);
    return { failed: (err as Error).message };
  }
  await record("sent");
  return { sent: true };
}

function functionVariables(session: EventSessionDoc, event: EventDoc, timeZone: string) {
  const place = functionPlace(session, event.venue);
  const format = (style: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...style, timeZone }).format(session.startTime);
  return {
    event_date: format({ dateStyle: "medium" }),
    event_time: format({ timeStyle: "short" }),
    venue: place.name ?? "",
    venue_address: place.address ?? "",
  };
}

// ---------------------------------------------------------------------------
// Organizer side
// ---------------------------------------------------------------------------

export async function getFollowUpSettings(organizationId: string, eventId: string, now = new Date()) {
  const event = await findEventOrThrow(organizationId, eventId);
  const [anchors, waiting] = await Promise.all([
    anchorsFor(event, now),
    EventGuest.countDocuments({ organizationId, eventId, rsvpStatus: { $in: CHASE_STATUSES }, invitedAt: { $exists: true } }),
  ]);
  const templateId = event.rsvpFollowUp?.templateId;
  const template = templateId ? await Template.findOne({ _id: templateId, organizationId }) : null;
  const detail = async (kind: "details" | "stay") => {
    const id = kind === "stay" ? event.rsvpFollowUp?.stayTemplateId : event.rsvpFollowUp?.detailsTemplateId;
    if (!id) return null;
    const chosen = await Template.findOne({ _id: id, organizationId });
    return chosen ? detailTemplateProblem(kind, chosen) : "The chosen template no longer exists";
  };
  return {
    detailsTemplateId: event.rsvpFollowUp?.detailsTemplateId ? String(event.rsvpFollowUp.detailsTemplateId) : null,
    detailsProblem: await detail("details"),
    stayTemplateId: event.rsvpFollowUp?.stayTemplateId ? String(event.rsvpFollowUp.stayTemplateId) : null,
    stayProblem: await detail("stay"),
    enabled: event.rsvpFollowUp?.enabled !== false,
    templateId: templateId ? String(templateId) : null,
    problem: templateId ? (template ? followUpTemplateProblem(template) : "The chosen template no longer exists") : null,
    waitingGuests: waiting,
    schedule: anchors.map((a) => ({
      functionName: a.name,
      startTime: a.startTime.toISOString(),
      reminders: FOLLOW_UP_DAYS.map((daysBefore) => ({ daysBefore, at: stageTime(a.startTime, a.timeZone, daysBefore).toISOString() })),
      callAt: stageTime(a.startTime, a.timeZone, CALL_DAYS_BEFORE).toISOString(),
    })),
  };
}

export async function updateFollowUpSettings(actor: ActorContext, eventId: string, input: { enabled?: boolean; templateId?: string | null; detailsTemplateId?: string | null; stayTemplateId?: string | null }) {
  const event = await findEventOrThrow(actor.organizationId, eventId);
  if (input.templateId) {
    const template = await Template.findOne({ _id: input.templateId, organizationId: actor.organizationId });
    const problem = template ? followUpTemplateProblem(template) : "Template not found";
    if (problem) throw Errors.validation(problem, { templateId: [problem] });
  }
  for (const [kind, field] of [["details", "detailsTemplateId"], ["stay", "stayTemplateId"]] as const) {
    const id = input[field];
    if (id === undefined) continue;
    if (id) {
      const template = await Template.findOne({ _id: id, organizationId: actor.organizationId });
      const problem = template ? detailTemplateProblem(kind, template) : "Template not found";
      if (problem) throw Errors.validation(problem, { [field]: [problem] });
    }
    event.set(`rsvpFollowUp.${field}`, id ?? undefined);
  }
  if (input.enabled !== undefined) event.set("rsvpFollowUp.enabled", input.enabled);
  if (input.templateId !== undefined) event.set("rsvpFollowUp.templateId", input.templateId ?? undefined);
  await event.save();
  await recordAudit(actor, { action: "rsvp.follow_up_updated", resourceType: "event", resourceId: eventId, details: `Updated RSVP reminders for "${event.name}"`, metadata: input });
  return getFollowUpSettings(actor.organizationId, eventId);
}

function callDto(task: RsvpCallTaskDoc, invitation: { rsvpStatus: string; allowedCompanions: number } | undefined, functions: EventSessionDoc[]) {
  const replied = task.status === "pending" && (!invitation || RESPONDED_RSVP_STATUSES.includes(invitation.rsvpStatus as never));
  return {
    id: task.id as string,
    guestId: String(task.eventGuestId),
    guestName: task.guestName,
    mobile: task.mobile,
    functionName: task.functionName,
    functionAt: task.functionAt.toISOString(),
    /** "replied": the guest answered before anyone called. */
    status: replied ? "replied" : task.status,
    rsvpStatus: invitation?.rsvpStatus ?? "cancelled",
    maxPeople: 1 + (invitation?.allowedCompanions ?? 0),
    functions: functions.map((s) => ({ id: s.id as string, name: s.name })),
    outcome: task.outcome ?? undefined,
    callCount: task.callCount,
    lastCalledAt: task.lastCalledAt?.toISOString(),
    calledBy: task.calledBy ?? undefined,
    notes: task.notes ?? undefined,
  };
}

export async function listCallTasks(organizationId: string, eventId: string) {
  await findEventOrThrow(organizationId, eventId);
  const tasks = await RsvpCallTask.find({ organizationId, eventId }).sort({ status: -1, functionAt: 1, guestName: 1 }).limit(500);
  const [invitations, sessions] = await Promise.all([
    EventGuest.find({ organizationId, _id: { $in: tasks.map((t) => t.eventGuestId) } }).select("rsvpStatus allowedCompanions invitedSessionIds"),
    EventSession.find({ organizationId, eventId, status: "scheduled" }).sort({ startTime: 1 }),
  ]);
  const byId = new Map(invitations.map((i) => [i.id as string, i]));
  const now = new Date();
  return tasks.map((t) => {
    const invitation = byId.get(String(t.eventGuestId));
    const invited = new Set((invitation?.invitedSessionIds ?? []).map(String));
    return callDto(t, invitation, sessions.filter((s) => s.startTime > now && (invited.size === 0 || invited.has(s.id as string))));
  });
}

export interface CallOutcomeInput {
  outcome: "attending" | "declined" | "maybe" | "no_answer";
  count?: number;
  sessionIds?: string[];
  stay?: StayChoice;
  notes?: string;
}

/** Saves what the guest said on the phone, as if they had answered on WhatsApp. */
export async function recordCallOutcome(actor: ActorContext, taskId: string, input: CallOutcomeInput) {
  const task = await RsvpCallTask.findOne({ _id: taskId, organizationId: actor.organizationId });
  if (!task) throw Errors.notFound("Call");
  const invitation = await EventGuest.findOne({ _id: task.eventGuestId, organizationId: actor.organizationId });
  if (!invitation) throw Errors.notFound("Guest");

  if (input.outcome !== "no_answer") {
    const sessions = await upcomingFunctions(invitation);
    const chosen = new Set(input.sessionIds ?? sessions.map((s) => s.id as string));
    if (input.outcome === "attending" && sessions.length && !sessions.some((s) => chosen.has(s.id as string))) {
      throw Errors.validation("Choose at least one function the guest will join", { sessionIds: ["Choose a function"] });
    }
    const count = input.count ?? 1;
    await setRsvp(actor, invitation.id as string, {
      status: input.outcome,
      count: input.outcome === "attending" ? count : undefined,
      source: "phone_call",
      reason: input.notes || "RSVP call",
      functions: sessions.map((s) => {
        const status = input.outcome === "attending" ? (chosen.has(s.id as string) ? "attending" : "declined") : (input.outcome as "declined" | "maybe");
        return { sessionId: s.id as string, status, adultsCount: status === "declined" ? 0 : count, childrenCount: 0 };
      }),
    });
    if (input.outcome === "attending" && input.stay) await saveStayChoice(invitation, input.stay);
    task.status = "done";
  }
  task.set({ outcome: input.outcome, notes: input.notes, callCount: task.callCount + 1, lastCalledAt: new Date(), calledBy: actor.userName });
  await task.save();
  return (await listCallTasks(actor.organizationId, String(task.eventId))).find((t) => t.id === taskId);
}
