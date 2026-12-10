import React from "react";
import Link from "next/link";
import { SITE_CONTENT } from "@/content/site";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#c59d5f]/30 bg-[#1f1916] text-[#f7efe1]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <div className="font-[family-name:var(--font-cinzel)] text-lg font-bold tracking-wider text-[#c59d5f]">
              {SITE_CONTENT.brand.name}
            </div>
            <p className="text-sm text-[#f7efe1]/80 leading-relaxed">{SITE_CONTENT.brand.tagline}</p>
          </div>

          <div>
            <h3 className="font-[family-name:var(--font-cinzel)] text-xs font-semibold uppercase tracking-widest text-[#c59d5f] mb-3">
              Platform
            </h3>
            <ul className="space-y-2 text-sm">
              {SITE_CONTENT.nav.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-[#f7efe1]/85 hover:text-[#c59d5f] transition">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-[family-name:var(--font-cinzel)] text-xs font-semibold uppercase tracking-widest text-[#c59d5f] mb-3">
              Legal
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/privacy" className="text-[#f7efe1]/85 hover:text-[#c59d5f] transition">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="text-[#f7efe1]/85 hover:text-[#c59d5f] transition">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/login" className="text-[#f7efe1]/85 hover:text-[#c59d5f] transition">
                  Organizer Login
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-[family-name:var(--font-cinzel)] text-xs font-semibold uppercase tracking-widest text-[#c59d5f] mb-3">
              Contact
            </h3>
            <ul className="space-y-2 text-sm text-[#f7efe1]/80">
              <li>{SITE_CONTENT.contact.email}</li>
              <li>{SITE_CONTENT.contact.phone}</li>
              <li>{SITE_CONTENT.contact.address}</li>
              <li>{SITE_CONTENT.contact.hours}</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-[#c59d5f]/20 pt-6 text-center text-xs text-[#f7efe1]/65">
          {SITE_CONTENT.brand.copyright}
        </div>
      </div>
    </footer>
  );
}
