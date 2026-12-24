"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CreditCard, PackageCheck, PlusCircle, Receipt, Wallet } from "lucide-react";
import { useEntitlements } from "@/hooks/useEntitlements";
import { billingPackageApi } from "@/lib/api/billing";
import { formatPaiseToInr } from "@/types/billing";

export default function CustomerBillingPage() {
  const { entitlements, loading } = useEntitlements();
  const [availableCredits, setAvailableCredits] = useState<number | null>(null);
  const [addOns, setAddOns] = useState<
    Array<{ id: string; code: string; name: string; addOnType: string; quantityGranted: number; pricePaise: number }>
  >([]);
  const [orders, setOrders] = useState<
    Array<{
      id: string;
      orderNumber: string;
      orderType: string;
      status: string;
      subtotalPaise?: number;
      gstPaise?: number;
      totalPaise: number;
      createdAt: string;
    }>
  >([]);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [activatingPlan, setActivatingPlan] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const isTestMode = process.env.NODE_ENV !== "production";

  const loadRazorpayScript = (): Promise<boolean> =>
    new Promise((resolve) => {
      if (typeof window === "undefined") return resolve(false);
      if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const load = () => {
    Promise.all([billingPackageApi.listAddOns(), billingPackageApi.listOrders(), billingPackageApi.getWallet()])
      .then(([aRes, oRes, wRes]) => {
        if (aRes.data) setAddOns(aRes.data);
        if (oRes.data) setOrders(oRes.data);
        if (wRes.data) setAvailableCredits(wRes.data.availableBalance);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, []);

  const handlePayOrder = async (localOrderId: string) => {
    setMsg(null);
    setPayingOrderId(localOrderId);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        setMsg("Could not load Razorpay Checkout. Check your internet connection.");
        return;
      }
      const res = await billingPackageApi.createRazorpayOrderForOrder(localOrderId);
      const orderData = res.data;
      if (!orderData) {
        setMsg("Could not create Razorpay payment order.");
        return;
      }
      const RazorpayCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
      const rzp = new RazorpayCtor({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "NimantranAI",
        description: `Order ${orderData.orderNumber}`,
        order_id: orderData.orderId,
        theme: { color: "#780B2C" },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await billingPackageApi.verifyRazorpayOrderPayment({
              ...response,
              localOrderId,
            });
            setMsg("Payment successful! Your credits / plan have been activated.");
            load();
          } catch (err) {
            setMsg(err instanceof Error ? err.message : "Payment verification failed");
          }
        },
      });
      rzp.open();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to start Razorpay checkout");
    } finally {
      setPayingOrderId(null);
    }
  };

  const handleCompleteTestOrder = async (localOrderId: string) => {
    setMsg(null);
    setPayingOrderId(localOrderId);
    try {
      await billingPackageApi.completeTestOrderPayment(localOrderId);
      setMsg("Test payment completed! Order marked PAID and credits/plan activated.");
      load();
      window.location.reload();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not complete test payment");
    } finally {
      setPayingOrderId(null);
    }
  };

  const handleCompleteTestActivation = async () => {
    setMsg(null);
    setActivatingPlan(true);
    try {
      await billingPackageApi.completeTestPlanActivation();
      setMsg("Plan activated for testing with features and credits!");
      load();
      window.location.reload();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not activate test plan");
    } finally {
      setActivatingPlan(false);
    }
  };

  const handleBuyAddOn = async (addOnId: string) => {
    setMsg(null);
    try {
      const res = await billingPackageApi.createOrder({ addOnId, quantity: 1, termsAccepted: true });
      load();
      if (res.data?.id) {
        await handlePayOrder(res.data.id);
      } else {
        setMsg("Order created. Click Pay with Razorpay in Order History.");
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to create add-on order");
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#780B2C] hover:underline mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#42091D]">My Package &amp; Billing</h1>
            <p className="text-sm text-[#6a6168]">View active entitlements, available credits, add-ons, and orders.</p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/dashboard/billing/wallet"
              className="inline-flex items-center gap-2 rounded-xl border border-[#d9cfc1] bg-white px-4 py-2 text-sm font-medium text-[#252126] hover:bg-[#FBF7EF]"
            >
              <Wallet className="w-4 h-4 text-[#780B2C]" /> Credit Wallet
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 rounded-xl bg-[#780B2C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#5E0822]"
            >
              <CreditCard className="w-4 h-4" /> Compare Packages
            </Link>
          </div>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-[#C5A059]/50 bg-[#FBF7EF] px-4 py-3 text-sm text-[#42091D]">{msg}</div>}

      <div className="rounded-2xl border border-[#e8dfd1] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-[#780B2C]" />
            <h2 className="text-base font-semibold text-[#252126]">
              {loading ? "Loading package..." : entitlements?.planName || "Active Plan"}
            </h2>
            {entitlements && (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                {entitlements.status}
              </span>
            )}
          </div>
          {isTestMode && entitlements && entitlements.status !== "active" && (
            <button
              onClick={handleCompleteTestActivation}
              disabled={activatingPlan}
              className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {activatingPlan ? "Activating..." : "Complete Payment (Test Mode)"}
            </button>
          )}
        </div>
        {entitlements && (
          <div className="grid gap-4 sm:grid-cols-5 text-sm">
            <div className="rounded-xl bg-[#FBF7EF] border border-[#e8dfd1] p-3">
              <div className="text-xs text-[#6a6168]">Available Credits</div>
              <div className="font-bold text-[#780B2C]">{availableCredits ?? 0}</div>
            </div>
            <div className="rounded-xl bg-[#FBF7EF]/60 p-3">
              <div className="text-xs text-[#6a6168]">Guest Contacts</div>
              <div className="font-semibold text-[#252126]">
                {entitlements.metrics.guestContactsConsumed} / {entitlements.maxGuests ?? "∞"}
              </div>
            </div>
            <div className="rounded-xl bg-[#FBF7EF]/60 p-3">
              <div className="text-xs text-[#6a6168]">Invited Individuals</div>
              <div className="font-semibold text-[#252126]">{entitlements.metrics.totalInvitedIndividuals}</div>
            </div>
            <div className="rounded-xl bg-[#FBF7EF]/60 p-3">
              <div className="text-xs text-[#6a6168]">Max Functions</div>
              <div className="font-semibold text-[#252126]">{entitlements.maxFunctions ?? "∞"}</div>
            </div>
            <div className="rounded-xl bg-[#FBF7EF]/60 p-3">
              <div className="text-xs text-[#6a6168]">Organizer Logins</div>
              <div className="font-semibold text-[#252126]">{entitlements.maxOrganizerLogins ?? "∞"}</div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-[#252126] flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-[#780B2C]" /> Digital Add-ons (Final Price with 18% GST)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {addOns.map((a) => {
            const gstPaise = Math.round(a.pricePaise * 0.18);
            const finalPaise = a.pricePaise + gstPaise;
            return (
              <div key={a.id} className="rounded-2xl border border-[#e8dfd1] bg-white p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-[#780B2C] font-semibold">{a.code}</div>
                  <div className="text-sm font-medium text-[#252126]">{a.name}</div>
                  <div className="text-xs text-[#6a6168]">
                    {formatPaiseToInr(a.pricePaise)} + {formatPaiseToInr(gstPaise)} GST ={" "}
                    <span className="font-semibold text-[#252126]">{formatPaiseToInr(finalPaise)}</span>
                  </div>
                </div>
                <button
                  onClick={() => handleBuyAddOn(a.id)}
                  className="rounded-xl bg-[#780B2C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5E0822] shrink-0"
                >
                  Buy &amp; Pay
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-[#252126] flex items-center gap-2">
          <Receipt className="w-4 h-4 text-[#780B2C]" /> Order History &amp; Razorpay Payment
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-[#e8dfd1] bg-white">
          <table className="min-w-full divide-y divide-[#f0e9dd] text-sm">
            <thead className="bg-[#FBF7EF] text-left text-xs font-semibold uppercase text-[#574f55]">
              <tr>
                <th className="px-4 py-3">Order #</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Price Breakdown</th>
                <th className="px-4 py-3">Final Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e9dd]">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-[#6a6168]">
                    No orders yet.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{o.orderNumber}</td>
                    <td className="px-4 py-2.5">{o.orderType}</td>
                    <td className="px-4 py-2.5 text-xs text-[#6a6168]">
                      {o.subtotalPaise !== undefined && o.gstPaise !== undefined
                        ? `${formatPaiseToInr(o.subtotalPaise)} + ${formatPaiseToInr(o.gstPaise)} GST`
                        : "Incl. 18% GST"}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#252126]">{formatPaiseToInr(o.totalPaise)}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          o.status === "PAID"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#6a6168]">{new Date(o.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-2.5 text-right">
                      {o.status === "PENDING_PAYMENT" ? (
                        <div className="inline-flex items-center gap-2">
                          {isTestMode && (
                            <button
                              onClick={() => handleCompleteTestOrder(o.id)}
                              disabled={payingOrderId === o.id}
                              className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {payingOrderId === o.id ? "Completing..." : "Complete Payment"}
                            </button>
                          )}
                          <button
                            onClick={() => handlePayOrder(o.id)}
                            disabled={payingOrderId === o.id}
                            className="rounded-xl bg-[#780B2C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5E0822] disabled:opacity-50"
                          >
                            {payingOrderId === o.id ? "Opening..." : "Pay with Razorpay"}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-emerald-700 font-medium">Paid</span>
                      )}
                    </td>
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
