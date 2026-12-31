import { execFileSync } from "child_process";
import { existsSync, mkdtempSync, readFileSync } from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../src/config/env";
import { CreditWallet } from "../src/modules/billing/credit.model";
import { Message } from "../src/modules/conversations/model";
import * as whatsappClient from "../src/modules/conversations/whatsapp.client";
import { Event } from "../src/modules/events/model";
import { EventGuest } from "../src/modules/guests/model";
import { cuesToAss, wordsToCues } from "../src/modules/invitations/subtitles";
import { convertToWhatsAppVideo, greetingText } from "../src/modules/invitations/video.service";
import { dueStage, planRsvpFollowUps } from "../src/modules/rsvps/follow-up.service";
import { FunctionRsvp, GuestRequirement, RsvpCallTask } from "../src/modules/rsvps/model";
import { parseTypedAnswer } from "../src/modules/rsvps/questions";
import { EventSession } from "../src/modules/sessions/model";
import { ingestWebhook, processWebhookEvent } from "../src/modules/webhooks/service";
import { runDueJobs } from "../src/scheduler/job-runner";
import { app, createApprovedTemplate, createEvent, createGuest, jobsOfType, setupTenant, Tenant, useTestDatabase } from "./helpers";

useTestDatabase();

const DAY = 86400_000;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const BUTTONS = [
  { type: "QUICK_REPLY", text: "Yes I will join", payload: "ACTION_RSVP_YES" },
  { type: "QUICK_REPLY", text: "No", payload: "ACTION_RSVP_NO" },
  { type: "QUICK_REPLY", text: "Maybe", payload: "ACTION_RSVP_MAYBE" },
];

let t: Tenant;
let seq = 0;

beforeEach(async () => {
  t = await setupTenant();
  await CreditWallet.create({ organizationId: t.org.id, includedCredits: 1000 });
});
afterEach(() => vi.restoreAllMocks());

/** Functions at noon IST, `days` calendar days from today. */
async function wedding(days: Record<string, number>) {
  const noon = (d: number) => new Date(Math.floor(Date.now() / DAY) * DAY + d * DAY + 6.5 * 3600_000);
  const all = Object.values(days);
  return createEvent(t, {
    startDate: noon(Math.min(...all)).toISOString(),
    endDate: noon(Math.max(...all) + 1).toISOString(),
    rsvpDeadline: noon(Math.min(...all) - 20).toISOString(),
    sessions: Object.entries(days).map(([name, d]) => ({ name, startTime: noon(d).toISOString(), endTime: new Date(noon(d).getTime() + 3 * 3600_000).toISOString() })),
  });
}

async function inbound(guest: { mobile: string }, content: Record<string, unknown>, replyTo?: string) {
  const ids = await ingestWebhook({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { phone_number_id: "PNID" },
              messages: [
                { id: `wamid.J${++seq}`, from: guest.mobile.slice(1), timestamp: String(Math.floor(Date.now() / 1000)), ...content, ...(replyTo ? { context: { id: replyTo } } : {}) },
              ],
            },
          },
        ],
      },
    ],
  });
  const result = await processWebhookEvent(ids[0]);
  await runDueJobs();
  return result;
}
const tapButton = (guest: { id: string; mobile: string }, action: string, replyTo?: string) =>
  inbound(guest, { type: "button", button: { payload: `${action}:${guest.id}`, text: "tap" } }, replyTo);
const choose = (guest: { mobile: string }, id: string) => inbound(guest, { type: "interactive", interactive: { type: "list_reply", list_reply: { id, title: "x" } } });
const say = (guest: { mobile: string }, body: string) => inbound(guest, { type: "text", text: { body } });

async function invite(eventId: string, extra: Record<string, unknown> = {}) {
  const template = await createApprovedTemplate(t.org.id, { buttons: BUTTONS });
  const res = await t.api.post("/api/v1/campaigns", { eventId, name: "Wave", templateId: template.id, ...extra });
  expect(res.status).toBe(201);
  await runDueJobs();
  return template;
}

const lastSent = (spy: { mock: { calls: Array<[Parameters<typeof whatsappClient.sendSessionMessage>[0]]> } }) => spy.mock.calls[spy.mock.calls.length - 1][0];
const optionIds = (input: ReturnType<typeof lastSent>) => (input.interactive?.kind === "list" ? input.interactive.rows : (input.interactive?.buttons ?? [])).map((o) => o.id.split(":")[3]);

