import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, createUser, login, setupTenant, signupOtp, useTestDatabase } from "./helpers";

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
});
