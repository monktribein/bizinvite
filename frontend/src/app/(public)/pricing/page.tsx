import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "Pricing — Aamantra™",
  description: "Placeholder pricing plans for Aamantra event invitations, RSVP, and guest communication.",
};

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-10">
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          Pricing Plans [PLACEHOLDER]
        </h1>
        <p className="text-lg text-[#3a2e26]/85">
          All plan names, prices, guest caps, and day limits below are placeholders and can be updated in one content file.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {SITE_CONTENT.plans.map((plan) => (
          <div
            key={plan.id}
            className={`flex flex-col rounded-2xl border p-6 space-y-5 ${
              plan.highlighted
                ? "border-2 border-[#8c6239] bg-white shadow-lg"
                : "border-[#c59d5f]/40 bg-white/85"
            }`}
          >
            <div className="space-y-1.5">
              {plan.badge && (
                <span className="inline-block rounded-full bg-[#f7efe1] border border-[#c59d5f]/50 px-3 py-0.5 text-xs font-semibold text-[#8c6239]">
                  {plan.badge}
                </span>
              )}
              <h2 className="font-[family-name:var(--font-cinzel)] text-lg font-bold text-[#3a2e26]">{plan.name}</h2>
              <div className="text-2xl font-bold text-[#8c6239]">{plan.priceLabel}</div>
              <p className="text-xs text-[#3a2e26]/70">{plan.billingNote}</p>
            </div>

            <div className="rounded-xl bg-[#fcf9f2] border border-[#c59d5f]/30 p-3 text-sm space-y-1">
              <div>{plan.guestLimit}</div>
              <div>{plan.eventDays}</div>
            </div>

            <p className="text-base text-[#3a2e26]/85">{plan.description}</p>

            <ul className="space-y-2 flex-1">
              {plan.features.map((feat) => (
                <li key={feat} className="flex items-start gap-2 text-sm text-[#3a2e26]">
                  <Check className="h-4 w-4 text-[#8c6239] shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            <Link
              href={`/signup?plan=${encodeURIComponent(plan.id)}`}
              className="block w-full rounded-full bg-[#8c6239] py-2.5 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition"
            >
              Get Started
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
