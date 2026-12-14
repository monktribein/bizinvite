"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { billingPackageApi } from "@/lib/api/billing";
import { formatPaiseToInr, type PackageCategory, type PublicPackage } from "@/types/billing";

export default function PricingPage() {
  const [categories, setCategories] = useState<PackageCategory[]>([]);
  const [activeCat, setActiveCat] = useState<string>("WED");
  const [packages, setPackages] = useState<PublicPackage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      try {
        const res = await billingPackageApi.listPublicCategories();
        const cats = res.data ?? [];
        if (!mounted) return;
        setCategories(cats);
        const firstCode = cats[0]?.code ?? "WED";
        setActiveCat((prev) => (cats.some((c: PackageCategory) => c.code === prev) ? prev : firstCode));
      } catch {
        // Ignore if backend unavailable
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    async function loadPkgs() {
      try {
        const res = await billingPackageApi.listPublicPackages(activeCat);
        if (mounted) setPackages(res.data ?? []);
      } catch {
        if (mounted) setPackages([]);
      }
    }
    void loadPkgs();
    return () => {
      mounted = false;
    };
  }, [activeCat]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-10">
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          Aamantra™ Packages
        </h1>
        <p className="text-lg text-[#3a2e26]/85">
          Choose a package tailored to your celebration. All prices are exclusive of applicable GST.
        </p>
      </div>

      {categories.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat.code}
              onClick={() => setActiveCat(cat.code)}
              className={`rounded-full px-5 py-2 text-xs font-[family-name:var(--font-cinzel)] font-semibold tracking-wider transition ${
                activeCat === cat.code
                  ? "bg-[#8c6239] text-white"
                  : "border border-[#c59d5f]/60 bg-white/80 text-[#3a2e26] hover:bg-[#f7efe1]"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="text-center text-sm text-[#3a2e26]/70 py-12">Loading packages...</div>
      ) : packages.length === 0 ? (
        <div className="text-center text-sm text-[#3a2e26]/70 py-12">
          No published packages found for this category yet.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className={`flex flex-col rounded-2xl border p-6 space-y-5 ${
                pkg.recommended
                  ? "border-2 border-[#8c6239] bg-white shadow-lg"
                  : "border-[#c59d5f]/40 bg-white/85"
              }`}
            >
              <div className="space-y-1.5">
                {pkg.recommended && (
                  <span className="inline-block rounded-full bg-[#f7efe1] border border-[#c59d5f]/50 px-3 py-0.5 text-xs font-semibold text-[#8c6239]">
                    Recommended
                  </span>
                )}
                <h2 className="font-[family-name:var(--font-cinzel)] text-lg font-bold text-[#3a2e26]">
                  {pkg.name}
                </h2>
                <div className="text-2xl font-bold text-[#8c6239]">
                  {formatPaiseToInr(pkg.version.sellingPricePaise)}
                </div>
                <p className="text-xs text-[#3a2e26]/70">
                  {pkg.version.billingType === "free" ? "Free" : "One-time"} • {pkg.version.validityValue}{" "}
                  {pkg.version.validityUnit} validity
                </p>
              </div>

              <div className="rounded-xl bg-[#fcf9f2] border border-[#c59d5f]/30 p-3 text-sm space-y-1">
                <div>
                  {pkg.version.limits.maxGuestContacts < 0
                    ? "Unlimited"
                    : pkg.version.limits.maxGuestContacts}{" "}
                  guest contacts
                </div>
                <div>{pkg.version.limits.includedWhatsAppCredits} WhatsApp credits</div>
                <div>
                  {pkg.version.limits.maxFunctions < 0 ? "Unlimited" : pkg.version.limits.maxFunctions}{" "}
                  function(s)
                </div>
              </div>

              {pkg.shortDescription && (
                <p className="text-sm text-[#3a2e26]/85">{pkg.shortDescription}</p>
              )}

              <ul className="space-y-2 flex-1">
                {pkg.features.slice(0, 8).map((feat) => (
                  <li key={feat.key} className="flex items-start gap-2 text-sm text-[#3a2e26]">
                    <Check className="h-4 w-4 text-[#8c6239] shrink-0 mt-0.5" />
                    <span>{feat.name}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={`/signup?plan=${encodeURIComponent(pkg.id)}`}
                className="block w-full rounded-full bg-[#8c6239] py-2.5 text-center font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] transition"
              >
                Get Started
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
