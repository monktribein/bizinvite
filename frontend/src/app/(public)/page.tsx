import type { Metadata } from "next";
import Link from "next/link";
import { EventStatsSection } from "@/components/public/EventStatsSection";
import { FaqAccordion } from "@/components/public/FaqAccordion";
import { SampleInvitationCard } from "@/components/public/SampleInvitationCard";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "Aamantra™ — Royal Digital Invitations & Event Guest Concierge",
  description: SITE_CONTENT.hero.subheadline,
  openGraph: {
    title: "Aamantra™ — Royal Digital Invitations & Event Guest Concierge",
    description: SITE_CONTENT.hero.subheadline,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Aamantra™ — Royal Digital Invitations & Event Guest Concierge",
    description: SITE_CONTENT.hero.subheadline,
  },
};

export default function HomePage() {
  return (
    <div>
      {/* Hero */}
      <section className="border-b border-[#c59d5f]/30 bg-gradient-to-b from-[#fffdf9] via-[#fcf9f2] to-[#f7efe1] py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 text-center space-y-6">
          <p className="font-[family-name:var(--font-cinzel)] text-xs sm:text-sm tracking-[3px] text-[#8c6239] uppercase">
            ✦ {SITE_CONTENT.hero.eyebrow} ✦
          </p>
          <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-5xl font-bold text-[#5c1624] leading-tight max-w-4xl mx-auto">
            {SITE_CONTENT.hero.headline}
          </h1>
          <p className="text-lg sm:text-xl text-[#262120]/85 max-w-2xl mx-auto leading-relaxed">
            {SITE_CONTENT.hero.subheadline}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              href={SITE_CONTENT.hero.primaryCta.href}
              className="rounded-full bg-[#5c1624] px-7 py-3 font-[family-name:var(--font-cinzel)] text-xs sm:text-sm font-semibold tracking-wider text-white hover:bg-[#3f0d18] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
            >
              {SITE_CONTENT.hero.primaryCta.label}
            </Link>
            <Link
              href={SITE_CONTENT.hero.secondaryCta.href}
              className="rounded-full border border-[#5c1624] px-7 py-3 font-[family-name:var(--font-cinzel)] text-xs sm:text-sm font-semibold tracking-wider text-[#5c1624] hover:bg-[#5c1624]/10 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
            >
              {SITE_CONTENT.hero.secondaryCta.label}
            </Link>
          </div>
          <div className="pt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs font-[family-name:var(--font-cinzel)] tracking-wider text-[#8c6239] uppercase">
            <span>✦ Official WhatsApp Cloud API</span>
            <span>✦ Function-wise RSVP</span>
            <span>✦ QR Gate Passes</span>
            <span>✦ Hindi &amp; English</span>
          </div>
        </div>
      </section>

      {/* Events We Have Managed (visible in dev, hidden in prod until verified) */}
      <EventStatsSection />

      {/* How it works strip */}
      <section className="py-14 sm:py-16 border-b border-[#c59d5f]/20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center mb-10">
            <h2 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#8c6239]">
              How Aamantra Works
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {SITE_CONTENT.howItWorks.map((item) => (
              <div key={item.step} className="rounded-xl border border-[#c59d5f]/35 bg-white/80 p-4 space-y-1.5">
                <span className="font-[family-name:var(--font-cinzel)] text-xs font-bold text-[#c59d5f]">
                  STEP {item.step}
                </span>
                <h3 className="font-[family-name:var(--font-cinzel)] text-sm font-bold text-[#3a2e26]">{item.title}</h3>
                <p className="text-sm text-[#3a2e26]/80 leading-snug">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Event Types */}
      <section className="py-14 sm:py-16 bg-[#fffdf9] border-b border-[#c59d5f]/20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center mb-10 space-y-2">
            <h2 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#8c6239]">
              One Platform, Three Event Verticals
            </h2>
            <p className="text-base sm:text-lg text-[#3a2e26]/80">
              Configurable functions, schedules, and guest workflows for every celebration or gathering.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {SITE_CONTENT.eventTypes.map((et) => (
              <div key={et.id} className="rounded-2xl border border-[#c59d5f]/40 bg-[#fcf9f2] p-6 space-y-3">
                <h3 className="font-[family-name:var(--font-cinzel)] text-lg font-bold text-[#8c6239]">{et.title}</h3>
                <p className="text-sm italic text-[#8c6239]">{et.subtitle}</p>
                <p className="text-base text-[#3a2e26]/85 leading-relaxed">{et.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {et.functions.map((fn) => (
                    <span
                      key={fn}
                      className="rounded-full border border-[#c59d5f]/40 bg-white px-2.5 py-0.5 text-xs text-[#3a2e26]"
                    >
                      {fn}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Sample Invitation Card + Feature Highlights */}
      <section className="py-14 sm:py-16 border-b border-[#c59d5f]/20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 grid gap-10 lg:grid-cols-2 items-center">
          <div className="space-y-5">
            <h2 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#8c6239]">
              Royal Digital Invitations &amp; Guest Services
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {SITE_CONTENT.features.slice(0, 6).map((f) => (
                <div key={f.title} className="rounded-xl border border-[#c59d5f]/30 bg-white/80 p-4 space-y-1">
                  <h3 className="font-[family-name:var(--font-cinzel)] text-sm font-bold text-[#3a2e26]">{f.title}</h3>
                  <p className="text-sm text-[#3a2e26]/80 leading-snug">{f.description}</p>
                </div>
              ))}
            </div>
            <div>
              <Link
                href="/features"
                className="inline-block font-[family-name:var(--font-cinzel)] text-xs font-semibold uppercase tracking-wider text-[#8c6239] underline hover:text-[#c59d5f]"
              >
                Explore all features →
              </Link>
            </div>
          </div>
          <div>
            <SampleInvitationCard />
          </div>
        </div>
      </section>

      {/* Pricing Teaser */}
      <section className="py-14 sm:py-16 bg-[#3f0d18] text-[#f7efe1]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 text-center space-y-6">
          <h2 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#c59d5f]">
            Flexible Plans for Every Event Scale
          </h2>
          <p className="text-base sm:text-lg text-[#f7efe1]/85 max-w-2xl mx-auto">
            Transparent guest capacities, multi-function support, and instant digital add-ons for every celebration.
          </p>
          <div className="grid gap-6 md:grid-cols-3 text-left pt-2">
            {SITE_CONTENT.plans.map((plan) => (
              <div
                key={plan.id}
                className={`rounded-2xl border p-6 space-y-3 ${
                  plan.highlighted ? "border-[#c59d5f] bg-[#5c1624]" : "border-[#c59d5f]/35 bg-[#4a111e]"
                }`}
              >
                <div className="font-[family-name:var(--font-cinzel)] text-base font-bold text-[#c59d5f]">{plan.name}</div>
                <div className="text-2xl font-bold text-white">{plan.priceLabel}</div>
                <div className="text-xs text-[#f7efe1]/75">
                  {plan.guestLimit} · {plan.eventDays}
                </div>
                <Link
                  href="/pricing"
                  className="inline-block mt-2 rounded-full bg-[#c59d5f] px-5 py-2 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#262120] hover:bg-[#f7efe1] transition"
                >
                  Explore Package
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Teaser */}
      <section className="py-14 sm:py-16 border-b border-[#c59d5f]/20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 space-y-6">
          <h2 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-center text-[#8c6239]">
            Frequently Asked Questions
          </h2>
          <FaqAccordion items={SITE_CONTENT.faqs.slice(0, 4)} />
          <div className="text-center">
            <Link
              href="/faq"
              className="font-[family-name:var(--font-cinzel)] text-xs font-semibold uppercase tracking-wider text-[#8c6239] underline"
            >
              View all FAQs →
            </Link>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-14 sm:py-16 bg-gradient-to-b from-[#f7efe1] to-[#fcf9f2] text-center">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 space-y-4">
          <h2 className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#3a2e26]">
            Ready to Host with Grace &amp; Precision?
          </h2>
          <p className="text-base sm:text-lg text-[#3a2e26]/80">
            Start organizing your Wedding, Corporate Conference, or Spiritual Programme on Aamantra™.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Link
              href="/signup"
              className="rounded-full bg-[#8c6239] px-7 py-3 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition"
            >
              Get Started
            </Link>
            <Link
              href="/contact"
              className="rounded-full border border-[#8c6239] px-7 py-3 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#8c6239] hover:bg-[#c59d5f]/10 transition"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
