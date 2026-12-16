import React from "react";
import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/content/site";

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  return (
    <div className="space-y-3">
      {items.map((item, idx) => (
        <details
          key={item.question}
          open={idx === 0}
          className="group rounded-xl border border-[#c59d5f]/40 bg-white/90 shadow-2xs"
        >
          <summary className="flex list-none items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239] [&::-webkit-details-marker]:hidden">
            <span className="font-[family-name:var(--font-cinzel)] text-sm sm:text-base font-semibold text-[#3a2e26]">
              {item.question}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[#8c6239] transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="border-t border-[#c59d5f]/20 px-5 py-3.5 text-base text-[#3a2e26]/90 leading-relaxed">
            {item.answer}
          </div>
        </details>
      ))}
    </div>
  );
}
