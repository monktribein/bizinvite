import type { Metadata } from "next";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "Privacy Policy — NimantranAI",
  description: "Placeholder Privacy Policy for NimantranAI.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <div>
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl font-bold text-[#8c6239]">
          {SITE_CONTENT.legal.privacyTitle}
        </h1>
        <p className="text-sm text-[#3a2e26]/70 mt-1">{SITE_CONTENT.legal.privacyUpdated}</p>
      </div>
      <div className="space-y-5">
        {SITE_CONTENT.legal.privacySections.map((sec) => (
          <section key={sec.heading} className="rounded-xl border border-[#c59d5f]/35 bg-white/85 p-5 space-y-2">
            <h2 className="font-[family-name:var(--font-cinzel)] text-base font-bold text-[#3a2e26]">{sec.heading}</h2>
            <p className="text-base text-[#3a2e26]/85 leading-relaxed">{sec.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
