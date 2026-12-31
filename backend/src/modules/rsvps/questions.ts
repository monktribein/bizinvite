import { env } from "../../config/env";
import { systemActor } from "../../common/utils/context";
import { sendSessionToGuest } from "../conversations/messaging.service";
import type { InteractiveOptions } from "../conversations/whatsapp.client";
import { WhatsAppSendError } from "../conversations/whatsapp.client";
import { Event, EventDoc } from "../events/model";
import { issueGuestAccessToken } from "../guests/guest-token";
import { EventGuest, EventGuestDoc, Guest, GuestDoc } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { EventSession, EventSessionDoc } from "../sessions/model";
import { saveFunctionRsvpSelection } from "./function-rsvp.service";
import { paxRangeFromLabel } from "../templates/variables";
import { FunctionRsvp, GuestRequirement } from "./model";
import { setRsvp } from "./service";

/**
 * After a guest says "Yes" on WhatsApp they are asked, one message at a time: how many people,
 * which functions, and whether they need a room or transport. Every answer is stored as soon as
 * it arrives. The "Yes" tap opens WhatsApp's 24-hour window, so no template is needed.
 */

export type StayChoice = "accommodation" | "transport" | "both" | "none";
export const STAY_CHOICES: StayChoice[] = ["accommodation", "transport", "both", "none"];

type Step = "pax" | "functions" | "stay" | "done";
const SOURCE = "whatsapp_quick_reply" as const;
const PAYLOAD = /^RQ:(pax|fn|stay):([a-f\d]{24}):([a-z\d]{1,24})$/i;
const RANGE_PAYLOAD = /^RQ:range:([a-f\d]{24}):(\d{1,2})to(\d{1,2})$/i;
const TEXT_ANSWER_WINDOW_MS = 24 * 3600 * 1000;

/** Functions this guest is invited to that have not started, earliest first. */
export async function upcomingFunctions(invitation: EventGuestDoc, now = new Date()): Promise<EventSessionDoc[]> {
  return EventSession.find({
    organizationId: invitation.organizationId,
    eventId: invitation.eventId,
    status: "scheduled",
    startTime: { $gt: now },
    ...(invitation.invitedSessionIds?.length ? { _id: { $in: invitation.invitedSessionIds } } : {}),
  }).sort({ startTime: 1, _id: 1 });
}

export async function guestPortalLink(invitation: EventGuestDoc): Promise<string> {
  const { token } = await issueGuestAccessToken(invitation);
  return `${(env.FRONTEND_URL ?? env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "")}/guest/${token}`;
}

async function attendingFunctionIds(invitation: EventGuestDoc): Promise<Set<string>> {
  const rows = await FunctionRsvp.find({ organizationId: invitation.organizationId, eventGuestId: invitation._id, status: "attending" }).select("sessionId");
  return new Set(rows.map((r) => String(r.sessionId)));
}

async function saveFunctions(event: EventDoc, invitation: EventGuestDoc, sessions: EventSessionDoc[], attending: Set<string>, pax: number, declineOthers: boolean) {
  const functions = sessions
    .filter((s) => declineOthers || attending.has(s.id as string))
    .map((s) => {
      const yes = attending.has(s.id as string);
      return { sessionId: s.id as string, status: yes ? ("attending" as const) : ("declined" as const), adultsCount: yes ? pax : 0, childrenCount: 0 };
    });
  await saveFunctionRsvpSelection({
    organizationId: String(invitation.organizationId),
    event,
    invitation,
    assignedSessions: sessions,
    functions,
    source: SOURCE,
    changedBy: invitation.name,
  });
}

/** Stores the headcount; with a single function it also answers which function. */
async function savePax(event: EventDoc, invitation: EventGuestDoc, sessions: EventSessionDoc[], pax: number) {
  const attending = await attendingFunctionIds(invitation);
  if (sessions.length === 1) attending.add(sessions[0].id as string);
  if (sessions.some((s) => attending.has(s.id as string))) return saveFunctions(event, invitation, sessions, attending, pax, false);
  await setRsvp(systemActor(String(invitation.organizationId), "whatsapp-webhook"), invitation.id as string, { status: "attending", count: pax, source: SOURCE });
}

