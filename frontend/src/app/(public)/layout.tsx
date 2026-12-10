import React from "react";
import { SiteFooter } from "@/components/public/SiteFooter";
import { SiteHeader } from "@/components/public/SiteHeader";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="min-h-screen flex flex-col bg-[#fcf9f2] text-[#3a2e26]"
      style={
        {
          "--font-cinzel": "'Cinzel', Georgia, serif",
          "--font-cormorant": "'Cormorant Garamond', Georgia, serif",
          "--font-great-vibes": "'Great Vibes', cursive",
          fontFamily: "var(--font-cormorant)",
        } as React.CSSProperties
      }
    >
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
