"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Calendar, CheckCircle2, MapPin, Car, Hotel, Users, Globe, Loader2, Phone } from "lucide-react";

interface GuestFunction {
  id: string;
  name: string;
  description?: string;
  startTime: string;
  endTime: string;
  venueName?: string;
  venueAddress?: string;
  googleMapsUrl?: string;
  dressCode?: string;
  rsvpStatus: "pending" | "attending" | "declined" | "maybe";
  adultsCount: number;
  childrenCount: number;
}

interface GuestPortalData {
  organizationName: string;
  guest: { id: string; name: string; allowedCompanions: number; rsvpStatus: string };
  event: {
    id: string;
    name: string;
    description?: string;
    startDate: string;
    rsvpDeadline: string;
    venue?: { name?: string; address?: string; city?: string; googleMapsUrl?: string };
    contactPersons?: Array<{ name: string; phone?: string }>;
    isPastDeadline: boolean;
  };
  functions: GuestFunction[];
  logistics: {
    adultsCount: number;
    childrenCount: number;
    needsAccommodation: boolean;
    accommodationStatus: string;
    accommodationNotes?: string;
    assignedHotel?: string;
    assignedRoom?: string;
    needsTransport: boolean;
    transportStatus: string;
    pickupLocation?: string;
    assignedVehicle?: string;
    returnTransportChoice?: string;
    reachedHomeAt?: string;
    departureNotificationSentAt?: string;
    departureDropRequested?: boolean;
    trips?: Array<{
      _id?: string;
      id?: string;
      legType: string;
      driverName: string;
      driverPhone: string;
      vehicleType: string;
      vehicleNumber?: string;
      vehicleBrand?: string;
      vehicleModel?: string;
      hasVehiclePhoto?: boolean;
      pickupLocation: string;
      dropLocation: string;
      landingOrScheduledAt: string;
      status: string;
      guestConfirmedPickupAt?: string;
      guestConfirmedDropAt?: string;
    }>;
  };
}

const COPY = {
  en: {
    invited: "You are cordially invited",
    selectFunctions: "Select functions you will attend",
    attending: "Attending",
    maybe: "Maybe",
    declined: "Can't attend",
    adults: "Adults",
    children: "Children",
    accommodation: "Do you need accommodation?",
    transport: "Do you need transportation?",
    pickupPlaceholder: "Pickup location (e.g. Railway Station / Airport)",
    notesPlaceholder: "Room / arrival notes (optional)",
    save: "Confirm RSVP",
    saved: "Your RSVP has been saved!",
    deadlinePassed: "RSVP deadline has passed. Please contact the organizer for changes.",
    mapLink: "Open Map",
    invitation: "View invitation card",
    care: "Customer care (tap to call)",
    yes: "Yes",
    no: "No",
  },
  hi: {
    invited: "सादर निमंत्रण",
    selectFunctions: "कृपया वे कार्यक्रम चुनें जिनमें आप शामिल होंगे",
    attending: "आऊंगा / आऊंगी",
    maybe: "शायद",
    declined: "नहीं आ सकूंगा",
    adults: "वयस्क",
    children: "बच्चे",
    accommodation: "क्या आपको रुकने (Accommodation) की व्यवस्था चाहिए?",
    transport: "क्या आपको आने-जाने (Transport) की व्यवस्था चाहिए?",
    pickupPlaceholder: "पिकअप स्थान (जैसे रेलवे स्टेशन / एयरपोर्ट)",
    notesPlaceholder: "अतिरिक्त जानकारी (वैकल्पिक)",
    save: "RSVP सबमिट करें",
    saved: "आपका RSVP सफलतापूर्वक सेव हो गया है!",
    deadlinePassed: "RSVP की अंतिम तिथि समाप्त हो गई है। बदलाव के लिए आयोजक से संपर्क करें।",
    mapLink: "मैप देखें",
    invitation: "निमंत्रण कार्ड देखें",
    care: "सहायता के लिए कॉल करें",
    yes: "हाँ",
    no: "नहीं",
  },
} as const;

