import type { Metadata } from "next";
import { FaqAccordion } from "@/components/public/FaqAccordion";
import { SITE_CONTENT } from "@/content/site";

export const metadata: Metadata = {
  title: "FAQ — NimantranAI",
  description: "Frequently asked questions about NimantranAI invitations, WhatsApp delivery, function-wise RSVP, and logistics.",
};

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-8">
      <div className="text-center space-y-3">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          Frequently Asked Questions
        </h1>
        <p className="text-lg text-[#3a2e26]/85">Answers to common questions about hosting events on NimantranAI.</p>
      </div>
      <FaqAccordion items={SITE_CONTENT.faqs} />
    </div>
  );
}
