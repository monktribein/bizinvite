"use client";

import React, { Suspense, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api/client";

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const uid = useId();
  const [token, setToken] = useState(searchParams.get("token") ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.post("/api/v1/auth/reset-password", { token, newPassword });
      router.push("/login?reset=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fcf9f2] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#c59d5f]/50 bg-white p-8 shadow-sm space-y-5">
        <div className="text-center space-y-1">
          <h1 className="font-[family-name:var(--font-cinzel)] text-2xl font-bold text-[#5c1624]">
            Reset Password
          </h1>
          <p className="text-sm text-slate-600">Choose a new password for your account.</p>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!searchParams.get("token") && (
            <div className="space-y-1">
              <label htmlFor={`${uid}-token`} className="block text-xs font-semibold text-slate-700">
                Reset Token
              </label>
              <input
                id={`${uid}-token`}
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
          )}
          <div className="space-y-1">
            <label htmlFor={`${uid}-pw`} className="block text-xs font-semibold text-slate-700">
              New Password
            </label>
            <input
              id={`${uid}-pw`}
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#5c1624] py-2.5 text-sm font-semibold text-white hover:bg-[#3f0d18] transition disabled:opacity-60"
          >
            {submitting ? "Updating..." : "Update Password"}
          </button>
        </form>

        <p className="text-center text-xs text-slate-600">
          <Link href="/login" className="font-semibold text-[#5c1624] underline">
            Back to Login
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-sm">Loading...</div>}>
      <ResetPasswordInner />
    </Suspense>
  );
}