describe("questions after Yes", () => {
  it("asks people, functions and stay, stores each answer and shows it to the organizer", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31, Reception: 32 });
    const [haldi, sangeet, reception] = event.sessions;
    const guest = await createGuest(t, event.id, { allowedCompanions: 4 });
    await invite(event.id);
    const spy = vi.spyOn(whatsappClient, "sendSessionMessage");

    await tapButton(guest, "ACTION_RSVP_YES");
    expect(optionIds(lastSent(spy))).toEqual(["1", "2", "3", "4", "5"]);

    await choose(guest, `RQ:pax:${guest.id}:3`);
    expect(optionIds(lastSent(spy))).toEqual(["all", haldi.id, sangeet.id, reception.id]);
    await choose(guest, `RQ:fn:${guest.id}:${haldi.id}`);
    expect(optionIds(lastSent(spy))).toEqual(["all", "done", sangeet.id, reception.id]);
    await choose(guest, `RQ:fn:${guest.id}:${reception.id}`);
    await choose(guest, `RQ:fn:${guest.id}:done`);
    expect(optionIds(lastSent(spy))).toEqual(["accommodation", "transport", "both", "none"]);
    await choose(guest, `RQ:stay:${guest.id}:both`);
    expect(lastSent(spy).text).toMatch(/People: 3\nFunctions: Haldi, Reception\nNeeded: Accommodation and Transportation/);

    const rows = await FunctionRsvp.find({ organizationId: t.org.id, eventGuestId: guest.id });
    const by = new Map(rows.map((r) => [String(r.sessionId), r]));
    expect(by.get(haldi.id)).toMatchObject({ status: "attending", adultsCount: 3 });
    expect(by.get(reception.id)).toMatchObject({ status: "attending", adultsCount: 3 });
    expect(by.get(sangeet.id)?.status).toBe("declined");
    expect(await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guest.id })).toMatchObject({ accommodationStatus: "requested", transportStatus: "requested" });

    const list = await t.api.get(`/api/v1/rsvps?eventId=${event.id}`).expect(200);
    expect(list.body.data[0]).toMatchObject({ status: "attending", attendingCount: 3, questionStep: "done", requirements: { needsAccommodation: true, needsTransport: true } });
    const summary = await t.api.get(`/api/v1/rsvps/summary?eventId=${event.id}`).expect(200);
    expect(summary.body.data).toMatchObject({ expectedFootfall: 3, stayCounts: { both: 1, none: 0, notAnswered: 0 } });
  });

  it("understands typed answers and refuses more people than invited", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31, Reception: 32 });
    const guest = await createGuest(t, event.id, { allowedCompanions: 3 });
    await invite(event.id);
    await tapButton(guest, "ACTION_RSVP_YES");
    expect(await say(guest, "9")).toMatchObject({ outcome: "question_pax_over_limit" });
    await say(guest, "2 people");
    await say(guest, "1, 3");
    await say(guest, "no");
    const inv = await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id });
    expect(inv).toMatchObject({ rsvpStatus: "attending", confirmedCompanions: 1, rsvpQuestion: { step: "done" } });
    expect(await FunctionRsvp.countDocuments({ organizationId: t.org.id, eventGuestId: guest.id, status: "attending" })).toBe(2);
    expect(await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guest.id })).toMatchObject({ needsAccommodation: false, needsTransport: false });
  });

  it("ignores an answer that belongs to another guest", async () => {
    const event = await wedding({ Haldi: 30 });
    const guest = await createGuest(t, event.id, { allowedCompanions: 3 });
    const other = await createGuest(t, event.id, { allowedCompanions: 3 });
    await invite(event.id);
    await tapButton(guest, "ACTION_RSVP_YES");
    expect(await choose(other, `RQ:pax:${guest.id}:4`)).toMatchObject({ outcome: "question_invitation_mismatch" });
    expect((await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id }))?.confirmedCompanions).toBe(0);
  });

  it("treats No on one function's card as No to that function only", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31 });
    const guest = await createGuest(t, event.id);
    await invite(event.id, { perFunctionCards: true });
    const card = await Message.findOne({ organizationId: t.org.id, sessionId: event.sessions[0].id });
    await tapButton(guest, "ACTION_RSVP_NO", card!.waMessageId!);
    expect((await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id }))?.rsvpStatus).toBe("incomplete");
    await tapButton(guest, "ACTION_RSVP_NO");
    expect((await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id }))?.rsvpStatus).toBe("declined");
  });
});

