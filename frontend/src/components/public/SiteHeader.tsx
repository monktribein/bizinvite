"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BellRing,
  Building2,
  CalendarHeart,
  Car,
  ChevronDown,
  Hotel,
  Languages,
  Mail,
  MapPin,
  Menu,
  MessageSquareCheck,
  Phone,
  QrCode,
  Sparkles,
  X,
} from "lucide-react";
import { SITE_CONTENT } from "@/content/site";
import { useAuth } from "@/lib/auth/context";

type NavHref = "/features" | "/events" | "/how-it-works" | "/pricing" | "/faq" | "/contact";

function getFeatureIcon(title: string) {
  const t = title.toLowerCase();
  if (t.includes("whatsapp")) return MessageSquareCheck;
  if (t.includes("rsvp")) return CalendarHeart;
  if (t.includes("accommodation")) return Hotel;
  if (t.includes("transport")) return Car;
  if (t.includes("qr")) return QrCode;
  if (t.includes("reminder")) return BellRing;
  if (t.includes("hindi") || t.includes("language")) return Languages;
  return Sparkles;
}

function getEventIcon(id: string) {
  if (id === "corporate") return Building2;
  if (id === "spiritual") return Sparkles;
  return CalendarHeart;
}

function NavCardContent({ href, onNavigate }: { href: NavHref; onNavigate: () => void }) {
  if (href === "/features") {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SITE_CONTENT.features.slice(0, 6).map((f) => {
          const Icon = getFeatureIcon(f.title);
          return (
            <Link
              key={f.title}
              href="/features"
              onClick={onNavigate}
              className="flex items-start gap-3 rounded-xl border border-[#c59d5f]/30 bg-[#fcf9f2] p-3 hover:border-[#5c1624]/40 hover:bg-white transition"
            >
              <Icon className="h-4 w-4 text-[#5c1624] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <div className="font-[family-name:var(--font-cinzel)] text-xs font-bold text-[#262120] truncate">
                  {f.title}
                </div>
                <p className="text-xs text-[#262120]/75 line-clamp-1">{f.description}</p>
              </div>
            </Link>
          );
        })}
      </div>
    );
  }

  if (href === "/events") {
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        {SITE_CONTENT.eventTypes.map((et) => {
          const Icon = getEventIcon(et.id);
          return (
            <Link
              key={et.id}
              href="/events"
              onClick={onNavigate}
              className="rounded-xl border border-[#c59d5f]/35 bg-[#fcf9f2] p-3.5 hover:border-[#5c1624]/40 hover:bg-white transition space-y-2"
            >
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 text-[#5c1624]" aria-hidden="true" />
                <span className="font-[family-name:var(--font-cinzel)] text-xs font-bold text-[#5c1624]">
                  {et.title}
                </span>
              </div>
              <p className="text-xs text-[#262120]/80 line-clamp-2">{et.subtitle}</p>
              <div className="flex flex-wrap gap-1">
                {et.functions.slice(0, 4).map((fn) => (
                  <span
                    key={fn}
                    className="rounded-full border border-[#c59d5f]/40 bg-white px-2 py-0.5 text-[10px] text-[#262120]"
                  >
                    {fn}
                  </span>
                ))}
              </div>
            </Link>
          );
        })}
      </div>
    );
  }

  if (href === "/how-it-works") {
    return (
      <div className="grid gap-2.5 sm:grid-cols-5">
        {SITE_CONTENT.howItWorks.map((step) => (
          <Link
            key={step.step}
            href="/how-it-works"
            onClick={onNavigate}
            className="rounded-xl border border-[#c59d5f]/30 bg-[#fcf9f2] p-3 hover:border-[#5c1624]/40 hover:bg-white transition space-y-1"
          >
            <div className="font-[family-name:var(--font-cinzel)] text-[10px] font-bold text-[#8c6239]">
              STEP {step.step}
            </div>
            <div className="font-[family-name:var(--font-cinzel)] text-xs font-bold text-[#262120]">
              {step.title}
            </div>
            <p className="text-[11px] text-[#262120]/75 line-clamp-2">{step.description}</p>
          </Link>
        ))}
      </div>
    );
  }

  if (href === "/pricing") {
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        {SITE_CONTENT.plans.map((plan) => (
          <Link
            key={plan.id}
            href="/pricing"
            onClick={onNavigate}
            className="rounded-xl border border-[#c59d5f]/40 bg-[#fcf9f2] p-3.5 hover:border-[#5c1624]/50 hover:bg-white transition space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-[family-name:var(--font-cinzel)] text-xs font-bold text-[#5c1624]">
                {plan.name}
              </span>
              <span className="text-sm font-bold text-[#262120]">{plan.priceLabel}</span>
            </div>
            <p className="text-[11px] text-[#8c6239]">{plan.guestLimit}</p>
            <ul className="space-y-0.5 text-[11px] text-[#262120]/80">
              {plan.features.slice(0, 2).map((feat) => (
                <li key={feat} className="truncate">
                  • {feat}
                </li>
              ))}
            </ul>
          </Link>
        ))}
      </div>
    );
  }

  if (href === "/faq") {
    return (
      <div className="space-y-3">
        <div className="grid gap-2.5 sm:grid-cols-2">
          {SITE_CONTENT.faqs.slice(0, 4).map((faq) => (
            <Link
              key={faq.question}
              href="/faq"
              onClick={onNavigate}
              className="rounded-xl border border-[#c59d5f]/30 bg-[#fcf9f2] p-3 hover:border-[#5c1624]/40 hover:bg-white transition"
            >
              <div className="font-[family-name:var(--font-cinzel)] text-xs font-semibold text-[#262120] line-clamp-2">
                {faq.question}
              </div>
            </Link>
          ))}
        </div>
        <div className="text-right">
          <Link
            href="/faq"
            onClick={onNavigate}
            className="font-[family-name:var(--font-cinzel)] text-xs font-semibold text-[#5c1624] underline hover:text-[#8c6239]"
          >
            View all →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#c59d5f]/35 bg-[#fcf9f2] p-4">
      <div className="space-y-1.5 text-xs text-[#262120]">
        <div className="flex items-center gap-2">
          <Mail className="h-3.5 w-3.5 text-[#5c1624]" aria-hidden="true" />
          <span>{SITE_CONTENT.contact.email}</span>
        </div>
        <div className="flex items-center gap-2">
          <Phone className="h-3.5 w-3.5 text-[#5c1624]" aria-hidden="true" />
          <span>{SITE_CONTENT.contact.phone}</span>
        </div>
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-[#5c1624]" aria-hidden="true" />
          <span>
            {SITE_CONTENT.contact.address} · {SITE_CONTENT.contact.hours}
          </span>
        </div>
      </div>
      <Link
        href="/contact"
        onClick={onNavigate}
        className="rounded-full bg-[#5c1624] px-5 py-2 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#3f0d18] transition"
      >
        Send Enquiry
      </Link>
    </div>
  );
}

export function SiteHeader() {
  const { isAuthenticated, isLoading } = useAuth();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [openCard, setOpenCard] = useState<NavHref | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => setOpenCard(null), 140);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenCard(null);
        setMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenCard(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      clearCloseTimer();
    };
  }, []);

  return (
    <header
      ref={headerRef}
      onMouseLeave={scheduleClose}
      className="sticky top-0 z-40 border-b border-[#c59d5f]/35 bg-[#fcf9f2]/95 backdrop-blur"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624] rounded-md px-1"
        >
          <span className="text-[#c59d5f] text-lg" aria-hidden="true">
            ✦
          </span>
          <span className="font-[family-name:var(--font-cinzel)] text-xl font-bold tracking-wider text-[#5c1624]">
            {SITE_CONTENT.brand.name}
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-5">
          {SITE_CONTENT.nav.map((item) => {
            const href = item.href as NavHref;
            const active = pathname === href;
            const isExpanded = openCard === href;
            return (
              <div
                key={href}
                onMouseEnter={() => {
                  clearCloseTimer();
                  setOpenCard(href);
                }}
              >
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  aria-expanded={isExpanded}
                  onFocus={() => {
                    clearCloseTimer();
                    setOpenCard(href);
                  }}
                  onClick={() => setOpenCard(null)}
                  className={`inline-flex items-center gap-1 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624] rounded px-1.5 py-1 ${
                    active
                      ? "text-[#5c1624] border-b-2 border-[#5c1624]"
                      : "text-[#262120] hover:text-[#5c1624]"
                  }`}
                >
                  <span>{item.label}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 text-[#8c6239] transition-transform duration-150 motion-reduce:transition-none ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </Link>
              </div>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {!isLoading && isAuthenticated ? (
            <Link
              href="/dashboard"
              className="rounded-full bg-[#5c1624] px-5 py-2 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#3f0d18] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full border border-[#c59d5f] px-4 py-1.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#5c1624] hover:bg-[#c59d5f]/15 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
              >
                Login
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#5c1624] px-5 py-2 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#3f0d18] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label="Toggle navigation menu"
          className="md:hidden rounded-lg border border-[#c59d5f]/60 p-2 text-[#5c1624] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5c1624]"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Desktop Hover Preview Card */}
      {openCard && (
        <div
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleClose}
          className="hidden md:block absolute left-0 right-0 top-full border-b border-[#c59d5f]/40 bg-white/98 backdrop-blur px-4 py-5 shadow-[var(--aamantra-shadow-popover)] animate-in fade-in slide-in-from-top-1 duration-150 motion-reduce:animate-none"
        >
          <div className="mx-auto max-w-6xl px-2">
            <NavCardContent href={openCard} onNavigate={() => setOpenCard(null)} />
          </div>
        </div>
      )}

      {/* Mobile Hamburger Menu with Tap-to-Expand Accordions */}
      {menuOpen && (
        <div className="md:hidden border-t border-[#c59d5f]/25 bg-[#fcf9f2] px-4 py-4 space-y-2 max-h-[80dvh] overflow-y-auto">
          <nav aria-label="Mobile navigation" className="space-y-2">
            {SITE_CONTENT.nav.map((item) => {
              const href = item.href as NavHref;
              return (
                <details key={href} className="group rounded-xl border border-[#c59d5f]/30 bg-white/85">
                  <summary className="flex list-none items-center justify-between px-3.5 py-2.5 text-sm font-semibold text-[#262120] cursor-pointer [&::-webkit-details-marker]:hidden">
                    <Link
                      href={href}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                      }}
                      className="text-[#5c1624] hover:underline"
                    >
                      {item.label}
                    </Link>
                    <ChevronDown className="h-4 w-4 text-[#8c6239] transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                  </summary>
                  <div className="border-t border-[#c59d5f]/20 p-3">
                    <NavCardContent href={href} onNavigate={() => setMenuOpen(false)} />
                  </div>
                </details>
              );
            })}
          </nav>
          <div className="flex flex-col gap-2 pt-3 border-t border-[#c59d5f]/25">
            {!isLoading && isAuthenticated ? (
              <Link
                href="/dashboard"
                onClick={() => setMenuOpen(false)}
                className="rounded-full bg-[#5c1624] px-5 py-2.5 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white"
              >
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-full border border-[#c59d5f] px-4 py-2 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#5c1624]"
                >
                  Login
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-full bg-[#5c1624] px-5 py-2.5 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
