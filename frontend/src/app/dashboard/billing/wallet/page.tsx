"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Wallet, ArrowDownRight, ArrowUpRight, ArrowLeft } from "lucide-react";
import { billingPackageApi } from "@/lib/api/billing";

export default function CreditWalletPage() {
  const [wallet, setWallet] = useState<{
    includedCredits: number;
    purchasedCredits: number;
    promotionalCredits: number;
    reservedCredits: number;
    consumedCredits: number;
    availableBalance: number;
  } | null>(null);
  const [txs, setTxs] = useState<
    Array<{
      id: string;
      type: string;
      creditQuantity: number;
      previousBalance: number;
      updatedBalance: number;
      reference?: string;
      reason?: string;
      createdAt: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([billingPackageApi.getWallet(), billingPackageApi.getWalletTransactions()])
      .then(([wRes, tRes]) => {
        if (wRes.data) setWallet(wRes.data);
        if (tRes.data) setTxs(tRes.data);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="space-y-1">
        <Link
          href="/dashboard/billing"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Billing
        </Link>
        <div className="flex items-center gap-3">
          <Wallet className="w-6 h-6 text-indigo-600" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900">WhatsApp Credit Wallet</h1>
            <p className="text-sm text-slate-600">Auditable credit balance, reservations, and ledger history.</p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Loading wallet...</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            {[
              { label: "Available Balance", value: wallet?.availableBalance ?? 0 },
              { label: "Reserved (In Flight)", value: wallet?.reservedCredits ?? 0 },
              { label: "Consumed", value: wallet?.consumedCredits ?? 0 },
              { label: "Included + Purchased", value: (wallet?.includedCredits ?? 0) + (wallet?.purchasedCredits ?? 0) },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">{card.label}</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">{card.value.toLocaleString("en-IN")}</div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Change</th>
                  <th className="px-4 py-3">Balance</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {txs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      No credit transactions yet.
                    </td>
                  </tr>
                ) : (
                  txs.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-2.5 font-mono text-xs">{tx.type}</td>
                      <td className="px-4 py-2.5 font-semibold">
                        <span className={`inline-flex items-center gap-1 ${tx.creditQuantity >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {tx.creditQuantity >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                          {tx.creditQuantity >= 0 ? `+${tx.creditQuantity}` : tx.creditQuantity}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{tx.updatedBalance}</td>
                      <td className="px-4 py-2.5 text-slate-500">{tx.reason || tx.reference || "—"}</td>
                      <td className="px-4 py-2.5 text-slate-500 text-xs">{new Date(tx.createdAt).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
