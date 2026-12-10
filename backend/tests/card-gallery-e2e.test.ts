import request from "supertest";
import { describe, expect, it } from "vitest";
import { Campaign } from "../src/modules/campaigns/model";
import { buildDefaultRoyalCardPng } from "../src/modules/invitations/default-card-png";
import { InvitationAsset } from "../src/modules/invitations/model";
import { runDueJobs } from "../src/scheduler/job-runner";
import { app, createApprovedTemplate, createEvent, createGuest, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("Phase 11C: card gallery, editor, WhatsApp-ready PNG & multi-guest sending", () => {
  it("returns templates filtered by event category and renders WhatsApp-ready Hindi PNGs safely", async () => {
    const t = await setupTenant();

    const weddingTpls = await t.api.get("/api/v1/invitations/system-templates?category=wedding");
    expect(weddingTpls.status).toBe(200);
    expect(weddingTpls.body.data).toHaveLength(4);
    expect(weddingTpls.body.data.every((x: { category: string }) => x.category === "wedding")).toBe(true);

    const corpTpls = await t.api.get("/api/v1/invitations/system-templates?category=corporate");
    expect(corpTpls.status).toBe(200);
    expect(corpTpls.body.data).toHaveLength(3);

    const spiritTpls = await t.api.get("/api/v1/invitations/system-templates?category=spiritual");
    expect(spiritTpls.status).toBe(200);
    expect(spiritTpls.body.data).toHaveLength(3);

    // Escaping & long Hindi name rendering
    const png = buildDefaultRoyalCardPng({
      eventName: "Yugam & <Navya> Vivah",
      guestName: "श्रीमती एवं श्री राजकुमार शर्मा वशिष्ठ परिवार अतिथि",
      language: "bilingual",
      category: "wedding",
    });
    expect(png.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(png.length).toBeLessThan(2 * 1024 * 1024);

    // Preview endpoint
    const preview = await t.api.post("/api/v1/invitations/system-templates/preview", {
      templateId: weddingTpls.body.data[0].id,
      language: "hi",
      personalizeName: true,
      sampleGuestName: "श्रीमान राजीव शर्मा",
      fieldValues: { eventTitle: "शुभ विवाह", hostNames: "शर्मा परिवार" },
    });
    expect(preview.status).toBe(200);
    expect(preview.body.data.mimeType).toBe("image/png");
    expect(preview.body.data.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it("saves card on event, blocks cross-tenant access, and launches IMAGE-header campaign without manual upload", async () => {
    const orgA = await setupTenant();
    const orgB = await setupTenant();

    const eventA = await createEvent(orgA, { name: "Royal Wedding A", category: "wedding" });
    const tpls = (await orgA.api.get("/api/v1/invitations/system-templates?category=wedding")).body.data;

    // Cross-tenant save blocked
    const crossSave = await orgB.api.patch(`/api/v1/invitations/event-card/${eventA.id}`, {
      templateId: tpls[0].id,
      language: "bilingual",
      personalizeName: true,
      fieldValues: { eventTitle: "Hacked" },
    });
    expect(crossSave.status).toBe(404);

    // Save card on Org A's event
    const save = await orgA.api.patch(`/api/v1/invitations/event-card/${eventA.id}`, {
      templateId: tpls[0].id,
      language: "bilingual",
      personalizeName: false,
      fieldValues: {
        eventTitle: "Aarav & Meera Vivah",
        hostNames: "Kapoor Family",
        venueText: "Taj Aravali, Udaipur",
      },
    });
    expect(save.status).toBe(200);

    // Create guests + IMAGE-header Meta template (no manual file upload)
    await createGuest(orgA, eventA.id, { name: "Guest One", mobile: "+919892000001" });
    await createGuest(orgA, eventA.id, { name: "Guest Two", mobile: "+919892000002" });
    const metaImgTpl = await createApprovedTemplate(orgA.org.id, {
      source: "meta",
      headerType: "IMAGE",
      variables: ["guest_name", "event_name"],
      variableMappings: [
        { position: 1, field: "guest_name" },
        { position: 2, field: "event_name" },
      ],
    });

    const campRes = await orgA.api.post("/api/v1/campaigns", {
      eventId: eventA.id,
      name: "Saved Card Wave 1",
      templateId: metaImgTpl.id,
      useBuiltInCard: true,
    });
    expect(campRes.status).toBe(201);
    const campDoc = await Campaign.findOne({ _id: campRes.body.data.id, organizationId: orgA.org.id });
    expect(campDoc!.media?.type).toBe("image");
    expect(campDoc!.media?.mimeType).toBe("image/png");

    await runDueJobs();
    const completedCamp = await Campaign.findOne({ _id: campRes.body.data.id, organizationId: orgA.org.id });
    expect(completedCamp!.status).toBe("completed");

    // Guest status is now updated to invitationStatus: "sent" with invitedAt & invitationSentCount = 1
    const guestsAfterSend = await orgA.api.get(`/api/v1/guests?eventId=${eventA.id}`);
    expect(guestsAfterSend.status).toBe(200);
    expect(guestsAfterSend.body.data[0].invitationStatus).toBe("sent");
    expect(guestsAfterSend.body.data[0].invitedAt).toBeTruthy();
    expect(guestsAfterSend.body.data[0].invitationSentCount).toBe(1);

    // Once campaign is sent, editing event card is blocked (409) unless allowUpdateAfterSend is true
    const editAfterSend = await orgA.api.patch(`/api/v1/invitations/event-card/${eventA.id}`, {
      templateId: tpls[1].id,
      language: "en",
      personalizeName: true,
      fieldValues: { eventTitle: "Changed" },
    });
    expect(editAfterSend.status).toBe(409);

    // Updating card for resend succeeds with allowUpdateAfterSend: true
    const editForResend = await orgA.api.patch(`/api/v1/invitations/event-card/${eventA.id}`, {
      templateId: tpls[1].id,
      language: "en",
      personalizeName: true,
      allowUpdateAfterSend: true,
      fieldValues: { eventTitle: "Updated Royal Wedding" },
    });
    expect(editForResend.status).toBe(200);

    // Resend campaign targeting only already-invited guests increments invitationSentCount to 2
    const resendRes = await orgA.api.post("/api/v1/campaigns", {
      eventId: eventA.id,
      name: "Resend Updated Card Wave 2",
      templateId: metaImgTpl.id,
      useBuiltInCard: true,
      targetSegment: { onlyInvited: true },
    });
    expect(resendRes.status).toBe(201);
    await runDueJobs();

    const guestsAfterResend = await orgA.api.get(`/api/v1/guests?eventId=${eventA.id}`);
    expect(guestsAfterResend.body.data[0].invitationSentCount).toBe(2);
    expect(guestsAfterResend.body.data[0].lastInvitedAt).toBeTruthy();
  });

  it("caches identical InvitationAsset renders by contentHash", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Cache Event" });
    const tpl = await t.api.post("/api/v1/invitations/templates", {
      eventId: event.id,
      name: "Cache Template",
      language: "en",
    });
    const g1 = await createGuest(t, event.id, { name: "Same Name", mobile: "+919893000001" });
    const g2 = await createGuest(t, event.id, { name: "Same Name", mobile: "+919893000002" });

    await t.api.post("/api/v1/invitations/generate", {
      templateId: tpl.body.data.id,
      eventGuestIds: [g1.id, g2.id],
    });
    await runDueJobs();

    const assets = await InvitationAsset.find({ organizationId: t.org.id, eventId: event.id });
    expect(assets).toHaveLength(2);
    expect(assets[0].contentHash).toBeTruthy();
    expect(assets[0].contentHash).toBe(assets[1].contentHash);
    expect(String(assets[0].fileId)).toBe(String(assets[1].fileId));
  });
});
