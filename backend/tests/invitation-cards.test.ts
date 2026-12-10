import { describe, expect, it } from "vitest";
import { InvitationAsset, InvitationCardTemplate } from "../src/modules/invitations/model";
import { verifyGuestToken } from "../src/modules/guests/guest-token";
import { runDueJobs } from "../src/scheduler/job-runner";
import { createEvent, createGuest, jobsOfType, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

// Minimal 1x1 PNG header bytes for upload validation tests
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

describe("personalized invitation cards", () => {
  it("uploads artwork, previews Hindi card, generates 100 synthetic cards without mixing or duplicates", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Yugam & Navya Vivah" });

    // Reject unsupported file
    const badUpload = await t.api
      .upload("/api/v1/invitations/artwork")
      .attach("file", Buffer.from("MZ"), { filename: "bad.exe", contentType: "application/octet-stream" });
    expect(badUpload.status).toBe(422);

    // Upload valid PNG artwork
    const upload = await t.api
      .upload("/api/v1/invitations/artwork")
      .attach("file", TINY_PNG, { filename: "mandap.png", contentType: "image/png" });
    expect(upload.status).toBe(201);
    const artworkFileId = upload.body.data.fileId;

    // Create bilingual card template
    const tplRes = await t.api.post("/api/v1/invitations/templates", {
      eventId: event.id,
      name: "Royal Wedding Card",
      language: "bilingual",
      artworkFileId,
      greetingText: "सादर निमंत्रण",
    });
    expect(tplRes.status).toBe(201);
    const templateId = tplRes.body.data.id;

    // Preview with long Hindi Devanagari name
    const preview = await t.api.post("/api/v1/invitations/preview", {
      templateId,
      sampleGuestName: "श्रीमान राजीव कुमार शर्मा एवं सपरिवार",
    });
    expect(preview.status).toBe(200);
    expect(preview.body.data.mimeType).toBe("image/svg+xml");
    expect(preview.body.data.svg).toContain("श्रीमान राजीव कुमार शर्मा");
    expect(preview.body.data.svg).toContain("Yugam &amp; Navya Vivah");

    // Create 100 synthetic guests including long Hindi names
    const guests = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        createGuest(t, event.id, {
          name: i % 5 === 0 ? `श्रीमती एवं श्री अतिथि-${i} वशिष्ठ परिवार` : `Guest Person ${i}`,
          mobile: `98300${String(i).padStart(5, "0")}`,
        })
      )
    );

    // Enqueue generation
    const gen1 = await t.api.post("/api/v1/invitations/generate", { templateId });
    expect(gen1.status).toBe(202);
    expect(gen1.body.data.totalTargeted).toBe(100);
    expect(gen1.body.data.newlyQueued).toBe(100);

    // Re-enqueueing (retry) must NOT create duplicate assets or duplicate jobs
    const gen2 = await t.api.post("/api/v1/invitations/generate", { templateId });
    expect(gen2.status).toBe(202);
    expect(gen2.body.data.newlyQueued).toBe(0);
    expect(await jobsOfType("invitation.render-card")).toHaveLength(100);

    // Run all 100 background render jobs
    for (let pass = 0; pass < 10; pass += 1) {
      const processed = await runDueJobs();
      if (processed === 0) break;
    }

    const assets = await InvitationAsset.find({ organizationId: t.org.id, eventId: event.id });
    expect(assets).toHaveLength(100);
    expect(assets.every((a) => a.status === "ready" && a.fileId)).toBe(true);

    // Spot-check that guest #0 (long Hindi name) and guest #1 have their own unmixed SVG content
    const asset0 = assets.find((a) => String(a.eventGuestId) === guests[0].id)!;
    const file0 = await t.api.get(`/api/v1/invitations/files/${String(asset0.fileId)}`);
    expect(file0.status).toBe(200);
    const svg0 = file0.text ?? Buffer.from(file0.body).toString("utf8");
    expect(svg0).toContain("अतिथि-0");
    expect(svg0).toContain("वशिष्ठ परिवार");
    expect(svg0).not.toContain("Guest Person 1");
  });

  it("stores text + signed guest link fallback when card rendering fails", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Fallback Event" });
    const guest = await createGuest(t, event.id, { name: "Rajeev", mobile: "+919840000001" });

    const tpl = await t.api.post("/api/v1/invitations/templates", {
      eventId: event.id,
      name: "Temp Template",
      language: "en",
    });
    const templateId = tpl.body.data.id;

    await t.api.post("/api/v1/invitations/generate", { templateId, eventGuestIds: [guest.id] });
    // Delete template before worker runs to force failure
    await InvitationCardTemplate.deleteOne({ _id: templateId, organizationId: t.org.id });

    await runDueJobs();

    const asset = await InvitationAsset.findOne({ organizationId: t.org.id, eventGuestId: guest.id });
    expect(asset!.status).toBe("failed");
    expect(asset!.fallbackText).toContain("Rajeev");
    expect(asset!.fallbackUrl).toContain("/guest/");

    const token = asset!.fallbackUrl!.split("/guest/")[1];
    const check = verifyGuestToken(token);
    expect(check.valid).toBe(true);
  });
});
