"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api/client";

export default function ForgotPasswordPage() {
  const uid = useId();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ sent: boolean; resetToken?: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post<{ sent: boolean; resetToken?: string }>("/api/v1/auth/forgot-password", { email });
      setDone(res.data ?? { sent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process request");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FBF7EF] px-4 py-12 text-[#252126]">
      <div className="w-full max-w-md rounded-2xl border border-[#C5A059]/40 bg-white p-8 shadow-[0_16px_44px_-16px_rgba(66,9,29,0.16)] space-y-5">
        <div className="text-center space-y-1">
          <h1 className="font-[family-name:var(--display)] text-3xl font-semibold text-[#42091D]">
            Forgot Password
          </h1>
          <p className="text-sm text-[#6a6168]">Enter your work email to receive a password reset link.</p>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {done ? (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 space-y-2">
            <p>If an account exists for <strong>{email}</strong>, a reset link has been generated.</p>
            {done.resetToken && (
              <p className="text-xs break-all">
                Dev reset link:{" "}
                <Link href={`/reset-password?token=${encodeURIComponent(done.resetToken)}`} className="underline font-semibold">
                  Reset Password Now
                </Link>
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor={`${uid}-email`} className="block text-xs font-semibold text-slate-700">
                Work Email
              </label>
              <input
                id={`${uid}-email`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#780B2C] py-2.5 text-sm font-semibold text-white hover:bg-[#5E0822] transition disabled:opacity-60"
            >
              {submitting ? "Sending..." : "Send Reset Link"}
            </button>
          </form>
        )}

        <p className="text-center text-xs text-[#6a6168]">
          Remembered your password?{" "}
          <Link href="/login" className="font-semibold text-[#780B2C] underline">
            Back to Login
          </Link>
        </p>
      </div>
    </div>
  );
}
