import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { Package, PackageVersion } from "../src/modules/billing/package.model";
import { resetPackageSeedCache } from "../src/modules/billing/package.seed";
import { app, createUser, login, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("Package Catalog, Versioning & Feature Master (Phase 1)", () => {
  beforeEach(() => {
    resetPackageSeedCache();
  });

  it("seeds public categories & Wedding/Party packages while hiding Platinum (WED-06)", async () => {
    const catRes = await request(app).get("/api/v1/public/packages/categories");
    expect(catRes.status).toBe(200);
    const catCodes = catRes.body.data.map((c: { code: string }) => c.code);
    expect(catCodes).toEqual(["WED", "PTY"]);

    const pkgRes = await request(app).get("/api/v1/public/packages");
    expect(pkgRes.status).toBe(200);
    const codes = pkgRes.body.data.map((p: { code: string }) => p.code);
    expect(codes).toContain("WED-01");
    expect(codes).toContain("WED-05");
    expect(codes).toContain("PTY-01");
    expect(codes).not.toContain("WED-06");
  });

  it("blocks non-Super-Admin from admin package endpoints (403)", async () => {
    const owner = await setupTenant("ORGANIZATION_OWNER");
    const res = await owner.api.get("/api/v1/billing/admin/packages");
    expect(res.status).toBe(403);
  });

  it("blocks publishing a version with a NOT_AVAILABLE feature and keeps v1 immutable when creating v2", async () => {
    const owner = await setupTenant("ORGANIZATION_OWNER");
    const sa = await createUser(owner.org.id, "PLATFORM_SUPER_ADMIN", { email: "sa-pkg@aamantra.test" });
    const saToken = (await login(sa.email)).tokens.accessToken;

    await request(app).get("/api/v1/public/packages");

    const platinum = await Package.findOne({ code: "WED-06" });
    expect(platinum).toBeTruthy();
    const platVer = await PackageVersion.findOne({ packageId: platinum!._id });
    expect(platVer).toBeTruthy();

    const failPub = await request(app)
      .post(`/api/v1/billing/admin/package-versions/${platVer!.id}/publish`)
      .set("Authorization", `Bearer ${saToken}`)
      .set("X-Organization-Id", owner.org.id);
    expect(failPub.status).toBe(422);

    const smart = await Package.findOne({ code: "WED-03" });
    const v1 = await PackageVersion.findOne({ packageId: smart!._id, versionNumber: 1 });
    const v2Res = await request(app)
      .post(`/api/v1/billing/admin/packages/${smart!.id}/versions`)
      .set("Authorization", `Bearer ${saToken}`)
      .set("X-Organization-Id", owner.org.id)
      .send({ standardPricePaise: 249900, sellingPricePaise: 249900 });
    expect(v2Res.status, JSON.stringify(v2Res.body)).toBe(201);
    expect(v2Res.body.data.sellingPricePaise).toBe(249900);

    const v1After = await PackageVersion.findById(v1!._id);
    expect(v1After!.sellingPricePaise).toBe(199900);
  });
});