/** Accommodation / transport needs. A room or car the organizer already assigned keeps its status. */
export async function saveStayChoice(invitation: Pick<EventGuestDoc, "_id" | "organizationId" | "eventId">, choice: StayChoice) {
  const filter = { organizationId: invitation.organizationId, eventGuestId: invitation._id };
  const existing = await GuestRequirement.findOne(filter);
  const room = choice === "accommodation" || choice === "both";
  const car = choice === "transport" || choice === "both";
  const status = (needed: boolean, current?: string | null) => (!needed ? "none" : current && current !== "none" ? current : "requested");
  await GuestRequirement.updateOne(
    filter,
    {
      $set: {
        eventId: invitation.eventId,
        needsAccommodation: room,
        accommodationStatus: status(room, existing?.accommodationStatus),
        needsTransport: car,
        transportStatus: status(car, existing?.transportStatus),
      },
      $setOnInsert: filter,
    },
    { upsert: true }
  );
}

async function setStep(invitation: EventGuestDoc, step: Step, range?: { paxMin: number; paxMax: number }) {
  await EventGuest.updateOne(
    { _id: invitation._id, organizationId: invitation.organizationId },
    { $set: { rsvpQuestion: { step, askedAt: new Date(), ...range, ...(step === "done" ? { completedAt: new Date() } : {}) } } }
  );
}

async function stepAfterPax(invitation: EventGuestDoc, sessions: EventSessionDoc[]): Promise<Step> {
  const attending = await attendingFunctionIds(invitation);
  return sessions.some((s) => !attending.has(s.id as string)) ? "functions" : "stay";
}

/** Begins the questions (from the start) after a "Yes" and sends the first one. */
export async function startRsvpQuestions(organizationId: string, eventGuestId: string, jobId?: string) {
  const invitation = await EventGuest.findOne({ _id: eventGuestId, organizationId });
  const event = invitation && (await Event.findOne({ _id: invitation.eventId, organizationId }));
  if (!invitation || !event) return { skipped: "invitation_missing" };
  if (invitation.allowedCompanions > 0) {
    await setStep(invitation, "pax");
  } else {
    // Only the guest is invited, so there is nothing to ask about the headcount.
    const sessions = await upcomingFunctions(invitation);
    await savePax(event, invitation, sessions, 1);
    await setStep(invitation, await stepAfterPax(invitation, sessions));
  }
  return sendRsvpQuestion({ organizationId, eventGuestId, jobId });
}

function functionLine(s: EventSessionDoc, event: EventDoc, dateStyle: "medium" | "short" = "medium") {
  const when = new Intl.DateTimeFormat("en-IN", { dateStyle, timeStyle: "short", timeZone: s.timezone || event.timezone || "Asia/Kolkata" }).format(s.startTime);
  const venue = s.venueName || event.venue?.name;
  return `${when}${venue ? `, ${venue}` : ""}`;
}

