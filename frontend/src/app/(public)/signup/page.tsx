import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "Get Started — Aamantra™",
  description: "Self-serve signup coming soon for Aamantra™.",
};

export default async function SignupPlaceholderPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const { plan } = await searchParams;
  const matchedPlan = SITE_CONTENT.plans.find((p) => p.id === plan);

  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <div className="rounded-2xl border-2 border-[#c59d5f] bg-white/90 p-8 text-center space-y-4 shadow-sm">
        <p className="font-[family-name:var(--font-cinzel)] text-xs tracking-[3px] text-[#8c6239] uppercase">
          Aamantra™ Onboarding
        </p>
        <h1 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#3a2e26]">
          Signup Coming Soon
        </h1>
        {matchedPlan && (
          <p className="text-base text-[#8c6239] font-semibold">Selected Plan: {matchedPlan.name}</p>
        )}
        <p className="text-base text-[#3a2e26]/85 leading-relaxed">
          Public self-serve onboarding is launching shortly. Contact our team to activate your organization workspace, or log in if you already have an account.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/contact"
            className="rounded-full bg-[#8c6239] px-6 py-2.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition"
          >
            Contact Sales
          </Link>
          <Link
            href="/login"
            className="rounded-full border border-[#8c6239] px-6 py-2.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#8c6239] hover:bg-[#c59d5f]/10 transition"
          >
            Organizer Login
          </Link>
        </div>
      </div>
    </div>
  );
}
