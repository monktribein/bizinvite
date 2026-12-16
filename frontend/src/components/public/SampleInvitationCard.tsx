"use client";

import React, { useState } from "react";
import { SITE_CONTENT } from "@/content/site";

type VerticalKey = "wedding" | "celebration" | "spiritual";

const CARD_VARIANTS: Record<
  VerticalKey,
  {
    label: string;
    mantra: string;
    familyLine: string;
    title: string;
    day: string;
    date: string;
    events: Array<{ name: string; time: string }>;
    venueName: string;
    venueAddress: string;
    footer: string;
  }
> = {
  wedding: {
    label: "Wedding",
    ...SITE_CONTENT.sampleCard,
    title: SITE_CONTENT.sampleCard.couple,
  },
  celebration: {
    label: "Celebration",
    mantra: "|| Shubh Aamantran ||",
    familyLine: "Join us for an evening of joy, music & dinner celebrating",
    title: "25th Anniversary",
    day: "SATURDAY",
    date: "14 NOVEMBER 2026",
    events: [
      { name: "Cocktail & Welcome", time: "7:00 PM Onwards" },
      { name: "Gala Dinner & Toast", time: "8:30 PM Onwards" },
    ],
    venueName: "Taj Vivanta Lawn",
    venueAddress: "Gomti Nagar, Lucknow",
    footer: "Your warm presence makes the evening unforgettable.",
  },
  spiritual: {
    label: "Spiritual",
    mantra: "|| Om Namo Bhagavate ||",
    familyLine: "With devotion & reverence, you are cordially invited to",
    title: "Shrimad Bhagwat Katha",
    day: "FRIDAY — THURSDAY",
    date: "04 – 10 DECEMBER 2026",
    events: [
      { name: "Morning Kalash Yatra", time: "8:00 AM Onwards" },
      { name: "Daily Katha & Aarti", time: "4:00 PM Onwards" },
    ],
    venueName: "Shri Vrindavan Dham Mandap",
    venueAddress: "Civil Lines, Jaipur",
    footer: "Prasad will be served daily after Sandhya Aarti.",
  },
};

export function SampleInvitationCard() {
  const [vertical, setVertical] = useState<VerticalKey>("wedding");
  const card = CARD_VARIANTS[vertical];

  return (
    <div className="mx-auto w-full max-w-[400px] space-y-4">
      <div className="flex justify-center gap-2" role="group" aria-label="Invitation card vertical preview">
        {(Object.keys(CARD_VARIANTS) as VerticalKey[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={vertical === key}
            onClick={() => setVertical(key)}
            className={`rounded-full px-4 py-1.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239] ${
              vertical === key
                ? "bg-[#8c6239] text-white shadow-xs"
                : "border border-[#c59d5f]/60 bg-white text-[#8c6239] hover:bg-[#f7efe1]"
            }`}
          >
            {CARD_VARIANTS[key].label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-[#1f1916] p-3.5 shadow-xl">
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
              {card.title}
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
    </div>
  );
}
