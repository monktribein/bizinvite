"use client";

import React, { Suspense, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { billingPackageApi } from "@/lib/api/billing";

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
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await billingPackageApi.publicSignup({ ...form, planId, packageId });
      router.push("/login?registered=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signup failed");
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
