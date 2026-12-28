import request from "supertest";
import { describe, expect, it } from "vitest";
import { User } from "../src/modules/users/model";
import { app, signupOtp, useTestDatabase } from "./helpers";

useTestDatabase();

const form = { organizationName: "Sharma Events", ownerName: "Test Owner", email: "owner@otp.test", password: "Password123!" };
const signup = (body: Record<string, unknown>) => request(app).post("/api/v1/public/signup").send({ ...form, ...body });

describe("Signup mobile OTP", () => {
  it("creates the account only with the right code and stores the verified number", async () => {
    await signup({}).expect(422);
    const { mobile, otp } = await signupOtp("98765 11111");
    await signup({ mobile, otp: otp === "000000" ? "000001" : "000000" }).expect(422);
    await signup({ mobile: "9876522222", otp }).expect(422);
    await signup({ mobile, otp }).expect(201);
    const user = await User.findOne({ email: form.email });
    expect(user?.mobile).toBe("+919876511111");
    expect(user?.mobileVerifiedAt).toBeInstanceOf(Date);
    // The code is single-use.
    await signup({ email: "second@otp.test", mobile, otp }).expect(422);
  });

  it("locks the code after five wrong attempts", async () => {
    const { mobile, otp } = await signupOtp("9876533333");
    const wrong = otp === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) await signup({ mobile, otp: wrong }).expect(422);
    await signup({ mobile, otp }).expect(422);
  });

  it("enforces the resend cooldown", async () => {
    await signupOtp("9876544444");
    await request(app).post("/api/v1/public/signup/send-otp").send({ mobile: "+91 98765 44444" }).expect(429);
  });
});