/** Sends the question the guest is on, or the closing summary once everything is answered. */
export async function sendRsvpQuestion(data: { organizationId: string; eventGuestId: string; jobId?: string }) {
  const { organizationId } = data;
  const invitation = await EventGuest.findOne({ _id: data.eventGuestId, organizationId });
  const step = invitation?.rsvpQuestion?.step;
  if (!invitation || !step) return { skipped: "no_question" };
  if (invitation.rsvpStatus !== "attending") return { skipped: "rsvp_changed" };
  const [event, contact] = await Promise.all([
    Event.findOne({ _id: invitation.eventId, organizationId }),
    Guest.findOne({ _id: invitation.guestId, organizationId }),
  ]);
  if (!event || event.status === "cancelled") return { skipped: "event_unavailable" };
  const block = communicationBlockReason(contact);
  if (block) return { skipped: block };

  const id = (kind: "pax" | "fn" | "stay", value: string) => `RQ:${kind}:${invitation.id as string}:${value}`;
  let text: string;
  let interactive: InteractiveOptions | undefined;

  if (step === "pax") {
    const max = 1 + invitation.allowedCompanions;
    text = `How many people are coming for ${event.name}, including you?${max > 10 ? `\n\nMore than 10? Type the number (up to ${max}).` : ""}`;
    const title = (n: number) => (n === 1 ? "Only me" : `${n} people`);
    const first = invitation.rsvpQuestion?.paxMin ?? 1;
    const last = Math.min(max, invitation.rsvpQuestion?.paxMax ?? max);
    const numbers = Array.from({ length: Math.min(last - first + 1, 10) }, (_, i) => first + i);
    interactive =
      numbers.length <= 3
        ? { kind: "buttons", buttons: numbers.map((n) => ({ id: id("pax", String(n)), title: title(n) })) }
        : { kind: "list", button: "Choose number", rows: numbers.map((n) => ({ id: id("pax", String(n)), title: title(n) })) };
  } else if (step === "functions") {
    const sessions = await upcomingFunctions(invitation);
    const chosen = await attendingFunctionIds(invitation);
    const added = sessions.filter((s) => chosen.has(s.id as string));
    const left = sessions.filter((s) => !chosen.has(s.id as string));
    const lines = sessions.map((s, i) => `${i + 1}. ${s.name} - ${functionLine(s, event)}`).join("\n");
    text = added.length
      ? `Added: ${added.map((s) => s.name).join(", ")}.\n\nWill you join any other function? Choose it, or tap "That's all".`
      : `Which functions will you join?\n\n${lines}\n\nChoose from the list, or type the numbers together, for example: 1, 2`;
    interactive = {
      kind: "list",
      button: "Choose functions",
      rows: [
        { id: id("fn", "all"), title: "All functions" },
        ...(added.length ? [{ id: id("fn", "done"), title: "That's all" }] : []),
        ...left.slice(0, 8).map((s) => ({ id: id("fn", s.id as string), title: s.name, description: functionLine(s, event) })),
      ],
    };
  } else if (step === "stay") {
    text = "Do you need accommodation or transportation?";
    interactive = {
      kind: "list",
      button: "Choose option",
      rows: [
        { id: id("stay", "accommodation"), title: "Accommodation", description: "I need a room" },
        { id: id("stay", "transport"), title: "Transportation", description: "I need pickup and drop" },
        { id: id("stay", "both"), title: "Both", description: "Room, and pickup and drop" },
        { id: id("stay", "none"), title: "Not needed", description: "I will arrange my own" },
      ],
    };
  } else {
    const chosen = await attendingFunctionIds(invitation);
    const names = (await upcomingFunctions(invitation)).filter((s) => chosen.has(s.id as string)).map((s) => s.name);
    const need = await GuestRequirement.findOne({ organizationId, eventGuestId: invitation._id });
    const needs = [need?.needsAccommodation && "Accommodation", need?.needsTransport && "Transportation"].filter(Boolean).join(" and ");
    text =
      `Thank you, ${invitation.name}. We have noted:\n\n` +
      `People: ${1 + invitation.confirmedCompanions}\n` +
      (names.length ? `Functions: ${names.join(", ")}\n` : "") +
      `Needed: ${needs || "Nothing"}\n\n` +
      `To change anything: ${await guestPortalLink(invitation)}`;
  }

  try {
    await sendSessionToGuest({
      organizationId,
      mobile: contact!.mobile,
      guestName: contact!.name,
      guestId: contact!._id,
      eventGuestId: invitation._id,
      eventId: event._id,
      purpose: "reply",
      text,
      interactive,
      scheduledJobId: data.jobId,
    });
  } catch (err) {
    // Outside the 24-hour window or an invalid number: retrying cannot help.
    if (err instanceof WhatsAppSendError && err.permanent) return { failed: err.message };
    throw err;
  }
  return { asked: step };
}

type Answer = { kind: "pax"; pax: number; ids?: string[] } | { kind: "fn"; ids: string[]; finished: boolean } | { kind: "stay"; choice: StayChoice };

