"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, PackageCheck, PlusCircle, Receipt, Wallet } from "lucide-react";
import { useEntitlements } from "@/hooks/useEntitlements";
import { billingPackageApi } from "@/lib/api/billing";
import { formatPaiseToInr } from "@/types/billing";

export default function CustomerBillingPage() {
  const { entitlements, loading } = useEntitlements();
  const [addOns, setAddOns] = useState<
    Array<{ id: string; code: string; name: string; addOnType: string; quantityGranted: number; pricePaise: number }>
  >([]);
  const [orders, setOrders] = useState<
    Array<{ id: string; orderNumber: string; orderType: string; status: string; totalPaise: number; createdAt: string }>
  >([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    Promise.all([billingPackageApi.listAddOns(), billingPackageApi.listOrders()])
      .then(([aRes, oRes]) => {
        if (aRes.data) setAddOns(aRes.data);
        if (oRes.data) setOrders(oRes.data);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, []);

  const handleBuyAddOn = async (addOnId: string) => {
    setMsg(null);
    try {
      await billingPackageApi.createOrder({ addOnId, quantity: 1, termsAccepted: true });
      setMsg("Add-on order created (PENDING_PAYMENT). Complete payment or request manual verification.");
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to create add-on order");
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Package &amp; Billing</h1>
          <p className="text-sm text-slate-600">View active entitlements, purchase add-ons, and track orders.</p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/dashboard/billing/wallet"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Wallet className="w-4 h-4" /> Credit Wallet
          </Link>
          <Link
            href="/pricing"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <CreditCard className="w-4 h-4" /> Compare Packages
          </Link>
        </div>
      </div>

      {msg && <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">{msg}</div>}

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <PackageCheck className="w-5 h-5 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900">
            {loading ? "Loading package..." : entitlements?.planName || "Active Plan"}
          </h2>
          {entitlements && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              {entitlements.status}
            </span>
          )}
        </div>
        {entitlements && (
          <div className="grid gap-4 sm:grid-cols-4 text-sm">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Guest Contacts</div>
              <div className="font-semibold text-slate-900">
                {entitlements.metrics.guestContactsConsumed} / {entitlements.maxGuests ?? "∞"}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Invited Individuals</div>
              <div className="font-semibold text-slate-900">{entitlements.metrics.totalInvitedIndividuals}</div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Max Functions</div>
              <div className="font-semibold text-slate-900">{entitlements.maxFunctions ?? "∞"}</div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Organizer Logins</div>
              <div className="font-semibold text-slate-900">{entitlements.maxOrganizerLogins ?? "∞"}</div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-indigo-600" /> Digital Add-ons
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {addOns.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-mono text-xs text-indigo-600 font-semibold">{a.code}</div>
                <div className="text-sm font-medium text-slate-900">{a.name}</div>
                <div className="text-xs text-slate-500">{formatPaiseToInr(a.pricePaise)} + GST</div>
              </div>
              <button
                onClick={() => handleBuyAddOn(a.id)}
                className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                Add
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-indigo-600" /> Order History
        </h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Order #</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Total (incl. GST)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No orders yet.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{o.orderNumber}</td>
                    <td className="px-4 py-2.5">{o.orderType}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatPaiseToInr(o.totalPaise)}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium">{o.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(o.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
