import type { Metadata } from "next";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "Features — NimantranAI",
  description: "Explore NimantranAI invitations, WhatsApp delivery, function-wise RSVP, reminders, logistics, QR passes, and reports.",
};

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-10">
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          Platform Features
        </h1>
        <p className="text-lg text-[#3a2e26]/85">
          Everything needed to invite guests, collect function-wise RSVPs, coordinate logistics, and welcome attendees.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {SITE_CONTENT.features.map((f) => (
          <div key={f.title} className="rounded-2xl border border-[#c59d5f]/40 bg-white/85 p-6 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-[family-name:var(--font-cinzel)] text-base font-bold text-[#3a2e26]">{f.title}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  f.status === "Coming soon"
                    ? "bg-amber-100 text-amber-900 border border-amber-300"
                    : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                }`}
              >
                {f.status}
              </span>
            </div>
            <p className="text-base text-[#3a2e26]/85 leading-relaxed">{f.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
