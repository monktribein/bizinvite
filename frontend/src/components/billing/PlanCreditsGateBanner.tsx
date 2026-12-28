"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight } from "lucide-react";
import { useEntitlements } from "@/hooks/useEntitlements";
import { billingPackageApi } from "@/lib/api/billing";

export function PlanCreditsGateBanner({ actionLabel }: { actionLabel: string }) {
  const { entitlements, loading } = useEntitlements();
  const [availableCredits, setAvailableCredits] = useState<number | null>(null);

  useEffect(() => {
    billingPackageApi
      .getWallet()
      .then((res) => {
        if (res.data) setAvailableCredits(res.data.availableBalance);
      })
      .catch(() => setAvailableCredits(0));
  }, []);

  if (loading || availableCredits === null) return null;

  const missingPlan = !entitlements?.isActive;
  const missingCredits = availableCredits <= 0;
  if (!missingPlan && !missingCredits) return null;

  return (
    <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 text-xs text-amber-950">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            {missingPlan
              ? `Active plan required before ${actionLabel}`
              : `Credits required before ${actionLabel}`}
          </p>
          <p className="text-amber-800 mt-0.5">
            {missingPlan
              ? "Your organization is not enrolled in an active plan yet (or payment is pending). Buy or activate a plan first."
              : "Your available credit balance is 0. Please purchase a plan or add-on credits to continue."}
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/billing"
        className="inline-flex items-center gap-1 rounded-xl bg-[#780B2C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5E0822]"
      >
        Buy Plan / Add Credits <ArrowUpRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
