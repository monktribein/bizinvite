import React from "react";
import { SITE_CONTENT } from "@/content/site";

export function SampleInvitationCard() {
  const card = SITE_CONTENT.sampleCard;
  return (
    <div className="mx-auto w-full max-w-[380px] rounded-2xl bg-[#1f1916] p-3.5 shadow-xl">
      <div className="rounded-xl bg-[#fcf9f2] p-2.5">
        <div
          className="rounded-lg border-2 border-[#c59d5f] px-5 py-7 text-center"
          style={{ background: "radial-gradient(circle at top, #fffdf9, #f7efe1)" }}
        >
          <div className="text-[#c59d5f] text-sm tracking-[6px] mb-2.5" aria-hidden="true">
            ✦ ❖ ✦
          </div>
          <p className="font-[family-name:var(--font-cinzel)] text-[10px] tracking-[2.5px] text-[#8c6239] uppercase mb-3">
            {card.mantra}
          </p>
          <p className="text-sm italic text-[#3a2e26] leading-snug mb-3">{card.familyLine}</p>
          <div className="font-[family-name:var(--font-great-vibes)] text-4xl text-[#8c6239] leading-tight my-2">
            {card.couple}
          </div>
          <div
            className="w-3/5 h-px mx-auto my-4"
            style={{ background: "linear-gradient(to right, transparent, #c59d5f, transparent)" }}
          />
          <div className="font-[family-name:var(--font-cinzel)] my-3">
            <div className="text-[11px] tracking-[2px] text-[#8c6239]">{card.day}</div>
            <div className="text-lg font-bold text-[#3a2e26] tracking-wide">{card.date}</div>
          </div>
          <div className="space-y-2 mt-4">
            {card.events.map((ev) => (
              <div key={ev.name} className="rounded-md border border-[#c59d5f]/40 bg-white/80 px-3 py-2">
                <div className="font-[family-name:var(--font-cinzel)] text-xs font-semibold text-[#8c6239] tracking-wider">
                  {ev.name}
                </div>
                <div className="text-xs text-[#3a2e26]">{ev.time}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 text-xs text-[#3a2e26]">
            <strong className="block font-[family-name:var(--font-cinzel)] text-[#8c6239]">{card.venueName}</strong>
            <span>{card.venueAddress}</span>
          </div>
          <p className="mt-4 text-xs italic text-[#8c6239]">{card.footer}</p>
        </div>
      </div>
    </div>
  );
}