describe("RSVP reminders", () => {
  it("finds the stage by calendar day and never sends one late", () => {
    const fn = { startTime: new Date("2027-02-20T02:30:00Z"), timeZone: "Asia/Kolkata" }; // 08:00 IST
    const at = (iso: string) => dueStage(fn, new Date(iso))?.daysBefore;
    expect(at("2027-02-10T04:29:00Z")).toBeUndefined();
    expect(at("2027-02-10T04:30:00Z")).toBe(10); // 10:00 IST
    expect(at("2027-02-11T05:00:00Z")).toBeUndefined();
    expect(at("2027-02-15T06:00:00Z")).toBe(5);
    expect(at("2027-02-18T06:00:00Z")).toBe(2);
    expect(at("2027-02-19T06:00:00Z")).toBe(1);
    expect(at("2027-02-20T02:31:00Z")).toBeUndefined();
  });

  it("reminds only silent and Maybe guests, on their own function's dates, then lists them to call", async () => {
    const event = await wedding({ Haldi: 30, Reception: 35 });
    const [haldi, reception] = event.sessions;
    const silent = await createGuest(t, event.id);
    const maybe = await createGuest(t, event.id);
    const no = await createGuest(t, event.id);
    const yes = await createGuest(t, event.id);
    const later = await createGuest(t, event.id, { invitedSessionIds: [reception.id] });
    const template = await invite(event.id);
    await tapButton(maybe, "ACTION_RSVP_MAYBE");
    await tapButton(no, "ACTION_RSVP_NO");
    await tapButton(yes, "ACTION_RSVP_YES");

    const noButtons = await createApprovedTemplate(t.org.id);
    await t.api.patch(`/api/v1/rsvps/follow-up/${event.id}`, { templateId: noButtons.id }).expect(422);
    await t.api.patch(`/api/v1/rsvps/follow-up/${event.id}`, { templateId: template.id }).expect(200);

    const start = (await EventSession.findOne({ _id: haldi.id, organizationId: t.org.id }))!.startTime.getTime();
    const run = async (daysBefore: number) => {
      const now = new Date(start - daysBefore * DAY);
      await planRsvpFollowUps(now);
      await planRsvpFollowUps(now);
      for (const job of await jobsOfType("rsvp.followup-send")) if (job.status === "pending") await runDueJobs(now);
    };
    const reminded = async () =>
      (await EventGuest.find({ organizationId: t.org.id, "rsvpFollowUps.0": { $exists: true } })).reduce<Record<string, number[]>>(
        (all, g) => ({ ...all, [g.id as string]: g.rsvpFollowUps.map((f) => f.daysBefore!) }),
        {}
      );

    await run(10);
    expect(await reminded()).toEqual({ [silent.id]: [10], [maybe.id]: [10] });
    await run(5);
    // Ten days before the Reception, which is the only function `later` is invited to.
    expect(await reminded()).toEqual({ [silent.id]: [10, 5], [maybe.id]: [10, 5], [later.id]: [10] });
    await tapButton(maybe, "ACTION_RSVP_NO");
    await run(2);
    expect((await reminded())[silent.id]).toEqual([10, 5, 2]);
    expect((await reminded())[maybe.id]).toEqual([10, 5]);

    await run(1);
    const calls = await t.api.get(`/api/v1/rsvps/calls?eventId=${event.id}`).expect(200);
    expect(calls.body.data).toHaveLength(1);
    expect(calls.body.data[0]).toMatchObject({ guestId: silent.id, functionName: "Haldi", status: "pending" });

    const id = calls.body.data[0].id;
    expect((await t.api.post(`/api/v1/rsvps/calls/${id}/outcome`, { outcome: "no_answer" }).expect(200)).body.data).toMatchObject({ status: "pending", callCount: 1 });
    await t.api.post(`/api/v1/rsvps/calls/${id}/outcome`, { outcome: "attending", count: 2, sessionIds: [reception.id], stay: "transport" }).expect(200);
    expect(await EventGuest.findOne({ _id: silent.id, organizationId: t.org.id })).toMatchObject({ rsvpStatus: "attending", confirmedCompanions: 1 });
    expect(await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: silent.id })).toMatchObject({ needsAccommodation: false, needsTransport: true });
    expect((await RsvpCallTask.findOne({ _id: id, organizationId: t.org.id }))?.status).toBe("done");
  });

  it("sends nothing until the organizer picks a template, and nothing when switched off", async () => {
    const event = await wedding({ Haldi: 30 });
    await createGuest(t, event.id);
    const template = await invite(event.id);
    const start = (await EventSession.findOne({ eventId: event.id, organizationId: t.org.id }))!.startTime.getTime();
    expect(await planRsvpFollowUps(new Date(start - 10 * DAY))).toEqual({ reminders: 0, calls: 0, details: 0 });
    await t.api.patch(`/api/v1/rsvps/follow-up/${event.id}`, { templateId: template.id, enabled: false }).expect(200);
    expect(await planRsvpFollowUps(new Date(start - DAY))).toEqual({ reminders: 0, calls: 0, details: 0 });
    expect((await Event.findOne({ _id: event.id, organizationId: t.org.id }))?.rsvpFollowUp?.enabled).toBe(false);
  });
});

