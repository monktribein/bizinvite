"use client";

import React, { Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { billingPackageApi } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";

function errorMessage(err: unknown, fallback: string) {
  if (err instanceof ApiError && err.fields) return Object.values(err.fields).flat().join(" ");
  return err instanceof Error ? err.message : fallback;
}

function SignupFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const packageId = searchParams.get("package") ?? undefined;
  const planId = searchParams.get("plan") ?? undefined;
  const uid = useId();

  const [form, setForm] = useState({
    organizationName: "",
    ownerName: "",
    email: "",
    password: "",
    mobile: "",
    otp: "",
  });
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const handleSendOtp = async () => {
    setSendingOtp(true);
    setError(null);
    try {
      const { data: result } = await billingPackageApi.sendSignupOtp(form.mobile);
      setOtpSent(true);
      setResendIn(result.resendIn);
      setDevCode(result.devCode ?? null);
    } catch (err) {
      setError(errorMessage(err, "Could not send the code"));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSent) {
      setError("Verify your mobile number: tap Send OTP first.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await billingPackageApi.publicSignup({ ...form, planId, packageId });
      router.push("/login?registered=1");
    } catch (err) {
      setError(errorMessage(err, "Signup failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-2xl border-2 border-[#c59d5f] bg-white/95 p-8 space-y-5 shadow-sm">
        <div className="text-center space-y-1">
          <p className="font-[family-name:var(--font-cinzel)] text-xs tracking-[3px] text-[#8c6239] uppercase">
            NimantranAI Onboarding
          </p>
          <h1 className="font-[family-name:var(--font-cinzel)] text-2xl font-bold text-[#3a2e26]">
            Create Your Account
          </h1>
          <p className="text-sm text-[#3a2e26]/75">Set up your workspace in under a minute.</p>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor={`${uid}-org`} className="block text-xs font-semibold text-[#3a2e26]">
              Family / Organization Name <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${uid}-org`}
              name="organization"
              required
              autoComplete="organization"
              enterKeyHint="next"
              placeholder="e.g. Kapoor Royal Weddings"
              value={form.organizationName}
              onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
              className="w-full rounded-lg border border-[#c59d5f]/60 bg-[#fcf9f2] px-3.5 py-2.5 text-base text-[#3a2e26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-name`} className="block text-xs font-semibold text-[#3a2e26]">
              Your Full Name <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${uid}-name`}
              name="name"
              required
              autoComplete="name"
              enterKeyHint="next"
              placeholder="e.g. Aarav Kapoor"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              className="w-full rounded-lg border border-[#c59d5f]/60 bg-[#fcf9f2] px-3.5 py-2.5 text-base text-[#3a2e26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-email`} className="block text-xs font-semibold text-[#3a2e26]">
              Email Address <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${uid}-email`}
              name="email"
              required
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-lg border border-[#c59d5f]/60 bg-[#fcf9f2] px-3.5 py-2.5 text-base text-[#3a2e26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-mobile`} className="block text-xs font-semibold text-[#3a2e26]">
              Mobile Number (WhatsApp) <span aria-hidden="true">*</span>
            </label>
            <div className="flex gap-2">
              <input
                id={`${uid}-mobile`}
                name="mobile"
                required
                type="tel"
                autoComplete="tel"
                enterKeyHint="next"
                placeholder="98765 43210"
                value={form.mobile}
                onChange={(e) => {
                  // A code belongs to one number: editing it starts verification again.
                  setForm({ ...form, mobile: e.target.value, otp: "" });
                  setOtpSent(false);
                  setResendIn(0);
                  setDevCode(null);
                }}
                className="w-full rounded-lg border border-[#c59d5f]/60 bg-[#fcf9f2] px-3.5 py-2.5 text-base text-[#3a2e26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
              />
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={sendingOtp || resendIn > 0 || !form.mobile.trim()}
                className="shrink-0 rounded-lg border border-[#8c6239] px-3 text-xs font-semibold text-[#8c6239] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
              >
                {sendingOtp ? "Sending..." : resendIn > 0 ? `Resend in ${resendIn}s` : otpSent ? "Resend OTP" : "Send OTP"}
              </button>
            </div>
          </div>

          {otpSent && (
            <div className="space-y-1">
              <label htmlFor={`${uid}-otp`} className="block text-xs font-semibold text-[#3a2e26]">
                Verification Code <span aria-hidden="true">*</span>
              </label>
              <input
                id={`${uid}-otp`}
                name="otp"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="6-digit code"
                value={form.otp}
                onChange={(e) => setForm({ ...form, otp: e.target.value.replace(/\D/g, "") })}
                className="w-full rounded-lg border border-[#c59d5f]/60 bg-[#fcf9f2] px-3.5 py-2.5 text-base text-[#3a2e26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239] tracking-[6px]"
              />
              <p role="status" className="text-[11px] text-[#3a2e26]/70">
                Sent to your WhatsApp. Valid for 5 minutes.{devCode && ` Development code: ${devCode}`}
              </p>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor={`${uid}-password`} className="block text-xs font-semibold text-[#3a2e26]">
                Password <span aria-hidden="true">*</span>
              </label>
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#8c6239] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239] rounded px-1"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <input
              id={`${uid}-password`}
              name="password"
              required
              type={showPassword ? "text" : "password"}
              minLength={8}
              autoComplete="new-password"
              enterKeyHint="done"
              aria-describedby={`${uid}-pw-help`}
              placeholder="At least 8 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full rounded-lg border border-[#c59d5f]/60 bg-[#fcf9f2] px-3.5 py-2.5 text-base text-[#3a2e26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
            />
            <p id={`${uid}-pw-help`} className="text-[11px] text-[#3a2e26]/70">
              Minimum 8 characters.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#8c6239] py-3 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
          >
            {submitting ? "Creating workspace..." : "Create Account"}
          </button>
        </form>

        <p className="text-center text-xs text-[#3a2e26]/75">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-[#8c6239] underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-sm">Loading...</div>}>
      <SignupFormInner />
    </Suspense>
  );
}
