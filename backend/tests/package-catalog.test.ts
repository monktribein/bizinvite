import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { Package, PackageCategory, PackageVersion } from "../src/modules/billing/package.model";
import { resetPackageSeedCache } from "../src/modules/billing/package.seed";
import { app, createUser, login, setupTenant, signupOtp, useTestDatabase } from "./helpers";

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

  it("renames categories stored under the old brand name", async () => {
    await request(app).get("/api/v1/public/packages/categories").expect(200);
    await PackageCategory.updateOne({ code: "WED" }, { name: "Aamantra Wedding™" });
    resetPackageSeedCache();
    const res = await request(app).get("/api/v1/public/packages/categories").expect(200);
    expect(res.body.data[0].name).toBe("NimantranAI Wedding");
  });

  it("loads public details, preserves the selected version at signup and rejects retired categories", async () => {
    const catalog = await request(app).get("/api/v1/public/packages?category=PTY").expect(200);
    const pkg = catalog.body.data[0];
    const url = "/api/v1/public/packages/" + pkg.id;
    const details = await request(app).get(url).expect(200);
    expect(details.body.data.version.id).toBe(pkg.version.id);
    expect(details.body.data.features).toEqual(expect.arrayContaining(pkg.features));

    const form = { organizationName: "Test events", ownerName: "Test Owner",
      password: "Password123!", packageId: pkg.id, ...(await signupOtp("test@events.test", "9876500003")) };
    const signup = await request(app).post("/api/v1/public/signup").send(form).expect(201);
    expect(signup.body.data.subscription).toMatchObject({
      status: "pending_payment", selectedPackageId: pkg.id, selectedPackageVersionId: pkg.version.id,
    });
    await PackageCategory.updateOne({ code: "PTY" }, { status: "inactive" });
    await request(app).get(url).expect(404);
    await request(app).post("/api/v1/public/signup").send({ ...form, email: "other@events.test" }).expect(404);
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
