"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { apiClient } from "@/lib/api/client";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { ContentLoader } from "@/components/ui/Loader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { formatPaiseToInr } from "@/types/billing";
import { CustomerActionModal, type CustomerAction } from "./CustomerActions";

type PlanState = "active" | "not_purchased" | "expired";

export interface Customer {
  id: string;
  orgStatus: "active" | "suspended";
  isPlatformAccount: boolean;
  packageId: string | null;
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

const TABS: Array<{ key: PlanState | "all" | "suspended"; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active plan" },
  { key: "not_purchased", label: "Not purchased" },
  { key: "expired", label: "Expired" },
  { key: "suspended", label: "Deactivated" },
];

const inTab = (c: Customer, tab: PlanState | "all" | "suspended") =>
  tab === "all" || (tab === "suspended" ? c.orgStatus === "suspended" : c.planState === tab);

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
  const [tab, setTab] = useState<PlanState | "all" | "suspended">("all");
  const [action, setAction] = useState<{ type: CustomerAction; customer: Customer } | null>(null);
  const [search, setSearch] = useState("");
  const { data, isLoading, error, refetch } = useQuery({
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
      inTab(c, tab) &&
      (!term || [c.name, c.ownerName, c.ownerEmail, c.ownerMobile].some((v) => v?.toLowerCase().includes(term)))
  );

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9cfc1] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#FBF7EF]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back
      </Link>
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
              {t.label} ({customers.filter((c) => inTab(c, t.key)).length})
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
            <TableHead className="sticky right-0 bg-[#FBF7EF]">Actions</TableHead>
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
                {c.orgStatus === "suspended" && (
                  <div className="mt-1">
                    <Badge variant="danger">Deactivated</Badge>
                  </div>
                )}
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
              <TableCell className="sticky right-0 bg-white shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]">
                {c.isPlatformAccount ? (
                  <span className="text-slate-500">Platform account</span>
                ) : (
                  <div className="grid w-36 grid-cols-2 gap-1">
                    {(
                      [
                        ["contact", "Contact"],
                        ["plan", "Plan"],
                        ["status", c.orgStatus === "suspended" ? "Activate" : "Deactivate"],
                        ["delete", "Delete"],
                      ] as const
                    ).map(([type, label]) => (
                      <button
                        key={type}
                        type="button"
                        aria-label={`${label}: ${c.name}`}
                        onClick={() => setAction({ type, customer: c })}
                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                          type === "delete"
                            ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                            : "border-[#d9cfc1] text-slate-700 hover:bg-[#FBF7EF]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={10} className="py-10 text-center text-slate-500">No customers found</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {action && (
        <CustomerActionModal
          key={`${action.type}-${action.customer.id}`}
          type={action.type}
          customer={action.customer}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            void refetch();
          }}
        />
      )}
    </div>
  );
}
