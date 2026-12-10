import { describe, expect, it, vi } from "vitest";
import { Message } from "../src/modules/conversations/model";
import * as whatsappClient from "../src/modules/conversations/whatsapp.client";
import { issueGuestAccessToken, signFlowToken } from "../src/modules/guests/guest-token";
import { EventGuest, Guest } from "../src/modules/guests/model";
import { Organization } from "../src/modules/organizations/model";
import { FunctionRsvp, Rsvp } from "../src/modules/rsvps/model";
import { EventSession } from "../src/modules/sessions/model";
import { ingestWebhook, processWebhookEvent } from "../src/modules/webhooks/service";
import { runDueJobs } from "../src/scheduler/job-runner";
import { createApprovedTemplate, createEvent, createGuest, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

async function deliverWebhook(payload: unknown) {
  const ids = await ingestWebhook(payload);
  for (const id of ids) await processWebhookEvent(id);
  await runDueJobs();
  return ids;
}

function flowReplyPayload(input: {
  phoneNumberId: string;
  fromDigits: string;
  msgId: string;
  responseJson: Record<string, unknown>;
}) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba_1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { phone_number_id: input.phoneNumberId },
              messages: [
                {
                  id: input.msgId,
                  from: input.fromDigits,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: "interactive",
                  interactive: {
                    type: "nfm_reply",
                    nfm_reply: {
                      name: "flow",
                      response_json: JSON.stringify(input.responseJson),
                    },
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe("Phase 13: in-WhatsApp function selection & RSVP confirmation", () => {
  it("sends only assigned functions in Flow action data, saves subset + history, is idempotent on replay, and updates dashboard", async () => {
    const t = await setupTenant();
    await Organization.updateOne({ _id: t.org.id }, { $set: { "whatsApp.phoneNumberId": "PNID_FLOW_1" } });
    const event = await createEvent(t, {
      name: "Aarav & Meera Wedding",
      rsvpConfig: { rsvpMode: "flow", collectAccommodation: true, collectTransport: true },
    });

    const sessions = await Promise.all(
      ["Mehendi", "Haldi", "Sangeet", "Wedding", "Extra VIP Dinner"].map((name, i) =>
        EventSession.create({
          organizationId: t.org.id,
          eventId: event.id,
          name,
          startTime: new Date(Date.now() + (i + 1) * 3600_000),
          endTime: new Date(Date.now() + (i + 2) * 3600_000),
        })
      )
    );
    const assigned4 = sessions.slice(0, 4);
    const unassigned5 = sessions[4];

    const guest = await createGuest(t, event.id, {
      name: "Rajeev Sharma",
      mobile: "+919896000001",
      allowedCompanions: 2,
      invitedSessionIds: assigned4.map((s) => s.id),
    });

    const flowTpl = await createApprovedTemplate(t.org.id, {
      name: "wedding_flow_invite",
      variables: ["guest_name", "event_name"],
      buttons: [{ type: "FLOW", text: "Choose Functions" }],
    });

    let capturedFlowActionData: Record<string, unknown> | undefined;
    let capturedFlowToken = "";
    const spy = vi.spyOn(whatsappClient, "sendTemplateMessage").mockImplementation(async (input) => {
      const flowBtn = input.components.find((c) => c.type === "button" && c.sub_type === "flow");
      const action = flowBtn?.parameters?.[0]?.action as { flow_token?: string; flow_action_data?: Record<string, unknown> } | undefined;
      capturedFlowToken = action?.flow_token ?? "";
      capturedFlowActionData = action?.flow_action_data;
      return { waMessageId: `wamid.flow.${Date.now()}`, dryRun: true };
    });

    try {
      const campRes = await t.api.post("/api/v1/campaigns", {
        eventId: event.id,
        name: "Flow Wave 1",
        templateId: flowTpl.id,
      });
      expect(campRes.status).toBe(201);
      await runDueJobs();
    } finally {
      spy.mockRestore();
    }

    const fnList = (capturedFlowActionData?.functions ?? []) as Array<{ id: string; title: string }>;
    expect(fnList).toHaveLength(4);
    expect(fnList.map((f) => f.id)).not.toContain(unassigned5.id);
    expect(capturedFlowToken).toMatch(/^v1\./);

    // 1. "Yes" with no function ticked is NOT saved and re-prompts
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_1",
        fromDigits: "919896000001",
        msgId: "wamid.in.empty",
        responseJson: { flow_token: capturedFlowToken, rsvp_choice: "yes", selected_functions: [], adults_count: 2 },
      })
    );
    expect(await FunctionRsvp.countDocuments({ organizationId: t.org.id, eventGuestId: guest.id })).toBe(0);

    // 2. Submit 2 attending + 2 declined with accommodation requested
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_1",
        fromDigits: "919896000001",
        msgId: "wamid.in.sub1",
        responseJson: {
          flow_token: capturedFlowToken,
          rsvp_choice: "yes",
          selected_functions: [assigned4[0].id, assigned4[1].id],
          adults_count: 2,
          children_count: 1,
          needs_accommodation: true,
        },
      })
    );

    // Replay same webhook message id -> idempotent, no duplicate confirmation
    const replayIds = await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_1",
        fromDigits: "919896000001",
        msgId: "wamid.in.sub1",
        responseJson: {
          flow_token: capturedFlowToken,
          rsvp_choice: "yes",
          selected_functions: [assigned4[0].id, assigned4[1].id],
          adults_count: 2,
          children_count: 1,
        },
      })
    );
    expect(replayIds).toHaveLength(0);

    const fnRsvps = await FunctionRsvp.find({ organizationId: t.org.id, eventGuestId: guest.id });
    expect(fnRsvps).toHaveLength(4);
    expect(fnRsvps.filter((f) => f.status === "attending")).toHaveLength(2);
    expect(fnRsvps.filter((f) => f.status === "declined")).toHaveLength(2);
    expect(fnRsvps[0].source).toBe("whatsapp_flow");
    const confirmMsgs = await Message.countDocuments({ organizationId: t.org.id, eventGuestId: guest.id, purpose: "reply", status: "sent" });
    expect(confirmMsgs).toBe(2); // 1 re-prompt + 1 confirmation (not duplicated on replay)

    // Dashboard function-wise counts match
    const summaryRes = await t.api.get(`/api/v1/rsvps/functions?eventId=${event.id}`);
    expect(summaryRes.status).toBe(200);
    const fn0Summary = summaryRes.body.data.find((x: { sessionId: string }) => x.sessionId === assigned4[0].id);
    expect(fn0Summary.attendingCount).toBe(1);
    expect(fn0Summary.adultsCount + fn0Summary.childrenCount).toBe(3);

    // 3. Change answer later -> appends to history
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_1",
        fromDigits: "919896000001",
        msgId: "wamid.in.sub2",
        responseJson: {
          flow_token: capturedFlowToken,
          rsvp_choice: "yes",
          selected_functions: [assigned4[0].id, assigned4[1].id, assigned4[2].id],
          adults_count: 2,
          children_count: 0,
        },
      })
    );
    const rsvpDoc = await Rsvp.findOne({ organizationId: t.org.id, eventGuestId: guest.id });
    expect(rsvpDoc!.history).toHaveLength(2);
  });

  it("rejects tampered tokens, unassigned functions, party size > max, cross-tenant mix-ups, respects opt-out, and matches fallback portal", async () => {
    const t = await setupTenant();
    const other = await setupTenant();
    await Organization.updateOne({ _id: t.org.id }, { $set: { "whatsApp.phoneNumberId": "PNID_FLOW_2" } });
    await Organization.updateOne({ _id: other.org.id }, { $set: { "whatsApp.phoneNumberId": "PNID_OTHER" } });

    const event = await createEvent(t, { name: "Security Event" });
    const s1 = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Ceremony",
      startTime: new Date(Date.now() + 3600_000),
      endTime: new Date(Date.now() + 7200_000),
    });
    const s2 = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Unassigned Dinner",
      startTime: new Date(Date.now() + 10800_000),
      endTime: new Date(Date.now() + 14400_000),
    });

    const guest = await createGuest(t, event.id, {
      name: "Bounded Guest",
      mobile: "+919896000010",
      allowedCompanions: 1, // max 2
      invitedSessionIds: [s1.id],
    });
    const noReplyGuest = await createGuest(t, event.id, { name: "Silent Guest", mobile: "+919896000011" });
    const optedOutGuest = await createGuest(t, event.id, { name: "OptOut Guest", mobile: "+919896000012" });
    await Guest.updateOne({ organizationId: t.org.id, mobile: "+919896000012" }, { $set: { optedOut: true } });

    const validToken = signFlowToken({ o: t.org.id, e: event.id, g: guest.id });

    // Tampered token, unassigned function, excess party size, and cross-tenant org mix-up all rejected
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_2",
        fromDigits: "919896000010",
        msgId: "wamid.tamper",
        responseJson: { flow_token: `${validToken}x`, rsvp_choice: "yes", selected_functions: [s1.id] },
      })
    );
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_2",
        fromDigits: "919896000010",
        msgId: "wamid.unassigned",
        responseJson: { flow_token: validToken, rsvp_choice: "yes", selected_functions: [s2.id], adults_count: 1 },
      })
    );
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_2",
        fromDigits: "919896000010",
        msgId: "wamid.overpax",
        responseJson: { flow_token: validToken, rsvp_choice: "yes", selected_functions: [s1.id], adults_count: 4 },
      })
    );
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_OTHER",
        fromDigits: "919896000010",
        msgId: "wamid.cross",
        responseJson: { flow_token: validToken, rsvp_choice: "yes", selected_functions: [s1.id], adults_count: 1 },
      })
    );

    // Still untouched (pending / no_response)
    expect((await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id }))!.rsvpStatus).toBe("no_response");
    expect((await EventGuest.findOne({ _id: noReplyGuest.id, organizationId: t.org.id }))!.rsvpStatus).toBe("no_response");
    expect(await FunctionRsvp.countDocuments({ organizationId: t.org.id, eventGuestId: guest.id })).toBe(0);

    // Opted-out guest is never messaged
    const optOutToken = signFlowToken({ o: t.org.id, e: event.id, g: optedOutGuest.id });
    await deliverWebhook(
      flowReplyPayload({
        phoneNumberId: "PNID_FLOW_2",
        fromDigits: "919896000012",
        msgId: "wamid.optout",
        responseJson: { flow_token: optOutToken, rsvp_choice: "yes", selected_functions: [s1.id], adults_count: 1 },
      })
    );
    expect(await Message.countDocuments({ organizationId: t.org.id, eventGuestId: optedOutGuest.id, direction: "outbound" })).toBe(0);

    // Fallback /guest/[token] link path produces the same FunctionRsvp + Rsvp records
    const inv = (await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id }))!;
    const { token: portalToken } = await issueGuestAccessToken(inv);
    const portalRes = await t.api.post(`/api/v1/guest/${portalToken}/rsvp`, {
      functions: [{ sessionId: s1.id, status: "attending", adultsCount: 2, childrenCount: 0 }],
    });
    expect(portalRes.status).toBe(200);
    const savedFn = await FunctionRsvp.findOne({ organizationId: t.org.id, eventGuestId: guest.id, sessionId: s1.id });
    expect(savedFn!.status).toBe("attending");
    expect(savedFn!.source).toBe("guest_portal");
  });
});
