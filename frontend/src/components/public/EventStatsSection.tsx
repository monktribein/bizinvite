"use client";

import React, { useEffect, useRef, useState } from "react";
import { Building2, CalendarHeart, Sparkles } from "lucide-react";
import { EVENT_STATS_CONFIG } from "@/content/site";

function StatIcon({ id }: { id: string }) {
  if (id === "corporate") return <Building2 className="h-6 w-6 text-[#5c1624]" aria-hidden="true" />;
  if (id === "spiritual") return <Sparkles className="h-6 w-6 text-[#5c1624]" aria-hidden="true" />;
  return <CalendarHeart className="h-6 w-6 text-[#5c1624]" aria-hidden="true" />;
}

export function EventStatsSection() {
  const shouldShow = process.env.NODE_ENV !== "production" || EVENT_STATS_CONFIG.verified;
  const totalCount = EVENT_STATS_CONFIG.items.reduce((sum, item) => sum + item.count, 0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const [hasAnimated, setHasAnimated] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(EVENT_STATS_CONFIG.items.map((item) => [item.id, 0]))
  );
  const [displayTotal, setDisplayTotal] = useState(0);

  useEffect(() => {
    if (!shouldShow || hasAnimated) return;
    const node = sectionRef.current;
    if (!node) return;

    const prefersReduced =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const showFinal = () => {
      setCounts(Object.fromEntries(EVENT_STATS_CONFIG.items.map((item) => [item.id, item.count])));
      setDisplayTotal(totalCount);
      setHasAnimated(true);
    };

    if (prefersReduced) {
      showFinal();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        setHasAnimated(true);

        const duration = 900;
        const start = performance.now();
        const tick = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          setCounts(
            Object.fromEntries(
              EVENT_STATS_CONFIG.items.map((item) => [item.id, Math.round(item.count * eased)])
            )
          );
          setDisplayTotal(Math.round(totalCount * eased));
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.25 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldShow, hasAnimated, totalCount]);

  if (!shouldShow) return null;

  return (
    <section
      ref={sectionRef}
      aria-labelledby="events-managed-heading"
      className="py-14 sm:py-16 border-b border-[#c59d5f]/25 bg-[#fffdf9]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <p className="font-[family-name:var(--font-cinzel)] text-xs tracking-[3px] text-[#8c6239] uppercase">
            ✦ {displayTotal}+ Total Celebrations &amp; Programmes ✦
          </p>
          <h2
            id="events-managed-heading"
            className="font-[family-name:var(--font-cinzel)] text-2xl sm:text-3xl font-bold text-[#5c1624]"
          >
            {EVENT_STATS_CONFIG.title}
          </h2>
          <p className="text-base text-[#262120]/80">{EVENT_STATS_CONFIG.subtitle}</p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {EVENT_STATS_CONFIG.items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#c59d5f]/40 bg-[#fcf9f2] p-6 text-center space-y-3 shadow-[var(--aamantra-shadow-card)]"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#c59d5f]/45 bg-white">
                <StatIcon id={item.id} />
              </div>
              <div className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#5c1624]">
                {counts[item.id] ?? 0}
                {item.suffix}
              </div>
              <h3 className="font-[family-name:var(--font-cinzel)] text-base font-bold text-[#262120]">
                {item.label}
              </h3>
              <p className="text-sm text-[#262120]/80">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
