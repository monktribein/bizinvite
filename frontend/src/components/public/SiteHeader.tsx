"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { SITE_CONTENT } from "@/content/site";
import { useAuth } from "@/lib/auth/context";

export function SiteHeader() {
  const { isAuthenticated, isLoading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#c59d5f]/30 bg-[#fcf9f2]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239] rounded-md px-1"
        >
          <span className="text-[#c59d5f] text-lg" aria-hidden="true">✦</span>
          <span className="font-[family-name:var(--font-cinzel)] text-xl font-bold tracking-wider text-[#8c6239]">
            {SITE_CONTENT.brand.name}
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {SITE_CONTENT.nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-base font-medium text-[#3a2e26] hover:text-[#8c6239] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239] rounded px-1"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {!isLoading && isAuthenticated ? (
            <Link
              href="/dashboard"
              className="rounded-full bg-[#8c6239] px-5 py-2 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full border border-[#c59d5f] px-4 py-1.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#8c6239] hover:bg-[#c59d5f]/10 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
              >
                Login
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#8c6239] px-5 py-2 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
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
          className="md:hidden rounded-lg border border-[#c59d5f]/50 p-2 text-[#8c6239] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8c6239]"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-[#c59d5f]/25 bg-[#fcf9f2] px-4 py-4 space-y-3">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
            {SITE_CONTENT.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-base font-medium text-[#3a2e26] hover:bg-[#c59d5f]/10"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex flex-col gap-2 pt-2 border-t border-[#c59d5f]/20">
            {!isLoading && isAuthenticated ? (
              <Link
                href="/dashboard"
                onClick={() => setMenuOpen(false)}
                className="rounded-full bg-[#8c6239] px-5 py-2.5 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white"
              >
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-full border border-[#c59d5f] px-4 py-2 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-[#8c6239]"
                >
                  Login
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-full bg-[#8c6239] px-5 py-2.5 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white"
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
