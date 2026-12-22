"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/context";
import { Sparkles, Shield, AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setIsLoading(true);

    try {
      await login(email, password);
      router.push("/dashboard");
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Authentication failed. Please check your credentials.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FBF7EF] px-4 py-12 text-[#252126]">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-8 text-center">
          <Link href="/" className="inline-block">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#780B2C] text-[#C5A059] ring-1 ring-[#C5A059]/40 shadow-md">
              <Sparkles className="h-6 w-6" />
            </div>
          </Link>
          <h1 className="font-[family-name:var(--display)] text-3xl font-semibold tracking-tight text-[#42091D]">
            NimantranAI
          </h1>
          <p className="mt-1 text-xs text-[#6a6168]">
            Event Invitation, RSVP & Reminder Automation Platform
          </p>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-[#C5A059]/40 bg-white p-8 shadow-[0_16px_44px_-16px_rgba(66,9,29,0.16)]">
          <div className="mb-6">
            <h2 className="text-base font-semibold text-[#252126]">Sign in to Organizer Dashboard</h2>
            <p className="mt-1 text-xs text-[#6a6168]">
              Access your events, WhatsApp campaigns, and live check-in gates.
            </p>
          </div>

          {errorMessage && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Input
                label="Work Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@organization.com"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider">
                  Password
                </label>
                <Link href="/forgot-password" className="text-xs font-medium text-[#780B2C] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm text-[#252126] focus:outline-none focus:ring-2 focus:ring-[#780B2C]"
              />
            </div>

            <Button type="submit" className="w-full mt-2" isLoading={isLoading}>
              Sign In to Operations <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-[#6a6168]">
            New to NimantranAI?{" "}
            <Link href="/signup" className="font-semibold text-[#780B2C] hover:underline">
              Create your account
            </Link>
          </p>
        </div>

        {/* Security Footer */}
        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-[#6a6168]">
          <Shield className="h-3.5 w-3.5 text-emerald-600" />
          <span>Tenant Isolated B2B Infrastructure • 256-bit TLS</span>
        </div>
      </div>
    </div>
  );
}
