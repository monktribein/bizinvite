"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Download, ShieldAlert, ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { apiClient } from "@/lib/api/client";
import { formatPaiseToInr } from "@/types/billing";

interface CommercialReport {
  totalPackagePurchases: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  totalRevenuePaise: number;
  taxPaise: number;
  discountPaise: number;
  refundPaise: number;
  creditsAllocated: number;
  creditsConsumed: number;
  outstandingReservations: number;
  referralCommissionPayablePaise: number;
  openServiceRequests: number;
}

interface AdminOrgRow {
  id: string;
  name: string;
  slug: string;
  subscriptionStatus: string;
  subscriptionSource: string;
  packageCode: string | null;
  packageName: string | null;
  availableCredits: number;
  grantedFeatures: string[];
  revokedFeatures: string[];
}

export default function AdminCommercialDashboardPage() {
  const { user } = useAuth();
  const isPlatformAdmin = user?.role === "PLATFORM_SUPER_ADMIN";
  const [report, setReport] = useState<CommercialReport | null>(null);
  const [orgs, setOrgs] = useState<AdminOrgRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadAll = () => {
    if (!isPlatformAdmin) {
      setLoading(false);
      return;
    }
    Promise.all([
      apiClient.get<CommercialReport>("/api/v1/billing/admin/commercial-reports"),
      apiClient.get<AdminOrgRow[]>("/api/v1/billing/admin/organizations"),
    ])
      .then(([rRes, oRes]) => {
        if (rRes.data) setReport(rRes.data);
        if (oRes.data) setOrgs(oRes.data);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlatformAdmin]);

  const handleGrantTestPlan = async (orgId: string) => {
    setActionMsg(null);
    try {
      await apiClient.post(`/api/v1/billing/admin/organizations/${orgId}/grant-test-plan`, {
        packageCode: "WED-03",
        testCredits: 25,
        validityDays: 30,
      });
      setActionMsg("Activated WED-03 (Test Bypass) + 25 WhatsApp credits.");
      loadAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Failed to grant test plan");
    }
  };

  if (!isPlatformAdmin) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">Super Admin Access Required</h1>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
          <div className="flex items-center gap-3">
            <BarChart3 className="w-6 h-6 text-indigo-600" />
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Commercial Dashboard</h1>
              <p className="text-sm text-slate-600">Revenue, subscriptions, WhatsApp credits, and service requests.</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/admin/packages"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Packages
          </Link>
          <a
            href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/api/v1/billing/admin/commercial-reports/export`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4" /> Export CSV
          </a>
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
          {actionMsg}
        </div>
      )}

      {loading || !report ? (
        <div className="text-sm text-slate-500">{loading ? "Loading commercial metrics..." : "No data available."}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total Revenue (incl. GST)", value: formatPaiseToInr(report.totalRevenuePaise) },
              { label: "Active Subscriptions", value: report.activeSubscriptions },
              { label: "Package Purchases", value: report.totalPackagePurchases },
              { label: "Expired Subscriptions", value: report.expiredSubscriptions },
              { label: "Credits Allocated", value: report.creditsAllocated.toLocaleString("en-IN") },
              { label: "Credits Consumed", value: report.creditsConsumed.toLocaleString("en-IN") },
              { label: "Reserved Credits", value: report.outstandingReservations.toLocaleString("en-IN") },
              { label: "Open Service Requests", value: report.openServiceRequests },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">{kpi.value}</div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Organizer Subscriptions &amp; Test Bypass</h2>
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Package</th>
                  <th className="px-4 py-3">Status / Source</th>
                  <th className="px-4 py-3">Credits</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.map((org) => (
                  <tr key={org.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{org.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{org.packageCode || "None"}</td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                        {org.subscriptionStatus} ({org.subscriptionSource})
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{org.availableCredits}</td>
                    <td className="px-4 py-2.5">
                      {process.env.NODE_ENV !== "production" && (
                        <button
                          onClick={() => handleGrantTestPlan(org.id)}
                          className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Activate Test Plan (+25 Credits)
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