export default function GuestSelfServicePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");

  const [lang, setLang] = useState<"en" | "hi">("en");
  const [data, setData] = useState<GuestPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [logisticsBusy, setLogisticsBusy] = useState(false);

  const reloadPortal = async () => {
    const res = await fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}`);
    const json = await res.json();
    if (res.ok && json.success && json.data) setData(json.data);
  };

  const handleConfirmAccommodation = async () => {
    setLogisticsBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/logistics/confirm-accommodation`, {
        method: "POST",
      });
      if (res.ok) {
        setSavedMsg("Accommodation confirmed!");
        await reloadPortal();
      }
    } finally {
      setLogisticsBusy(false);
    }
  };

  const handleConfirmTrip = async (tripId: string, stage: "picked_up" | "dropped") => {
    setLogisticsBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/logistics/confirm-trip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId, stage }),
      });
      if (res.ok) {
        setSavedMsg(stage === "picked_up" ? "Pickup confirmed!" : "Arrival at destination confirmed!");
        await reloadPortal();
      }
    } finally {
      setLogisticsBusy(false);
    }
  };

  const handleReturnChoice = async (choice: "personal_or_friend" | "reached_home" | "requested_organizer_drop") => {
    setLogisticsBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/logistics/return-choice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      if (res.ok) {
        setSavedMsg("Your travel update has been shared with the organizer.");
        await reloadPortal();
      }
    } finally {
      setLogisticsBusy(false);
    }
  };

  const [fnChoices, setFnChoices] = useState<Record<string, "attending" | "declined" | "maybe">>({});
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [needsAcc, setNeedsAcc] = useState(false);
  const [accNotes, setAccNotes] = useState("");
  const [needsTr, setNeedsTr] = useState(false);
  const [pickupLocation, setPickupLocation] = useState("");

  const t = COPY[lang];

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json?.error?.message || "Invalid or expired invitation link");
        const portal = json.data as GuestPortalData;
        setData(portal);
        const initial: Record<string, "attending" | "declined" | "maybe"> = {};
        portal.functions.forEach((f) => {
          initial[f.id] = f.rsvpStatus === "pending" ? "attending" : f.rsvpStatus;
        });
        setFnChoices(initial);
        setAdults(portal.logistics.adultsCount || 1);
        setChildren(portal.logistics.childrenCount || 0);
        setNeedsAcc(portal.logistics.needsAccommodation);
        setAccNotes(portal.logistics.accommodationNotes ?? "");
        setNeedsTr(portal.logistics.needsTransport);
        setPickupLocation(portal.logistics.pickupLocation ?? "");
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [apiBase, token]);

  const selectedCount = useMemo(
    () => Object.values(fnChoices).filter((s) => s === "attending").length,
    [fnChoices]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/rsvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          functions: data.functions.map((f) => ({
            sessionId: f.id,
            status: fnChoices[f.id] ?? "declined",
            adultsCount: adults,
            childrenCount: children,
          })),
          adultsCount: adults,
          childrenCount: children,
          needsAccommodation: needsAcc,
          accommodationNotes: accNotes || undefined,
          needsTransport: needsTr,
          pickupLocation: pickupLocation || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed to save RSVP");
      setData(json.data as GuestPortalData);
      setSavedMsg(t.saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50/40 p-6">
        <Loader2 className="w-8 h-8 animate-spin text-amber-800" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow p-6 text-center space-y-2">
          <h1 className="text-lg font-semibold text-slate-900">NimantranAI</h1>
          <p className="text-sm text-rose-600">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="min-h-screen bg-amber-50/40 py-6 px-4">
      <div className="max-w-xl mx-auto space-y-5">
        <div className="bg-white rounded-2xl shadow-sm border border-amber-200/70 p-6 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">{t.invited}</span>
            <button
              type="button"
              onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border border-slate-200 hover:bg-slate-50"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === "en" ? "हिन्दी" : "English"}
            </button>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{data.event.name}</h1>
          <p className="text-sm text-slate-700">
            Namaste <span className="font-semibold">{data.guest.name}</span>
          </p>
          {data.event.venue?.name && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{[data.event.venue.name, data.event.venue.city].filter(Boolean).join(", ")}</span>
              {data.event.venue.googleMapsUrl && (
                <a href={data.event.venue.googleMapsUrl} target="_blank" rel="noreferrer" className="text-amber-800 underline ml-1">
                  {t.mapLink}
                </a>
              )}
            </div>
          )}
          {data.event.contactPersons?.some((c) => c.phone) && (
            <div className="space-y-1.5 border-t border-amber-100 pt-3">
              <p className="text-xs font-semibold text-slate-700">{t.care}</p>
              <div className="flex flex-wrap gap-2">
                {data.event.contactPersons
                  .filter((c) => c.phone)
                  .map((c) => (
                    <a
                      key={c.phone}
                      href={`tel:${c.phone!.replace(/[^+\d]/g, "")}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Phone className="w-3.5 h-3.5" /> {c.name}: {c.phone}
                    </a>
                  ))}
              </div>
            </div>
          )}
        </div>

        {data.event.isPastDeadline && (
          <div className="bg-amber-100 border border-amber-300 text-amber-900 rounded-xl p-3 text-sm">{t.deadlinePassed}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-700" />
              {t.selectFunctions} ({selectedCount}/{data.functions.length})
            </h2>
            <div className="space-y-3">
              {data.functions.map((fn) => {
                const choice = fnChoices[fn.id] ?? "attending";
                return (
                  <div key={fn.id} className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">{fn.name}</p>
                        <p className="text-xs text-slate-500">
                          {new Date(fn.startTime).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                        </p>
                        {fn.venueName && <p className="text-xs text-slate-600 mt-0.5">{fn.venueName}</p>}
                        {fn.venueAddress && <p className="text-xs text-slate-500">{fn.venueAddress}</p>}
                      </div>
                      {fn.googleMapsUrl && (
                        <a href={fn.googleMapsUrl} target="_blank" rel="noreferrer" className="text-xs text-amber-800 underline shrink-0">
                          {t.mapLink}
                        </a>
                      )}
                    </div>
                    <details className="text-xs">
                      <summary className="cursor-pointer font-semibold text-amber-800">{t.invitation}</summary>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/functions/${fn.id}/card`}
                        alt={`${fn.name} invitation card`}
                        loading="lazy"
                        className="mt-2 w-full rounded-lg"
                      />
                    </details>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {(["attending", "maybe", "declined"] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          disabled={data.event.isPastDeadline}
                          onClick={() => setFnChoices((prev) => ({ ...prev, [fn.id]: status }))}
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition ${
                            choice === status
                              ? status === "attending"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : status === "maybe"
                                  ? "bg-amber-500 text-white border-amber-500"
                                  : "bg-rose-600 text-white border-rose-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          {t[status]}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-slate-700 space-y-1">
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {t.adults}
                </span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={adults}
                  onChange={(e) => setAdults(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-700 space-y-1">
                <span>{t.children}</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={children}
                  onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Hotel className="w-4 h-4 text-amber-700" /> {t.accommodation}
              </p>
              <div className="flex gap-2">
                {[true, false].map((val) => (
                  <button
                    key={String(val)}
                    type="button"
                    onClick={() => setNeedsAcc(val)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-medium border ${
                      needsAcc === val ? "bg-amber-800 text-white border-amber-800" : "bg-white text-slate-700 border-slate-200"
                    }`}
                  >
                    {val ? t.yes : t.no}
                  </button>
                ))}
              </div>
              {needsAcc && (
                <input
                  type="text"
                  value={accNotes}
                  onChange={(e) => setAccNotes(e.target.value)}
                  placeholder={t.notesPlaceholder}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              )}
              {data.logistics.accommodationStatus !== "none" && (
                <div className="space-y-2">
                  <p className="text-xs text-slate-500">
                    Status: <span className="font-medium capitalize">{data.logistics.accommodationStatus}</span>
                    {data.logistics.assignedHotel ? ` · ${data.logistics.assignedHotel}` : ""}
                    {data.logistics.assignedRoom ? ` (Room ${data.logistics.assignedRoom})` : ""}
                  </p>
                  {data.logistics.accommodationStatus === "assigned" && (
                    <button
                      type="button"
                      disabled={logisticsBusy}
                      onClick={handleConfirmAccommodation}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Confirm: We have got the accommodation
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Car className="w-4 h-4 text-amber-700" /> {t.transport}
              </p>
              <div className="flex gap-2">
                {[true, false].map((val) => (
                  <button
                    key={String(val)}
                    type="button"
                    onClick={() => setNeedsTr(val)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-medium border ${
                      needsTr === val ? "bg-amber-800 text-white border-amber-800" : "bg-white text-slate-700 border-slate-200"
                    }`}
                  >
                    {val ? t.yes : t.no}
                  </button>
                ))}
              </div>
              {needsTr && (
                <input
                  type="text"
                  value={pickupLocation}
                  onChange={(e) => setPickupLocation(e.target.value)}
                  placeholder={t.pickupPlaceholder}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              )}

              {(data.logistics.trips ?? []).length > 0 && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-semibold text-slate-700">Assigned Pickup / Shuttle Trips</p>
                  {(data.logistics.trips ?? []).map((trip) => {
                    const tid = String(trip.id ?? trip._id ?? "");
                    return (
                      <div key={tid} className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3 text-xs space-y-1.5">
                        <p className="font-semibold text-slate-900">
                          {trip.legType.replace(/_/g, " ")} • {trip.driverName} ({trip.driverPhone})
                        </p>
                        <p className="text-slate-600">
                          {trip.pickupLocation} → {trip.dropLocation} ({new Date(trip.landingOrScheduledAt).toLocaleString()})
                        </p>
                        <div className="flex gap-3 items-center">
                          {trip.hasVehiclePhoto && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/trips/${tid}/vehicle-photo`}
                              alt="Your car"
                              className="h-20 w-28 rounded-lg object-cover"
                            />
                          )}
                          <div className="space-y-0.5 text-slate-700">
                            <p className="font-semibold">{[trip.vehicleBrand, trip.vehicleModel].filter(Boolean).join(" ") || trip.vehicleType}</p>
                            {trip.vehicleNumber && <p>{trip.vehicleNumber}</p>}
                            <a href={`tel:${trip.driverPhone.replace(/[^+\d]/g, "")}`} className="font-semibold text-amber-800 underline">
                              Call driver
                            </a>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {!trip.guestConfirmedPickupAt && (
                            <button
                              type="button"
                              disabled={logisticsBusy}
                              onClick={() => handleConfirmTrip(tid, "picked_up")}
                              className="rounded-lg bg-amber-800 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Confirm Picked Up
                            </button>
                          )}
                          {!trip.guestConfirmedDropAt && (
                            <button
                              type="button"
                              disabled={logisticsBusy}
                              onClick={() => handleConfirmTrip(tid, "dropped")}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Confirm Reached / Dropped
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 mt-2">
                <p className="text-xs font-semibold text-slate-800">
                  {data.logistics.departureNotificationSentAt
                    ? "Did you want transportation to your station or airport?"
                    : "After Event / Return Travel Status"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={logisticsBusy}
                    onClick={() => handleReturnChoice("reached_home")}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                      data.logistics.returnTransportChoice === "reached_home"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white text-slate-700 border-slate-300"
                    }`}
                  >
                    Successfully Reached Home (No Transport Needed)
                  </button>
                  <button
                    type="button"
                    disabled={logisticsBusy}
                    onClick={() => handleReturnChoice("personal_or_friend")}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                      data.logistics.returnTransportChoice === "personal_or_friend"
                        ? "bg-amber-800 text-white border-amber-800"
                        : "bg-white text-slate-700 border-slate-300"
                    }`}
                  >
                    Using Personal / Friend Transport
                  </button>
                  <button
                    type="button"
                    disabled={logisticsBusy}
                    onClick={() => handleReturnChoice("requested_organizer_drop")}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                      data.logistics.returnTransportChoice === "requested_organizer_drop"
                        ? "bg-[#780B2C] text-white border-[#780B2C]"
                        : "bg-white text-slate-700 border-slate-300"
                    }`}
                  >
                    Need Station / Airport Drop
                  </button>
                </div>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-rose-600 text-center">{error}</p>}
          {savedMsg && (
            <div className="flex items-center justify-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <CheckCircle2 className="w-4 h-4" />
              {savedMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || data.event.isPastDeadline}
            className="w-full py-3 rounded-xl bg-amber-800 hover:bg-amber-900 disabled:opacity-50 text-white font-semibold text-sm transition"
          >
            {saving ? "..." : t.save}
          </button>
        </form>
      </div>
    </div>
  );
}
