import request from "supertest";
import { describe, expect, it } from "vitest";
import { Package } from "../src/modules/billing/package.model";
import { Organization } from "../src/modules/organizations/model";
import { User } from "../src/modules/users/model";
import { app, PASSWORD, createUser, login, setupTenant, signupOtp, useTestDatabase } from "./helpers";

useTestDatabase();

const URL = "/api/v1/billing/admin/organizations";

describe("Platform owner customer list", () => {
  it("shows owner and plan details to the platform owner only", async () => {
    await request(app)
      .post("/api/v1/public/signup")
      .send({
        organizationName: "Sharma Weddings",
        ownerName: "Test Owner",
        password: "Password123!",
        ...(await signupOtp("customer@list.test", "9876555555")),
      })
      .expect(201);

    const tenant = await setupTenant("ORGANIZATION_OWNER");
    expect((await tenant.api.get(URL)).status).toBe(403);

    const admin = await createUser(tenant.org.id, "PLATFORM_SUPER_ADMIN", { email: "sa@list.test" });
    const token = (await login(admin.email)).tokens.accessToken;
    const res = await request(app)
      .get(URL)
      .set("Authorization", `Bearer ${token}`)
      .set("X-Organization-Id", tenant.org.id)
      .expect(200);
    const row = res.body.data.find((r: { name: string }) => r.name === "Sharma Weddings");
    expect(row).toMatchObject({
      ownerName: "Test Owner",
      ownerEmail: "customer@list.test",
      ownerMobile: "+919876555555",
      planState: "not_purchased",
      periodEnd: null,
      totalPaidPaise: 0,
    });
  });

  it("lets only the platform owner edit, deactivate and delete a customer", async () => {
    const home = await setupTenant("ORGANIZATION_OWNER");
    const admin = await createUser(home.org.id, "PLATFORM_SUPER_ADMIN", { email: "sa2@list.test" });
    const adminToken = (await login(admin.email)).tokens.accessToken;
    const asAdmin = (method: "get" | "post" | "put" | "patch", path: string) =>
      request(app)[method](path).set("Authorization", `Bearer ${adminToken}`).set("X-Organization-Id", home.org.id);

    const customer = await setupTenant("ORGANIZATION_OWNER");
    const base = `${URL}/${customer.org.id}`;
    expect((await customer.api.patch(`${base}/status`).send({ status: "suspended" })).status).toBe(403);

    await asAdmin("patch", `${base}/contact`).send({ email: "new@list.test", mobile: "9876566666" }).expect(200);
    expect((await User.findOne({ email: "new@list.test" }))?.mobile).toBe("+919876566666");
    await asAdmin("patch", `${base}/contact`).send({ email: admin.email, mobile: "" }).expect(409);

    await asAdmin("get", "/api/v1/public/packages").expect(200);
    const pkg = await Package.findOne({ code: "WED-02" });
    await asAdmin("put", `${base}/plan`).send({ packageId: pkg!.id, expiresOn: "2099-01-01", addCredits: 40 }).expect(200);
    const listed = (await asAdmin("get", URL).expect(200)).body.data.find((r: { id: string }) => r.id === customer.org.id);
    expect(listed).toMatchObject({ planState: "active", packageCode: "WED-02", availableCredits: 40 });

    await asAdmin("patch", `${base}/status`).send({ status: "suspended" }).expect(200);
    expect((await customer.api.get("/api/v1/events")).status).toBe(401);
    await request(app).post("/api/v1/auth/login").send({ email: "new@list.test", password: PASSWORD }).expect(403);
    await asAdmin("patch", `${base}/status`).send({ status: "active" }).expect(200);
    await request(app).post("/api/v1/auth/login").send({ email: "new@list.test", password: PASSWORD }).expect(200);

    // The platform owner's own organization is protected.
    await asAdmin("post", `${URL}/${home.org.id}/delete`).send({ confirmName: "anything" }).expect(422);
    await asAdmin("post", `${base}/delete`).send({ confirmName: "wrong" }).expect(422);
    const org = await Organization.findById(customer.org.id);
    await asAdmin("post", `${base}/delete`).send({ confirmName: org!.name }).expect(200);
    expect(await Organization.findById(customer.org.id)).toBeNull();
    expect(await User.findOne({ email: "new@list.test" })).toBeNull();
    expect(await Organization.findById(home.org.id)).not.toBeNull();
  });
});
