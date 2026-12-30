import type { Metadata } from "next";
import Link from "next/link";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "How It Works — NimantranAI",
  description: "Five simple steps from creating your event to tracking function-wise RSVPs and attendance.",
};

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-10">
      <div className="text-center space-y-3">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          How NimantranAI Works
        </h1>
        <p className="text-lg text-[#3a2e26]/85">From event setup to welcoming your guests in five clear steps.</p>
      </div>

      <ol className="space-y-4">
        {SITE_CONTENT.howItWorks.map((item) => (
          <li
            key={item.step}
            className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl border border-[#c59d5f]/40 bg-white/85 p-6"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#8c6239] font-[family-name:var(--font-cinzel)] text-sm font-bold text-white">
              {item.step}
            </div>
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-cinzel)] text-lg font-bold text-[#3a2e26]">{item.title}</h2>
              <p className="text-base text-[#3a2e26]/85">{item.description}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="text-center">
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
