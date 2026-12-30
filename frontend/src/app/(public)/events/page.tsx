import type { Metadata } from "next";
import Link from "next/link";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "Event Types — NimantranAI",
  description: "NimantranAI supports Weddings, Corporate Conferences, and Spiritual Programmes on one configurable platform.",
};

export default function EventsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-10">
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          Built for Every Event Vertical
        </h1>
        <p className="text-lg text-[#3a2e26]/85">
          One shared platform with configurable event categories, functions, and guest workflows.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {SITE_CONTENT.eventTypes.map((et) => (
          <div key={et.id} className="rounded-2xl border border-[#c59d5f]/40 bg-white/90 p-6 space-y-4">
            <div>
              <h2 className="font-[family-name:var(--font-cinzel)] text-xl font-bold text-[#8c6239]">{et.title}</h2>
              <p className="text-sm italic text-[#8c6239]">{et.subtitle}</p>
            </div>
            <p className="text-base text-[#3a2e26]/85 leading-relaxed">{et.description}</p>
            <div>
              <h3 className="font-[family-name:var(--font-cinzel)] text-xs font-semibold uppercase tracking-wider text-[#8c6239] mb-2">
                Typical Functions &amp; Sessions
              </h3>
              <ul className="flex flex-wrap gap-2">
                {et.functions.map((fn) => (
                  <li key={fn} className="rounded-full border border-[#c59d5f]/40 bg-[#fcf9f2] px-3 py-1 text-xs">
                    {fn}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      <div className="text-center pt-4">
        <Link
          href="/signup"
          className="inline-block rounded-full bg-[#8c6239] px-7 py-3 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition"
        >
          Get Started
        </Link>
      </div>
    </div>
  );
}