describe("people and stay templates", () => {
  const PAX_BUTTONS = ["1-2 PAX (All events)", "3-4 Pax (All events)", "Select function /Pax"].map((text) => ({ type: "QUICK_REPLY", text }));
  const paxTemplate = () => createApprovedTemplate(t.org.id, { bodyText: "Hi {{1}}, {{2}}?", variables: ["guest_name", "event_name"], buttons: PAX_BUTTONS });
  const stayTemplate = () => createApprovedTemplate(t.org.id, { bodyText: "Hi {{1}}, {{2}}?", variables: ["guest_name", "event_name"], buttons: [{ type: "FLOW", text: "View Flow" }] });
  const tapText = (guest: { mobile: string }, text: string, payload = text) => inbound(guest, { type: "button", button: { payload, text } });
  const submit = (guest: { mobile: string }, json: Record<string, unknown>) =>
    inbound(guest, { type: "interactive", interactive: { type: "nfm_reply", nfm_reply: { name: "flow", body: "Sent", response_json: JSON.stringify(json) } } });
  const load = (id: string) => EventGuest.findOne({ _id: id, organizationId: t.org.id });

  it("takes 1-2 Pax as Yes to every invited function, then asks the exact number", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31 });
    const guest = await createGuest(t, event.id, { allowedCompanions: 4 });
    const template = await paxTemplate();
    const templates = vi.spyOn(whatsappClient, "sendTemplateMessage");
    await t.api.post("/api/v1/campaigns", { eventId: event.id, name: "W", templateId: template.id }).expect(201);
    await runDueJobs();
    const payloads = templates.mock.lastCall![0].components!.filter((c) => c.sub_type === "quick_reply").map((c) => c.parameters[0].payload);
    expect(payloads).toEqual([`RQ:range:${guest.id}:1to2`, `RQ:range:${guest.id}:3to4`, `ACTION_RSVP_YES:${guest.id}`]);

    const spy = vi.spyOn(whatsappClient, "sendSessionMessage");
    expect(await tapText(guest, "3-4 Pax (All events)", payloads[1] as string)).toMatchObject({ outcome: "range_saved" });
    expect(optionIds(lastSent(spy))).toEqual(["3", "4"]);
    expect(await FunctionRsvp.countDocuments({ organizationId: t.org.id, eventGuestId: guest.id, status: "attending", adultsCount: 4 })).toBe(2);
    await choose(guest, `RQ:pax:${guest.id}:3`);
    expect(optionIds(lastSent(spy))).toEqual(["accommodation", "transport", "both", "none"]);
    expect(await load(guest.id)).toMatchObject({ rsvpStatus: "attending", confirmedCompanions: 2 });
  });

  it("never saves more people than invited, and works when the template was sent without payloads", async () => {
    const event = await wedding({ Haldi: 30 });
    const guest = await createGuest(t, event.id, { allowedCompanions: 1 });
    const alone = await createGuest(t, event.id, { allowedCompanions: 0 });
    await invite(event.id);
    const spy = vi.spyOn(whatsappClient, "sendSessionMessage");
    await tapText(guest, "3-4 Pax (All events)");
    expect((await load(guest.id))?.confirmedCompanions).toBe(1);
    expect(optionIds(lastSent(spy))).toEqual(["1", "2"]);
    await tapText(alone, "1-2 PAX (All events)", `RQ:range:${alone.id}:1to2`);
    expect(await load(alone.id)).toMatchObject({ confirmedCompanions: 0, rsvpQuestion: { step: "stay" } });
    expect(await tapText(guest, "1-2 PAX (All events)", `RQ:range:${alone.id}:1to2`)).toMatchObject({ outcome: "range_invitation_unavailable" });
  });

  it("takes the third button as Yes and understands people and functions typed together", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31, Reception: 32 });
    const guest = await createGuest(t, event.id, { allowedCompanions: 3 });
    await invite(event.id);
    expect(await tapText(guest, "Select function /Pax")).toMatchObject({ outcome: "rsvp_attending" });
    expect(await load(guest.id)).toMatchObject({ rsvpStatus: "attending", rsvpQuestion: { step: "pax" } });
    expect(await say(guest, "2 pax, sangeet and reception only")).toMatchObject({ outcome: "question_pax_saved" });
    const rows = await FunctionRsvp.find({ organizationId: t.org.id, eventGuestId: guest.id }).sort({ sessionId: 1 });
    expect(rows.map((r) => [r.status, r.adultsCount])).toEqual([["declined", 0], ["attending", 2], ["attending", 2]]);
    expect(await load(guest.id)).toMatchObject({ rsvpQuestion: { step: "stay" } });
  });

  it("asks once more by template after a day of silence, and saves the stay form", async () => {
    const event = await wedding({ Haldi: 30 });
    const guest = await createGuest(t, event.id, { allowedCompanions: 2 });
    const other = await createGuest(t, event.id);
    await invite(event.id);
    const [pax, stay] = [await paxTemplate(), await stayTemplate()];
    await t.api.patch(`/api/v1/rsvps/follow-up/${event.id}`, { stayTemplateId: pax.id }).expect(422);
    const set = await t.api.patch(`/api/v1/rsvps/follow-up/${event.id}`, { detailsTemplateId: pax.id, stayTemplateId: stay.id }).expect(200);
    expect(set.body.data).toMatchObject({ detailsTemplateId: pax.id, stayTemplateId: stay.id, detailsProblem: null, stayProblem: null });
    await tapButton(guest, "ACTION_RSVP_YES");

    const noon = new Date(Math.floor(Date.now() / DAY) * DAY + 6.5 * 3600_000);
    const silent = (minutes: number) => EventGuest.updateOne({ _id: guest.id, organizationId: t.org.id }, { $set: { "rsvpQuestion.askedAt": new Date(noon.getTime() - DAY - minutes * 60_000) } });
    const templates = vi.spyOn(whatsappClient, "sendTemplateMessage");
    vi.useFakeTimers({ now: noon, toFake: ["Date"] });
    try {
      expect(await planRsvpFollowUps(noon)).toMatchObject({ details: 0 });
      await silent(2);
      expect(await planRsvpFollowUps(noon)).toMatchObject({ details: 1 });
      await runDueJobs();
      expect(templates.mock.calls.map((c) => c[0].templateName)).toEqual([pax.name]);
      expect(await planRsvpFollowUps(new Date(noon.getTime() + 2 * DAY))).toMatchObject({ details: 0 });

      await say(guest, "2 people");
      await silent(1);
      await planRsvpFollowUps(noon);
      await runDueJobs();
      expect(templates.mock.calls.map((c) => c[0].templateName)).toEqual([pax.name, stay.name]);
      const action = templates.mock.lastCall![0].components!.find((c) => c.sub_type === "flow")!.parameters[0].action as Record<string, string>;
      expect(Object.keys(action)).toEqual(["flow_token"]);

      expect(await submit(other, { flow_token: action.flow_token, stay_and_transport: "both" })).toMatchObject({ outcome: "flow_invitation_unavailable" });
      expect(await submit(guest, { flow_token: "unused", stay_and_transport: "both" })).toMatchObject({ outcome: "flow_token_invalid" });
      const spy = vi.spyOn(whatsappClient, "sendSessionMessage");
      expect(await submit(guest, { flow_token: action.flow_token, stay_and_transport: "transport" })).toMatchObject({ outcome: "stay_form_saved" });
      expect(await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guest.id })).toMatchObject({ needsAccommodation: false, needsTransport: true });
      expect(await load(guest.id)).toMatchObject({ rsvpStatus: "attending", confirmedCompanions: 1, rsvpQuestion: { step: "done" } });
      expect(lastSent(spy).text).toContain("Needed: Transportation");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends the stay form from a campaign with the guest's token and does not count its answer as Yes", async () => {
    const event = await wedding({ Haldi: 30 });
    const guest = await createGuest(t, event.id);
    const stay = await stayTemplate();
    const templates = vi.spyOn(whatsappClient, "sendTemplateMessage");
    await t.api.post("/api/v1/campaigns", { eventId: event.id, name: "Stay", templateId: stay.id }).expect(201);
    await runDueJobs();
    const action = templates.mock.lastCall![0].components!.find((c) => c.sub_type === "flow")!.parameters[0].action as Record<string, string>;
    expect(action).not.toHaveProperty("flow_action_data");
    await submit(guest, { flow_token: action.flow_token, stay_and_transport: "both" });
    expect((await load(guest.id))?.rsvpStatus).toBe("no_response");
    expect(await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guest.id })).toMatchObject({ needsAccommodation: true, needsTransport: true });
  });
});

