import request from "supertest";
import { describe, expect, it } from "vitest";
import { User } from "../src/modules/users/model";
import { app, signupOtp, useTestDatabase } from "./helpers";

useTestDatabase();

const form = { organizationName: "Sharma Events", ownerName: "Test Owner", password: "Password123!" };
const signup = (body: Record<string, unknown>) => request(app).post("/api/v1/public/signup").send({ ...form, ...body });
const wrongCode = (otp: string) => (otp === "000000" ? "000001" : "000000");

describe("Signup email OTP", () => {
  it("creates the account only with a mobile number and the right code", async () => {
    const { email, mobile, otp } = await signupOtp("owner@otp.test", "98765 11111");
    await signup({ email, otp }).expect(422);
    await signup({ email, mobile, otp: wrongCode(otp) }).expect(422);
    await signup({ email: "other@otp.test", mobile, otp }).expect(422);
    await signup({ email, mobile, otp }).expect(201);
    const user = await User.findOne({ email });
    expect(user?.mobile).toBe("+919876511111");
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it("locks the code after five wrong attempts", async () => {
    const { email, mobile, otp } = await signupOtp("locked@otp.test", "9876533333");
    for (let i = 0; i < 5; i++) await signup({ email, mobile, otp: wrongCode(otp) }).expect(422);
    await signup({ email, mobile, otp }).expect(422);
  });

  it("enforces the resend cooldown", async () => {
    await signupOtp("wait@otp.test", "9876544444");
    await request(app).post("/api/v1/public/signup/send-otp").send({ email: "Wait@otp.test" }).expect(429);
  });
});