/** Understands a typed answer to the question the guest is on; anything else is left to the assistant. */
export function parseTypedAnswer(step: string, text: string, sessions: Array<{ id: string; name: string }>): Answer | null {
  const t = text.trim().toLowerCase().replace(/[.!]+$/, "");
  if (step === "pax") {
    const m = /^(\d{1,2})\s*(people|persons?|guests?|members?|pax|log)?$/.exec(t);
    if (m) return Number(m[1]) > 0 ? { kind: "pax", pax: Number(m[1]) } : null;
  }
  if (step === "pax" || step === "functions") {
    // Everything in one message, for example "2 pax, sangeet and reception only".
    const people = /\b(\d{1,2})\s*(people|persons?|guests?|members?|pax|ppl|log)\b/.exec(t);
    const negative = /\b(not|no|except|without|but|nahi|can'?t|cannot|won'?t)\b/.test(t);
    const named = sessions.filter((s) => ` ${t.replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${s.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `));
    const ids = named.length ? named : /\ball\b/.test(t) ? sessions : [];
    if (people && Number(people[1]) > 0 && !negative && ids.length) return { kind: "pax", pax: Number(people[1]), ids: ids.map((s) => s.id) };
  }
  if (step === "functions") {
    if (/^(all|all functions|sabhi|sab)$/.test(t)) return { kind: "fn", ids: sessions.map((s) => s.id), finished: true };
    const named = sessions.find((s) => s.name.trim().toLowerCase() === t);
    if (named) return { kind: "fn", ids: [named.id], finished: false };
    if (!/^\d{1,2}(\s*(,|&|\+|and|\s)\s*\d{1,2})*$/.test(t)) return null;
    const picked = [...new Set(t.match(/\d+/g)!.map(Number))].map((n) => sessions[n - 1]);
    return picked.every(Boolean) ? { kind: "fn", ids: picked.map((s) => s.id), finished: true } : null;
  }
  if (step === "stay") {
    if (/^both$|^dono$/.test(t)) return { kind: "stay", choice: "both" };
    if (/^(no|none|not needed|not required|nahi)$/.test(t)) return { kind: "stay", choice: "none" };
    if (/^(accommodation|accomodation|room|hotel|stay)$/.test(t)) return { kind: "stay", choice: "accommodation" };
    if (/^(transport|transportation|pickup|pick up|cab|car)$/.test(t)) return { kind: "stay", choice: "transport" };
  }
  return null;
}

/**
 * Applies a guest's answer (a tapped option, or typed text while a question is open).
 * Returns null when the message is not an answer. The caller then queues the next question.
 */
export async function applyQuestionReply(input: {
  organizationId: string;
  contact: GuestDoc;
  payload?: string;
  text: string;
  /** The invitation of the message being replied to, when known. */
  eventGuestId?: string;
  now?: Date;
}): Promise<{ outcome: string; eventGuestId?: string } | null> {
  const { organizationId, contact } = input;
  const now = input.now ?? new Date();
  const tapped = PAYLOAD.exec(input.payload ?? "");
  if (input.payload && !tapped) return null;

  // The invitation must belong to the guest who actually sent the reply.
  const own = { organizationId, guestId: contact._id };
  const invitation = tapped
    ? await EventGuest.findOne({ ...own, _id: tapped[2] })
    : await EventGuest.findOne({
        ...own,
        ...(input.eventGuestId ? { _id: input.eventGuestId } : {}),
        "rsvpQuestion.step": { $in: ["pax", "functions", "stay"] },
        "rsvpQuestion.askedAt": { $gt: new Date(now.getTime() - TEXT_ANSWER_WINDOW_MS) },
      }).sort({ "rsvpQuestion.askedAt": -1 });
  if (!invitation) return tapped ? { outcome: "question_invitation_mismatch" } : null;
  if (invitation.rsvpStatus !== "attending") return tapped ? { outcome: "question_not_attending" } : null;
  const event = await Event.findOne({ _id: invitation.eventId, organizationId });
  if (!event || event.status === "cancelled") return tapped ? { outcome: "question_event_unavailable" } : null;

  const sessions = await upcomingFunctions(invitation, now);
  const step = invitation.rsvpQuestion?.step ?? "done";
  let answer: Answer | null;
  if (tapped) {
    const [, kind, , value] = tapped;
    if (kind === "pax") answer = { kind, pax: Number(value) };
    else if (kind === "stay") answer = STAY_CHOICES.includes(value as StayChoice) ? { kind, choice: value as StayChoice } : null;
    else if (value === "all") answer = { kind: "fn", ids: sessions.map((s) => s.id as string), finished: true };
    else if (value === "done") answer = { kind: "fn", ids: [], finished: true };
    else answer = sessions.some((s) => s.id === value) ? { kind: "fn", ids: [value], finished: false } : null;
    if (!answer) return { outcome: "question_invalid_option" };
  } else {
    answer = parseTypedAnswer(step, input.text, sessions.map((s) => ({ id: s.id as string, name: s.name })));
    if (!answer) return null;
  }

  const eventGuestId = invitation.id as string;
  const pax = 1 + invitation.confirmedCompanions;
  let next = step as Step;
  if (answer.kind === "pax") {
    if (!Number.isInteger(answer.pax) || answer.pax < 1 || answer.pax > 1 + invitation.allowedCompanions) {
      return { outcome: "question_pax_over_limit", eventGuestId };
    }
    if (answer.ids) {
      await saveFunctions(event, invitation, sessions, new Set(answer.ids), answer.pax, true);
      await setStep(invitation, "stay");
      return { outcome: "question_pax_saved", eventGuestId };
    }
    await savePax(event, invitation, sessions, answer.pax);
    if (step === "pax") next = await stepAfterPax(invitation, sessions);
  } else if (answer.kind === "fn") {
    const chosen = await attendingFunctionIds(invitation);
    // Typed numbers are the complete answer; taps add one function at a time.
    const typedAll = !tapped && answer.finished;
    const attending = typedAll ? new Set(answer.ids) : new Set([...chosen, ...answer.ids]);
    if (!sessions.some((s) => attending.has(s.id as string))) return { outcome: "question_no_function", eventGuestId };
    await saveFunctions(event, invitation, sessions, attending, pax, answer.finished);
    const everyFunction = sessions.every((s) => attending.has(s.id as string));
    if (step === "functions" && (answer.finished || everyFunction)) next = "stay";
  } else {
    await saveStayChoice(invitation, answer.choice);
    if (step === "stay") next = "done";
  }
  await setStep(invitation, next);
  return { outcome: `question_${answer.kind}_saved`, eventGuestId };
}

