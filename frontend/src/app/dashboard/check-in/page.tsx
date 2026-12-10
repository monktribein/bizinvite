"use client";

import React, { useRef, useState } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { QrScanner } from "@/components/check-in/QrScanner";
import { useCheckIn } from "@/hooks/useCheckIn";
import { useEventDetail } from "@/hooks/useEvents";
import { useGuests } from "@/hooks/useGuests";
import { useAuth } from "@/lib/auth/context";
import { isMockEnabled } from "@/services/config";
import { CheckInRecord, CheckInResponse, ManualOverrideReason, SendOtpResponse } from "@/types/checkin";
import { Guest } from "@/types/guest";
import { Card, CardHeader, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { formatDate } from "@/lib/utils/formatters";
import {
  ScanLine,
  Search,
  CheckCircle,
  AlertTriangle,
  ShieldAlert,
  Keyboard,
  KeyRound,
  UserCheck,
  ArrowLeft,
  Lock,
} from "lucide-react";

function gateIdFromName(name: string): string {
  const base = name.replace(/\(.*?\)/g, "").trim().toLowerCase();
  return base.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

const DEFAULT_GATES = ["Main Gate"];

const OVERRIDE_REASONS: Array<{ value: ManualOverrideReason; label: string }> = [
  { value: "qr_missing", label: "QR pass missing / not received" },
  { value: "no_phone_access", label: "Guest has no phone access" },
  { value: "wrong_number", label: "Wrong mobile number on file" },
  { value: "other", label: "Other (specify below)" },
];

function scanFailure(err: unknown): CheckInResponse {
  return {
    success: false,
    isDuplicate: false,
    message: err instanceof Error ? err.message : "Could not verify the pass. Check the connection and try again.",
  };
}

function RecentScanIcon({ status }: { status: CheckInRecord["status"] }) {
  const style =
    status === "admitted"
      ? "bg-emerald-100 text-emerald-800"
      : status === "duplicate_warning"
      ? "bg-amber-100 text-amber-800"
      : "bg-rose-100 text-rose-800";
  return (
    <div className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 font-bold text-[10px] ${style}`}>
      {status === "admitted" ? "✓" : status === "duplicate_warning" ? "!" : "✕"}
    </div>
  );
}

export default function CheckInPage() {
  const { currentEventId, can } = useAuth();
  const canCheckIn = can("checkin:perform");
  const { summary, scanQR, isScanning, sendOtp, isSendingOtp, verifyOtp, isVerifyingOtp, manualCheckIn, isManualCheckingIn } =
    useCheckIn(currentEventId);
  const { guests } = useGuests(currentEventId);
  const { data: event } = useEventDetail(currentEventId);

  const gateNames = event?.checkInConfig?.activeGates?.length ? event.checkInConfig.activeGates : DEFAULT_GATES;
  const gates = gateNames.map((name) => ({ id: gateIdFromName(name) || name, name }));
  const [chosenGate, setChosenGate] = useState("");
  const selectedGate = gates.some((g) => g.id === chosenGate) ? chosenGate : gates[0].id;
  const [selectedFunctionId, setSelectedFunctionId] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("Gate Tablet");

  // Main mode: "scanner" vs "fallback" ("Can't scan?")
  const [mode, setMode] = useState<"scanner" | "fallback">("scanner");
  const [fallbackStep, setFallbackStep] = useState<"search" | "otp" | "manual">("search");

  // QR scanner & typed pass code
  const [qrInput, setQrInput] = useState("");
  const [paxCount, setPaxCount] = useState(1);
  const [lastResult, setLastResult] = useState<CheckInResponse | null>(null);
  const verifyingRef = useRef(false);
  const [isVerifying, setIsVerifying] = useState(false);

  // Fallback: Guest search, OTP, Manual Override
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGuest, setSelectedGuest] = useState<Guest | null>(null);
  const [otpResult, setOtpResult] = useState<SendOtpResponse | null>(null);
  const [otpOffered, setOtpOffered] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpPaxCount, setOtpPaxCount] = useState(1);

  const [overrideReason, setOverrideReason] = useState<ManualOverrideReason>("qr_missing");
  const [overrideDetails, setOverrideDetails] = useState("");
  const [manualPaxCount, setManualPaxCount] = useState(1);
  const [allowDuplicateOverride, setAllowDuplicateOverride] = useState(false);
  const [approverEmail, setApproverEmail] = useState("");
  const [approverPassword, setApproverPassword] = useState("");
  const [fallbackError, setFallbackError] = useState("");

  if (!canCheckIn) {
    return (
      <DashboardShell>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-900">
          You do not have permission (<code className="font-mono">checkin:perform</code>) to operate gate check-in.
        </div>
      </DashboardShell>
    );
  }

  const sessions = event?.sessions ?? [];
  const approvalEnabled = event?.checkInConfig?.manualApprovalEnabled !== false;
  const approvalThreshold = event?.checkInConfig?.manualApprovalPartyThreshold ?? 4;
  const needsSupervisorApproval =
    (approvalEnabled && manualPaxCount > approvalThreshold) ||
    (selectedGuest ? manualPaxCount > selectedGuest.allowedCompanions + 1 : false) ||
    allowDuplicateOverride;

  const matchedGuests = searchQuery.trim()
    ? guests.filter(
        (g) =>
          g.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          g.mobile.includes(searchQuery.trim())
      )
    : guests.slice(0, 10);

  const openFallback = () => {
    setMode("fallback");
    setFallbackStep("search");
    setFallbackError("");
  };

  const selectGuestForFallback = (g: Guest) => {
    setSelectedGuest(g);
    setFallbackStep("otp");
    setOtpResult(null);
    setOtpOffered(false);
    setOtpCode("");
    setOtpPaxCount(1);
    setManualPaxCount(1);
    setAllowDuplicateOverride(false);
    setFallbackError("");
  };

  const verify = async (qrData: string) => {
    if (verifyingRef.current) return;
    verifyingRef.current = true;
    setIsVerifying(true);
    try {
      setLastResult(
        await scanQR({
          qrData,
          gateId: selectedGate,
          paxCount,
          functionId: selectedFunctionId || undefined,
          deviceLabel: deviceLabel.trim() || undefined,
        })
      );
      setPaxCount(1);
    } catch (err) {
      setLastResult(scanFailure(err));
    } finally {
      verifyingRef.current = false;
      setIsVerifying(false);
    }
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrInput.trim()) return;
    await verify(qrInput.trim());
    setQrInput("");
  };

  const handleSendOtp = async () => {
    if (!selectedGuest || !currentEventId) return;
    setFallbackError("");
    setOtpOffered(true);
    try {
      const res = await sendOtp({
        eventId: currentEventId,
        guestId: selectedGuest.id,
        functionId: selectedFunctionId || undefined,
        deviceLabel: deviceLabel.trim() || undefined,
      });
      setOtpResult(res);
    } catch (err) {
      setFallbackError(err instanceof Error ? err.message : "Could not send OTP.");
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuest || !currentEventId || otpCode.trim().length !== 6) return;
    setFallbackError("");
    try {
      const res = await verifyOtp({
        eventId: currentEventId,
        guestId: selectedGuest.id,
        code: otpCode.trim(),
        gateId: selectedGate,
        paxCount: otpPaxCount,
        functionId: selectedFunctionId || undefined,
        deviceLabel: deviceLabel.trim() || undefined,
      });
      setLastResult(res);
      if (res.success) {
        setMode("scanner");
        setSelectedGuest(null);
        setOtpCode("");
      } else {
        setFallbackError(res.message);
      }
    } catch (err) {
      setFallbackError(err instanceof Error ? err.message : "OTP verification failed.");
    }
  };

  const handleManualOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuest) return;
    setFallbackError("");
    if (overrideReason === "other" && !overrideDetails.trim()) {
      setFallbackError("Please enter details for the override reason.");
      return;
    }
    try {
      const res = await manualCheckIn({
        guestId: selectedGuest.id,
        gateId: selectedGate,
        paxCount: manualPaxCount,
        reason: overrideReason,
        reasonDetails: overrideDetails.trim() || undefined,
        functionId: selectedFunctionId || undefined,
        deviceLabel: deviceLabel.trim() || undefined,
        allowDuplicateOverride,
        ...(needsSupervisorApproval ? { approverEmail: approverEmail.trim(), approverPassword } : {}),
      });
      setLastResult(res);
      if (res.success) {
        setMode("scanner");
        setSelectedGuest(null);
        setApproverPassword("");
        setOverrideDetails("");
      } else {
        setFallbackError(res.message);
      }
    } catch (err) {
      setFallbackError(err instanceof Error ? err.message : "Manual check-in failed.");
    }
  };

  return (
    <DashboardShell>
      {/* Mobile-first Header */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Gate Check-in Station
            </h1>
            <Badge variant="success" size="sm">
              Live Scanner
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Scan QR first, or tap &quot;Can&apos;t scan?&quot; for WhatsApp OTP and audited manual override.
          </p>
        </div>

        {/* Gate, Function & Device Selectors */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Select Gate"
            value={selectedGate}
            onChange={(e) => setChosenGate(e.target.value)}
            className="min-h-[40px] flex-1 sm:flex-none sm:w-40 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-600"
          >
            {gates.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          {sessions.length > 0 && (
            <select
              aria-label="Select Function"
              value={selectedFunctionId}
              onChange={(e) => setSelectedFunctionId(e.target.value)}
              className="min-h-[40px] flex-1 sm:flex-none sm:w-44 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs focus:ring-2 focus:ring-indigo-600"
            >
              <option value="">All Functions (Event Pass)</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Live Counter Meter */}
      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-4">
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-center sm:p-4 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-indigo-700 block">
            Admitted Pax
          </span>
          <p className="mt-1 text-2xl sm:text-3xl font-black text-indigo-900">
            {summary?.checkedInPax || 0}
          </p>
          <span className="text-[10px] text-indigo-600">Arrived</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center sm:p-4 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 block">
            Pending
          </span>
          <p className="mt-1 text-2xl sm:text-3xl font-black text-slate-700">
            {summary?.pendingPax || 0}
          </p>
          <span className="text-[10px] text-slate-400">Awaiting</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center sm:p-4 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 block">
            Expected
          </span>
          <p className="mt-1 text-2xl sm:text-3xl font-black text-slate-900">
            {summary?.totalExpectedPax || 0}
          </p>
          <span className="text-[10px] text-slate-400">RSVP&apos;d Pax</span>
        </div>
      </div>

      {/* Scan Outcome Alert Banner */}
      {lastResult && (
        <div
          className={`mb-5 rounded-xl border p-4 shadow-md transition-all ${
            lastResult.isDuplicate
              ? "border-amber-400 bg-amber-50 text-amber-950"
              : lastResult.success
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-rose-300 bg-rose-50 text-rose-950"
          }`}
        >
          <div className="flex items-start gap-3">
            {lastResult.isDuplicate ? (
              <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            ) : lastResult.success ? (
              <CheckCircle className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            )}

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">
                  {lastResult.isDuplicate
                    ? "ALREADY CHECKED IN"
                    : lastResult.success
                    ? "ENTRY VERIFIED & ADMITTED"
                    : "ADMISSION REFUSED"}
                </h3>
                {lastResult.record?.method && (
                  <Badge variant="outline" size="sm" className="uppercase">
                    Method: {lastResult.record.method}
                  </Badge>
                )}
              </div>
              <p className="text-xs mt-1 leading-relaxed">{lastResult.message}</p>

              {lastResult.guest && (
                <div className="mt-3 rounded-lg bg-white/85 p-3 border border-slate-200/60 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      {lastResult.guest.name}
                      {lastResult.guest.isVip && <Badge variant="vip">VIP</Badge>}
                    </span>
                    <span className="text-slate-500 font-mono">{lastResult.guest.mobile}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-slate-600 pt-1 border-t border-slate-100">
                    <span>Category: <b>{lastResult.guest.category}</b>{lastResult.guest.city ? ` • ${lastResult.guest.city}` : ""}</span>
                    <span>
                      {lastResult.record?.paxAdmitted ? `Admitted: ${lastResult.record.paxAdmitted} / ` : "Allowed: "}
                      <b>{lastResult.guest.allowedPax} Pax</b>
                    </span>
                  </div>
                  {lastResult.record?.functionName && (
                    <p className="text-[11px] text-indigo-700 font-semibold">Function: {lastResult.record.functionName}</p>
                  )}
                  {lastResult.guest.previousCheckInAt && (
                    <p className="text-[11px] text-amber-800 font-semibold pt-1">
                      Original admission: {new Date(lastResult.guest.previousCheckInAt).toLocaleTimeString()} ({lastResult.guest.previousGate}
                      {lastResult.guest.previousMethod ? ` • ${lastResult.guest.previousMethod}` : ""})
                    </p>
                  )}
                </div>
              )}

              {!lastResult.success && !lastResult.isDuplicate && (
                <div className="mt-3">
                  <Button type="button" size="sm" variant="outline" onClick={openFallback} className="min-h-[40px] text-xs bg-white">
                    <KeyRound className="w-3.5 h-3.5 mr-1.5" /> Can&apos;t scan? Verify via OTP / Manual
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Check-In Control Box */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {mode === "scanner" ? (
            <Card className="overflow-hidden">
              <CardContent className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <ScanLine className="w-4 h-4 text-indigo-600" /> QR Code Scanner
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={openFallback} className="min-h-[40px] text-xs">
                    <KeyRound className="w-3.5 h-3.5 mr-1.5 text-amber-600" /> Can&apos;t scan?
                  </Button>
                </div>

                <QrScanner onScan={(data) => void verify(data)} paused={isVerifying} />

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="w-full sm:w-36">
                    <Input
                      label="Pax Entering"
                      type="number"
                      min={1}
                      max={51}
                      value={paxCount}
                      onChange={(e) => setPaxCount(Math.max(1, parseInt(e.target.value) || 1))}
                    />
                  </div>
                  <div className="w-full sm:w-44">
                    <Input
                      label="Device Label"
                      value={deviceLabel}
                      onChange={(e) => setDeviceLabel(e.target.value)}
                      placeholder="Gate Tablet 1"
                    />
                  </div>
                  <p className="flex-1 sm:pt-5 text-[11px] text-slate-500">
                    Resets to 1 after each scan.
                  </p>
                </div>

                <form onSubmit={handleScanSubmit} className="space-y-3 border-t border-slate-100 pt-4">
                  <Input
                    label="Or type the pass code"
                    placeholder="e.g. BIZ-2026-X79K2P"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    required
                    autoCapitalize="characters"
                    className="font-mono text-sm min-h-[44px]"
                  />
                  <Button type="submit" variant="outline" className="w-full min-h-[44px]" isLoading={isScanning}>
                    <Keyboard className="w-4 h-4 mr-2" /> Verify &amp; Admit Guest
                  </Button>
                </form>

                {isMockEnabled() && (
                  <p className="text-[11px] text-slate-400">
                    Mock mode: generate passes on the Passes page, then type a pass code here.
                  </p>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (fallbackStep === "manual") setFallbackStep("otp");
                      else if (fallbackStep === "otp") setFallbackStep("search");
                      else setMode("scanner");
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-h-[40px] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {fallbackStep === "search" ? "Back to QR Scanner" : "Back"}
                  </button>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <span className={fallbackStep === "search" ? "text-indigo-700" : ""}>1. Find Guest</span>
                    <span>→</span>
                    <span className={fallbackStep === "otp" ? "text-indigo-700" : ""}>2. OTP</span>
                    <span>→</span>
                    <span className={fallbackStep === "manual" ? "text-amber-700" : ""}>3. Manual</span>
                  </div>
                </div>

                {fallbackError && (
                  <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {fallbackError}
                  </p>
                )}

                {/* STEP 1: FIND GUEST */}
                {fallbackStep === "search" && (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search by guest name or mobile number..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                      {matchedGuests.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400">No matching guests found in this event.</div>
                      ) : (
                        matchedGuests.map((gst) => (
                          <div key={gst.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 text-xs">
                            <div>
                              <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                                {gst.name}
                                {gst.isVip && <Badge variant="vip">VIP</Badge>}
                                <Badge variant="outline" size="sm">{gst.category}</Badge>
                              </div>
                              <p className="text-slate-500 font-mono text-[11px]">{gst.mobile}</p>
                              <span className="text-[10px] text-slate-500">
                                Allowed: {gst.allowedCompanions + 1} Pax{gst.city ? ` • ${gst.city}` : ""} • Status: {gst.checkInStatus}
                              </span>
                            </div>
                            <Button type="button" size="sm" onClick={() => selectGuestForFallback(gst)} className="min-h-[40px] text-xs shrink-0">
                              Select Guest
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* STEP 2: WHATSAPP OTP VERIFICATION */}
                {fallbackStep === "otp" && selectedGuest && (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{selectedGuest.name}</span>
                        <span className="font-mono text-slate-600">{selectedGuest.mobile}</span>
                      </div>
                      <p className="text-slate-600">
                        Category: <b>{selectedGuest.category}</b> • Allowed: <b>{selectedGuest.allowedCompanions + 1} Pax</b>
                        {selectedGuest.city ? ` • City: ${selectedGuest.city}` : ""}
                      </p>
                    </div>

                    <Button type="button" onClick={handleSendOtp} isLoading={isSendingOtp} className="w-full min-h-[44px] text-xs">
                      <KeyRound className="w-4 h-4 mr-2" />
                      {otpResult?.sent ? "Resend 6-Digit WhatsApp OTP" : "Send 6-Digit WhatsApp OTP"}
                    </Button>

                    {otpResult && (
                      <div
                        className={`rounded-lg border p-3 text-xs ${
                          otpResult.sent ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"
                        }`}
                      >
                        {otpResult.message}
                      </div>
                    )}

                    {otpResult?.sent && (
                      <form onSubmit={handleVerifyOtp} className="space-y-3 border-t border-slate-100 pt-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input
                            label="6-Digit OTP Code"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                            placeholder="123456"
                            inputMode="numeric"
                            required
                            className="font-mono text-base tracking-widest min-h-[44px]"
                          />
                          <Input
                            label="Party Size Entering"
                            type="number"
                            min={1}
                            max={selectedGuest.allowedCompanions + 1}
                            value={otpPaxCount}
                            onChange={(e) => setOtpPaxCount(Math.max(1, parseInt(e.target.value) || 1))}
                            className="min-h-[44px]"
                          />
                        </div>
                        <Button type="submit" isLoading={isVerifyingOtp} className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-xs">
                          <CheckCircle className="w-4 h-4 mr-2" /> Verify OTP &amp; Admit Guest
                        </Button>
                      </form>
                    )}

                    {(otpOffered || otpResult?.fallbackToManual) && (
                      <div className="border-t border-slate-100 pt-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">Guest didn&apos;t receive OTP or opted out?</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setFallbackStep("manual");
                            setFallbackError("");
                          }}
                          className="min-h-[40px] text-xs text-amber-800 border-amber-300 hover:bg-amber-50"
                        >
                          <UserCheck className="w-3.5 h-3.5 mr-1.5" /> Manual entry
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 3: MANUAL OVERRIDE (LAST RESORT) */}
                {fallbackStep === "manual" && selectedGuest && (
                  <form onSubmit={handleManualOverride} className="space-y-4">
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                      <p className="font-bold">Manual Name Override (Audited)</p>
                      <p>
                        Guest: <b>{selectedGuest.name}</b> ({selectedGuest.category}, Allowed: <b>{selectedGuest.allowedCompanions + 1} Pax</b>
                        {selectedGuest.city ? `, ${selectedGuest.city}` : ""})
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Override Reason</label>
                        <select
                          aria-label="Override Reason"
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value as ManualOverrideReason)}
                          className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        >
                          {OVERRIDE_REASONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Input
                        label="Party Size Admitted"
                        type="number"
                        min={1}
                        max={51}
                        value={manualPaxCount}
                        onChange={(e) => setManualPaxCount(Math.max(1, parseInt(e.target.value) || 1))}
                        className="min-h-[44px]"
                      />
                    </div>

                    <Input
                      label={overrideReason === "other" ? "Reason Details (Required)" : "Notes (Optional)"}
                      value={overrideDetails}
                      onChange={(e) => setOverrideDetails(e.target.value)}
                      placeholder="Explain why QR & OTP could not be used"
                      required={overrideReason === "other"}
                      className="min-h-[44px]"
                    />

                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowDuplicateOverride}
                        onChange={(e) => setAllowDuplicateOverride(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      Allow repeat entry override (requires supervisor approval)
                    </label>

                    {needsSupervisorApproval && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Lock className="w-3.5 h-3.5 text-amber-600" />
                          Supervisor Approval Required (Party &gt; {approvalThreshold} or Repeat Override)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input
                            label="Supervisor Email"
                            type="email"
                            value={approverEmail}
                            onChange={(e) => setApproverEmail(e.target.value)}
                            placeholder="admin@org.com"
                            required
                            className="min-h-[44px]"
                          />
                          <Input
                            label="Supervisor Password / PIN"
                            type="password"
                            value={approverPassword}
                            onChange={(e) => setApproverPassword(e.target.value)}
                            required
                            className="min-h-[44px]"
                          />
                        </div>
                      </div>
                    )}

                    <Button type="submit" isLoading={isManualCheckingIn} className="w-full min-h-[44px] bg-amber-600 hover:bg-amber-700 text-xs">
                      <UserCheck className="w-4 h-4 mr-2" /> Confirm Audited Manual Check-in ({manualPaxCount} Pax)
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Live Gate Feed & Method Breakdown */}
        <div className="space-y-4">
          {summary?.methodBreakdown && summary.methodBreakdown.length > 0 && (
            <Card>
              <CardHeader title="Check-in Methods" subtitle="Admitted Pax by method" />
              <CardContent className="pt-0 flex flex-wrap gap-2">
                {summary.methodBreakdown.map((m) => (
                  <div key={m.method} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                    <span className="font-bold uppercase text-slate-700">{m.method}:</span>{" "}
                    <span className="font-semibold text-indigo-700">{m.pax} Pax</span> ({m.count})
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader title="Recent Gate Admissions" subtitle="Live chronological stream from active gates" />
            <CardContent className="p-0">
              <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                {summary?.recentScans && summary.recentScans.length > 0 ? (
                  summary.recentScans.map((scan) => (
                    <div key={scan.id} className="p-3 text-xs flex items-start gap-2.5">
                      <RecentScanIcon status={scan.status} />
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-center gap-2">
                          <span className="font-semibold text-slate-900 truncate">{scan.guestName}</span>
                          <span className="font-bold text-slate-700 shrink-0">
                            {scan.status === "admitted" ? `${scan.paxAdmitted} Pax` : scan.status === "duplicate_warning" ? "Duplicate" : "Rejected"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {scan.gateName}
                          {scan.functionName ? ` • ${scan.functionName}` : ""}
                          {scan.method ? ` • ${scan.method.toUpperCase()}` : ""}
                        </p>
                        <span className="text-[10px] text-slate-400">{formatDate(scan.scannedAt)}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center text-xs text-slate-400">No gate entries recorded yet.</div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