describe("choosing functions while sending", () => {
  it("saves the chosen functions on the guests and sends only those cards", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31, Reception: 32 });
    const [haldi, , reception] = event.sessions;
    const guest = await createGuest(t, event.id);
    await invite(event.id, { perFunctionCards: true, inviteSessionIds: [haldi.id, reception.id], targetSegment: { eventGuestIds: [guest.id] } });
    const cards = await Message.find({ organizationId: t.org.id, sessionId: { $exists: true } }).sort({ createdAt: 1 });
    expect(cards.map((m) => String(m.sessionId))).toEqual([haldi.id, reception.id]);

    const template = await createApprovedTemplate(t.org.id);
    await t.api.post("/api/v1/campaigns", { eventId: event.id, name: "x", templateId: template.id, inviteSessionIds: [haldi.id] }).expect(422);
  });

  it("uses a library card for its functions and keeps it from being deleted", async () => {
    const event = await wedding({ Haldi: 30, Sangeet: 31 });
    const added = await t.api.upload("/api/v1/media-library").field("eventId", event.id).field("title", "Haldi card").attach("file", PNG, { filename: "h.png", contentType: "image/png" });
    expect(added.status).toBe(201);
    const id = added.body.data.id;
    await request(app).put(`/api/v1/media-library/${id}/functions`).set("Authorization", `Bearer ${t.token}`).send({ sessionIds: [event.sessions[0].id] }).expect(200);
    const list = await t.api.get(`/api/v1/media-library?eventId=${event.id}`).expect(200);
    expect(list.body.data[0]).toMatchObject({ title: "Haldi card", kind: "card", sessionIds: [event.sessions[0].id] });
    await t.api.delete(`/api/v1/media-library/${id}`).expect(409);

    const other = await setupTenant();
    await other.api.delete(`/api/v1/media-library/${id}`).expect(404);
  });
});