/** The people range of a tapped "1-2 Pax (All events)" template button, or null. */
export function tappedPaxRange(button: { payload?: string; text?: string } | undefined) {
  if (!button) return null;
  const m = RANGE_PAYLOAD.exec(button.payload ?? "");
  if (m) return { eventGuestId: m[1] as string | undefined, min: Number(m[2]), max: Number(m[3]) };
  // A template sent without our payload returns the button's own text.
  const range = paxRangeFromLabel(button.payload ?? button.text ?? "");
  return range ? { eventGuestId: undefined, ...range } : null;
}

/**
 * "1-2 Pax (All events)": Yes to every function. The range is not a headcount, so the larger
 * number the guest is allowed is held until they tell us the exact one.
 */
export async function applyPaxRange(input: { organizationId: string; contact: GuestDoc; eventGuestId?: string; min: number; max: number; now?: Date }) {
  const { organizationId, contact } = input;
  const own = { organizationId, guestId: contact._id };
  const invitation = input.eventGuestId
    ? await EventGuest.findOne({ ...own, _id: input.eventGuestId })
    : await EventGuest.findOne(own).sort({ lastInvitedAt: -1, invitedAt: -1, createdAt: -1 });
  if (!invitation || invitation.rsvpStatus === "cancelled") return { outcome: "range_invitation_unavailable" };
  const event = await Event.findOne({ _id: invitation.eventId, organizationId });
  if (!event || ["cancelled", "completed"].includes(event.status)) return { outcome: "range_event_unavailable" };

  const newlyAttending = invitation.rsvpStatus !== "attending";
  const limit = 1 + invitation.allowedCompanions;
  const paxMax = Math.min(input.max, limit);
  // More people than the invitation allows: ask again within the limit.
  const paxMin = input.min > limit ? 1 : input.min;
  const sessions = await upcomingFunctions(invitation, input.now);
  if (sessions.length) await saveFunctions(event, invitation, sessions, new Set(sessions.map((s) => s.id as string)), paxMax, true);
  else await setRsvp(systemActor(organizationId, "whatsapp-webhook"), invitation.id as string, { status: "attending", count: paxMax, source: SOURCE });
  await setStep(invitation, paxMin === paxMax ? "stay" : "pax", paxMin === paxMax ? undefined : { paxMin, paxMax });
  return { outcome: "range_saved", eventGuestId: invitation.id as string, newlyAttending };
}

/** The accommodation / transportation form (WhatsApp Flow). Its answer does not count as a "Yes". */
export async function applyStayForm(invitation: EventGuestDoc, choice: StayChoice): Promise<{ outcome: string; ask: boolean }> {
  if (invitation.rsvpStatus === "declined") return { outcome: "stay_form_not_attending", ask: false };
  await saveStayChoice(invitation, choice);
  if (invitation.rsvpStatus !== "attending") return { outcome: "stay_form_saved", ask: false };
  const step = invitation.rsvpQuestion?.step;
  // People or functions still open: ask that again; otherwise send the summary.
  if (step !== "pax" && step !== "functions") await setStep(invitation, "done");
  return { outcome: "stay_form_saved", ask: true };
}
