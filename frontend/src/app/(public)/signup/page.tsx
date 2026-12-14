"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { billingPackageApi } from "@/lib/api/billing";

function SignupFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planId = searchParams.get("plan") ?? undefined;

  const [form, setForm] = useState({
    organizationName: "",
    ownerName: "",
    email: "",
    password: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await billingPackageApi.publicSignup({ ...form, planId });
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
            Aamantra™ Onboarding
          </p>
          <h1 className="font-[family-name:var(--font-cinzel)] text-2xl font-bold text-[#3a2e26]">
            Create Your Account
          </h1>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            required
            placeholder="Family / Organization Name"
            value={form.organizationName}
            onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
            className="w-full rounded-lg border border-[#c59d5f]/50 px-3.5 py-2.5 text-sm"
          />
          <input
            required
            placeholder="Your Full Name"
            value={form.ownerName}
            onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
            className="w-full rounded-lg border border-[#c59d5f]/50 px-3.5 py-2.5 text-sm"
          />
          <input
            required
            type="email"
            placeholder="Email Address"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full rounded-lg border border-[#c59d5f]/50 px-3.5 py-2.5 text-sm"
          />
          <input
            required
            type="password"
            minLength={8}
            placeholder="Password (min 8 chars)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full rounded-lg border border-[#c59d5f]/50 px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#8c6239] py-2.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition disabled:opacity-60"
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