describe("video text", () => {
  it("names the guest and only their functions", () => {
    expect(greetingText({ guestName: "Rahul", eventTitle: "Kapoor Wedding", functionNames: ["Haldi", "Sangeet", "Reception"], language: "en" })).toBe(
      "Namaste Rahul. You are warmly invited to Kapoor Wedding. We look forward to welcoming you at Haldi, Sangeet and Reception."
    );
    expect(greetingText({ guestName: "Rahul", eventTitle: "Kapoor Wedding", functionNames: ["Haldi"], script: "{guest} ji, {functions} mein aaiye!" })).toBe("Rahul ji, Haldi mein aaiye!");
  });

  it("splits speech into short lines and strips styling commands", () => {
    const words = "Namaste Rahul. You are invited".split(" ").map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 }));
    const cues = wordsToCues(words);
    expect(cues.map((c) => c.text)).toEqual(["Namaste Rahul.", "You are invited"]);
    expect(cuesToAss([{ start: 0, end: 61.5, text: "{\\b1}Hi" }], { width: 720, height: 1280 })).toContain("0:00:00.00,0:01:01.50,Main,,0,0,0,,b1Hi");
  });

  it("reads typed answers only when they are clearly answers", () => {
    const fns = [{ id: "a", name: "Haldi" }, { id: "b", name: "Sangeet" }];
    expect(parseTypedAnswer("pax", "4 people", fns)).toEqual({ kind: "pax", pax: 4 });
    expect(parseTypedAnswer("pax", "we reach at 5", fns)).toBeNull();
    expect(parseTypedAnswer("functions", "1 and 2", fns)).toEqual({ kind: "fn", ids: ["a", "b"], finished: true });
    expect(parseTypedAnswer("functions", "3", fns)).toBeNull();
    expect(parseTypedAnswer("stay", "where is the hotel", fns)).toBeNull();
  });
});

