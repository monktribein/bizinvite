"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth/context";
import { apiClient } from "@/lib/api/client";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { ContentLoader } from "@/components/ui/Loader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { formatPaiseToInr } from "@/types/billing";

type PlanState = "active" | "not_purchased" | "expired";

interface Customer {
  id: string;
  name: string;
  registeredAt: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerMobile: string | null;
  planState: PlanState;
  subscriptionStatus: string;
  subscriptionSource: string;
  periodStart: string | null;
  periodEnd: string | null;
  selectedPackageName: string | null;
  packageName: string | null;
  planPricePaise: number | null;
  totalPaidPaise: number;
  maxEvents: number | null;
  maxGuestContacts: number | null;
  availableCredits: number;
}

const TABS: Array<{ key: PlanState | "all"; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active plan" },
  { key: "not_purchased", label: "Not purchased" },
  { key: "expired", label: "Expired" },
];

const BADGE = {
  active: { variant: "success", label: "Active" },
  not_purchased: { variant: "warning", label: "Not purchased" },
  expired: { variant: "danger", label: "Expired" },
} as const;

const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export default function AdminCustomersPage() {
  const { user } = useAuth();
  const isPlatformAdmin = user?.role === "PLATFORM_SUPER_ADMIN";
  const [tab, setTab] = useState<PlanState | "all">("all");
  const [search, setSearch] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-customers"],
    enabled: isPlatformAdmin,
    queryFn: async () => (await apiClient.get<Customer[]>("/api/v1/billing/admin/organizations")).data ?? [],
  });

  if (!isPlatformAdmin) {
    return <p className="p-8 text-center text-sm text-slate-600">Only the platform owner can see this page.</p>;
  }
  if (isLoading) return <ContentLoader label="Loading customers..." />;
  if (error) {
    return <p role="alert" className="p-8 text-center text-sm text-rose-700">Could not load customers: {error.message}</p>;
  }

  const customers = data ?? [];
  const term = search.trim().toLowerCase();
  const rows = customers.filter(
    (c) =>
      (tab === "all" || c.planState === tab) &&
      (!term || [c.name, c.ownerName, c.ownerEmail, c.ownerMobile].some((v) => v?.toLowerCase().includes(term)))
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
        <p className="text-sm text-slate-600">Everyone who has registered, and their plan.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                tab === t.key ? "border-[#780B2C] bg-[#780B2C] text-white" : "border-[#d9cfc1] bg-white text-slate-700"
              }`}
            >
              {t.label} ({t.key === "all" ? customers.length : customers.filter((c) => c.planState === t.key).length})
            </button>
          ))}
        </div>
        <div className="w-full sm:w-72">
          <Input
            aria-label="Search customers"
            placeholder="Search name, email or mobile"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            {["Customer", "Contact", "Registered", "Status", "Plan", "Validity", "Limits", "Credits", "Total paid"].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c) => (
            <TableRow key={c.id}>
              <TableCell>
                <div className="font-semibold">{c.name}</div>
                <div className="text-slate-500">{c.ownerName ?? "—"}</div>
              </TableCell>
              <TableCell>
                <div>{c.ownerEmail ?? "—"}</div>
                <div className="text-slate-500">{c.ownerMobile ?? "No mobile"}</div>
              </TableCell>
              <TableCell className="whitespace-nowrap">{date(c.registeredAt)}</TableCell>
              <TableCell>
                <Badge variant={BADGE[c.planState].variant}>{BADGE[c.planState].label}</Badge>
              </TableCell>
              <TableCell>
                {c.packageName ? (
                  <>
                    <div>{c.packageName}</div>
                    <div className="text-slate-500">
                      {c.planPricePaise === null ? "" : formatPaiseToInr(c.planPricePaise)}
                      {c.subscriptionSource !== "paid_gateway" && " · granted / test"}
                    </div>
                  </>
                ) : c.selectedPackageName ? (
                  <span className="text-slate-500">Chose {c.selectedPackageName}, not bought</span>
                ) : (
                  "—"
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {c.periodEnd ? `${date(c.periodStart)} – ${date(c.periodEnd)}` : "—"}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {c.maxGuestContacts === null ? "—" : `${c.maxGuestContacts} guests · ${c.maxEvents} event(s)`}
              </TableCell>
              <TableCell>{c.availableCredits}</TableCell>
              <TableCell>{c.totalPaidPaise ? formatPaiseToInr(c.totalPaidPaise) : "₹0"}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={9} className="py-10 text-center text-slate-500">No customers found</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