const ffmpeg = process.env.FFMPEG_PATH;
describe.skipIf(!ffmpeg || !existsSync(ffmpeg))("video with real ffmpeg", () => {
  it("converts a browser recording, adds subtitles, and sends each function's personalized video", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "journey-"));
    const webm = path.join(dir, "rec.webm");
    execFileSync(ffmpeg!, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=640x480:rate=15:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-c:v", "libvpx", "-c:a", "libopus", webm]);
    const mp3 = path.join(dir, "g.mp3");
    execFileSync(ffmpeg!, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=1.5", mp3]);
    expect((await convertToWhatsAppVideo(readFileSync(webm))).video.subarray(4, 8).toString()).toBe("ftyp");

    const event = await wedding({ Haldi: 30, Sangeet: 31 });
    const [haldi, sangeet] = event.sessions;
    const guest = await createGuest(t, event.id, { name: "Rahul" });
    const added = await t.api.upload("/api/v1/media-library").field("eventId", event.id).attach("file", readFileSync(webm), { filename: "rec.webm", contentType: "video/webm" });
    expect(added.body.data).toMatchObject({ kind: "video", mimeType: "video/mp4", hasSubtitles: false });

    const spoken: string[] = [];
    (env as { ELEVENLABS_API_KEY?: string }).ELEVENLABS_API_KEY = "test";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("speech-to-text")) {
        return Response.json({ words: [{ text: "Aap", type: "word", start: 0.1, end: 0.5 }, { text: " ", type: "spacing", start: 0.5, end: 0.6 }, { text: "aaiye", type: "word", start: 0.6, end: 1.2 }] });
      }
      const text = JSON.parse(String(init!.body)).text as string;
      spoken.push(text);
      const chars = [...text];
      const at = (i: number) => (i * 1.5) / chars.length;
      return Response.json({ audio_base64: readFileSync(mp3).toString("base64"), alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => at(i)), character_end_times_seconds: chars.map((_, i) => at(i + 1)) } });
    });
    try {
      const sub = await t.api.post(`/api/v1/media-library/${added.body.data.id}/subtitles/generate`, { language: "hi" });
      expect(sub.body.data).toMatchObject({ hasSubtitles: true, cues: [{ text: "Aap aaiye" }] });
      expect(sub.body.data.mediaId).not.toBe(added.body.data.mediaId);

      const template = await createApprovedTemplate(t.org.id, { headerType: "VIDEO", buttons: BUTTONS });
      const upload = vi.spyOn(whatsappClient, "uploadMedia");
      await request(app).put(`/api/v1/media-library/${added.body.data.id}/functions`).set("Authorization", `Bearer ${t.token}`).send({ sessionIds: [haldi.id] }).expect(200);
      const send = (sessionId: string) =>
        t.api.post("/api/v1/campaigns", {
          eventId: event.id,
          name: "Videos",
          templateId: template.id,
          perFunctionCards: true,
          personalizedVideo: { language: "en" },
          inviteSessionIds: [sessionId],
          targetSegment: { eventGuestIds: [guest.id] },
        });
      // Only the functions being invited to need a video.
      expect((await send(sangeet.id)).body.error.message).toContain("Choose a video for: Sangeet");
      expect((await send(haldi.id)).status).toBe(201);
      await runDueJobs();
      expect(spoken).toEqual([expect.stringContaining("Namaste Rahul.")]);
      expect(spoken[0]).toContain("Haldi");
      expect(spoken[0]).not.toContain("Sangeet");
      expect(upload.mock.calls.map((c) => [c[0].filename, c[0].buffer.length > 10_000])).toEqual([["invitation.mp4", true]]);
      expect(upload.mock.lastCall![0]).toMatchObject({ mimeType: "video/mp4" });
      if (process.env.KEEP_VIDEO) (await import("fs")).writeFileSync(process.env.KEEP_VIDEO, upload.mock.lastCall![0].buffer);
    } finally {
      delete (env as { ELEVENLABS_API_KEY?: string }).ELEVENLABS_API_KEY;
    }
  }, 60_000);
});
