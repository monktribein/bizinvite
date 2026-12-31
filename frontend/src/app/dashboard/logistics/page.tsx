"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/context";
import { useGuests } from "@/hooks/useGuests";
import { useEvents } from "@/hooks/useEvents";
import { campaignService } from "@/services/campaign.service";
import { WhatsAppTemplate } from "@/types/campaign";
import { logisticsApi, HotelRoomItem, LogisticsOverview, TransportTripItem } from "@/lib/api/logistics";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { ArrowLeft, Car, Bus, Hotel, PlaneTakeoff, Copy, CheckCircle2, AlertCircle, Send } from "lucide-react";

type TabKey = "arrival" | "rooms" | "shuttles" | "return";

/** A stored time in the form a datetime-local input expects. */
function toLocalInput(iso?: string) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** True while the room still has the number auto-arrange made up. */
function needsRoomNumber(room: HotelRoomItem) {
  return !!room.placeholderNumber || /^RM-\d{4}-\d+$/.test(room.roomNumber);
}

export default function LogisticsPage() {
  const { currentEventId } = useAuth();
  const { guests } = useGuests(currentEventId);
  const [tab, setTab] = useState<TabKey>("arrival");
  const [overview, setOverview] = useState<LogisticsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Driver form
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [vehicleType, setVehicleType] = useState<"cab" | "suv" | "bus_20_plus">("cab");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [seatCapacity, setSeatCapacity] = useState(4);
  const [vehicleBrand, setVehicleBrand] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehiclePhoto, setVehiclePhoto] = useState<File | null>(null);

  // Approved template used to send driver details outside WhatsApp's 24-hour window.
  const { events, updateEvent } = useEvents();
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  useEffect(() => {
    campaignService.getTemplates().then(setTemplates).catch(() => setTemplates([]));
  }, []);

  // Trip form
  const [tripLeg, setTripLeg] = useState<TransportTripItem["legType"]>("arrival_pickup");
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [selectedGuestIds, setSelectedGuestIds] = useState<string[]>([]);
  const [guestCount, setGuestCount] = useState(1);
  const [pickupLocation, setPickupLocation] = useState("");
  const [dropLocation, setDropLocation] = useState("");
  const [landingTime, setLandingTime] = useState("");

  // Hotel auto-arrange form
  const [hotelName, setHotelName] = useState("");
  const [totalPax, setTotalPax] = useState(5);
  const [sharingMode, setSharingMode] = useState<"2_per_room" | "3_per_room_if_comfortable">("2_per_room");

  const loadOverview = useCallback(async () => {
    if (!currentEventId) return;
    try {
      const res = await logisticsApi.getOverview(currentEventId);
      if (res.data) setOverview(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load logistics");
    }
  }, [currentEventId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEventId) return;
    setError(null);
    setNotice(null);
    try {
      const created = await logisticsApi.createDriver({
        eventId: currentEventId,
        name: driverName,
        phone: driverPhone,
        vehicleType,
        vehicleNumber: vehicleNumber || undefined,
        vehicleBrand: vehicleBrand || undefined,
        vehicleModel: vehicleModel || undefined,
        seatCapacity: vehicleType === "bus_20_plus" ? Math.max(20, seatCapacity) : seatCapacity,
      });
      setDriverName("");
      setDriverPhone("");
      setVehicleNumber("");
      setVehicleBrand("");
      setVehicleModel("");
      setNotice("Driver added! Copy their portal link to share live Picked Up / Dropped buttons.");
      if (vehiclePhoto) {
        // The driver already exists, so a failed photo can be retried from their card.
        setVehiclePhoto(null);
        await logisticsApi.uploadDriverPhoto(String(created.data.id ?? created.data._id), vehiclePhoto);
      }
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add driver");
    }
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEventId) return;
    setError(null);
    setNotice(null);
    try {
      const trip = await logisticsApi.createTrip({
        eventId: currentEventId,
        legType: tripLeg,
        driverId: selectedDriverId,
        eventGuestIds: selectedGuestIds,
        guestCount,
        pickupLocation,
        dropLocation,
        landingOrScheduledAt: new Date(landingTime).toISOString(),
      });
      reportNotifications("Trip scheduled.", trip.data.notifications);
      setSelectedGuestIds([]);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not schedule trip");
    }
  };

  const reportNotifications = (prefix: string, results: TransportTripItem["notifications"] = []) => {
    const missed = results.filter((r) => r.status !== "sent");
    setNotice(`${prefix} Driver details sent to ${results.length - missed.length} of ${results.length} guest(s).`);
    if (missed.length) setError(missed.map((r) => `${r.guestName}: ${r.reason}`).join(" · "));
  };

  const resendDetails = async (tripId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await logisticsApi.resendDriverDetails(tripId);
      reportNotifications("", res.data);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the driver details");
    }
  };

  const addPhoto = async (driverId: string, file: File) => {
    setError(null);
    try {
      await logisticsApi.uploadDriverPhoto(driverId, file);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the photo");
    }
  };

  const chooseDriverTemplate = async (templateId: string) => {
    if (!currentEventId) return;
    setError(null);
    try {
      await updateEvent({ id: currentEventId, updates: { communication: { driverTemplateId: templateId || null } } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the template");
    }
  };

  const chooseRoomTemplate = async (templateId: string) => {
    if (!currentEventId) return;
    setError(null);
    try {
      await updateEvent({ id: currentEventId, updates: { communication: { roomTemplateId: templateId || null } } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the template");
    }
  };

  const runRoomAction = async (action: () => Promise<unknown>, done: string) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the room");
    }
  };

  const sendRoomDetails = async (roomIds: string[]) => {
    setError(null);
    setNotice(null);
    let sent = 0;
    const problems: string[] = [];
    for (const roomId of roomIds) {
      const label = overview?.rooms.find((r) => String(r.id ?? r._id) === roomId)?.roomNumber;
      try {
        const res = await logisticsApi.sendRoomDetails(roomId);
        for (const result of res.data ?? []) {
          if (result.status === "sent") sent += 1;
          else problems.push(`${result.guestName}: ${result.reason}`);
        }
      } catch (err) {
        problems.push(`Room ${label}: ${err instanceof Error ? err.message : "could not send"}`);
      }
    }
    setNotice(`Room details sent to ${sent} guest(s).`);
    if (problems.length) setError(problems.join(" · "));
    await loadOverview();
  };

  const handleAutoArrangeRooms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEventId || selectedGuestIds.length === 0) {
      setError("Select at least one guest for room allocation.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await logisticsApi.autoArrangeRooms({
        eventId: currentEventId,
        hotelName,
        eventGuestIds: selectedGuestIds,
        totalPax,
        sharingMode,
      });
      setNotice(`Rooms arranged in pattern ${res.data?.pattern ?? ""}!`);
      setSelectedGuestIds([]);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to arrange rooms");
    }
  };

  const handleSendDeparturePrompt = async () => {
    if (!currentEventId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await logisticsApi.sendDeparturePrompts({ eventId: currentEventId });
      setNotice(`Departure transport notification sent/queued for ${res.data?.prompted ?? 0} guest(s).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send departure notification");
    }
  };

  const copyDriverUrl = (token: string) => {
    const url = `${window.location.origin}/driver/${token}`;
    void navigator.clipboard.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const toggleGuest = (id: string) => {
    setSelectedGuestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const backButton = (
    <Link
      href="/dashboard"
      className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9cfc1] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#FBF7EF]"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back
    </Link>
  );

  if (!currentEventId) {
    return (
      <div className="space-y-4">
        {backButton}
        <Card>
          <CardContent className="py-12 text-center text-sm text-[#6a6168]">
            Select an event from the top bar to manage pickups, hotels, and shuttles.
          </CardContent>
        </Card>
      </div>
    );
  }

  const drivers = overview?.drivers ?? [];
  const trips = overview?.trips ?? [];
  const rooms = overview?.rooms ?? [];
  const requirements = overview?.requirements ?? [];

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3">{backButton}</div>
        <h1 className="text-2xl font-bold text-[#42091D]">Logistics, Drivers &amp; Hotel Rooms</h1>
        <p className="text-sm text-[#6a6168] mt-1">
          30-minute pre-landing driver dispatch, 30-min buffer conflict checks, 2+2+1 / 3+2 room sharing, 20+ seater buses, and return tracking.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Drivers Fleet Card */}
      <Card>
        <CardHeader title="Drivers &amp; Vehicles" subtitle="Add cabs, SUVs, or 20+ seater buses and share their live Driver Portal link." />
        <CardContent className="space-y-4">
          <form onSubmit={handleAddDriver} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5 items-end">
            <Input label="Driver Name" required value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Ramesh Kumar" />
            <Input label="Car Number" required value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="RJ27 AB 1234" />
            <Input label="Car Brand" value={vehicleBrand} onChange={(e) => setVehicleBrand(e.target.value)} placeholder="Toyota" />
            <Input label="Car Model" value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} placeholder="Innova Crysta" />
            <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider">
              Car Photo
              <input
                key={vehiclePhoto ? "chosen" : "empty"}
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => setVehiclePhoto(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-xs font-normal normal-case"
              />
            </label>
            <Input label="Phone" required value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} placeholder="+91 98..." />
            <div>
              <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-1.5">Vehicle Type</label>
              <select
                value={vehicleType}
                onChange={(e) => {
                  const next = e.target.value as "cab" | "suv" | "bus_20_plus";
                  setVehicleType(next);
                  setSeatCapacity(next === "bus_20_plus" ? 25 : next === "suv" ? 6 : 4);
                }}
                className="w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm"
              >
                <option value="cab">Cab / Sedan (4 seats)</option>
                <option value="suv">SUV / Innova (6 seats)</option>
                <option value="bus_20_plus">Bus / Travels (20+ seats)</option>
              </select>
            </div>
            <Input
              label="Seats"
              type="number"
              min={vehicleType === "bus_20_plus" ? 20 : 1}
              value={seatCapacity}
              onChange={(e) => setSeatCapacity(Number(e.target.value))}
            />
            <Button type="submit">Add Driver</Button>
          </form>

          <label className="block text-xs font-semibold text-[#252126]">
            WhatsApp template for sending driver details
            <select
              value={events.find((ev) => ev.id === currentEventId)?.communication?.driverTemplateId ?? ""}
              onChange={(e) => void chooseDriverTemplate(e.target.value)}
              className="mt-1.5 block w-full max-w-md rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm font-normal"
            >
              <option value="">None (only reaches guests who messaged in the last 24 hours)</option>
              {templates
                .filter((tpl) => tpl.approvalStatus === "APPROVED")
                .map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
            </select>
          </label>

          {drivers.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {drivers.map((d) => {
                const id = String(d.id ?? d._id ?? "");
                return (
                  <div key={id} className="rounded-xl border border-[#e8dfd1] bg-[#FBF7EF]/60 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#252126]">{d.name} • {d.phone}</p>
                      <p className="text-[#6a6168]">
                        {[d.vehicleBrand, d.vehicleModel].filter(Boolean).join(" ") || d.vehicleType.replace(/_/g, " ")} ({d.seatCapacity} seats)
                      </p>
                      <p className="text-[#6a6168]">{d.vehicleNumber}</p>
                      <label className="cursor-pointer text-[#780B2C] underline">
                        {d.photoFileId ? "Change car photo" : "Add car photo"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void addPhoto(id, file);
                          }}
                        />
                      </label>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => copyDriverUrl(d.driverToken)}>
                      <Copy className="w-3 h-3" /> {copiedToken === d.driverToken ? "Copied!" : "Driver Link"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "arrival", label: "1. Arrival Pickups (-30m)", icon: Car },
            { id: "rooms", label: "2. Hotel Rooms (2+2+1 / 3+2)", icon: Hotel },
            { id: "shuttles", label: "3. Function Shuttles & 20+ Bus", icon: Bus },
            { id: "return", label: "4. Return & Departure", icon: PlaneTakeoff },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <Button key={item.id} variant={tab === item.id ? "primary" : "outline"} size="sm" onClick={() => setTab(item.id)}>
              <Icon className="w-4 h-4" /> {item.label}
            </Button>
          );
        })}
      </div>

      {/* Guest Picker Shared Helper for Tabs 1, 2, 3 */}
      {(tab === "arrival" || tab === "rooms" || tab === "shuttles") && (
        <Card>
          <CardHeader title="Select Guests" subtitle="Pick guests for this pickup, shuttle bus, or hotel room batch." />
          <CardContent>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
              {guests.map((g) => {
                const id = g.id;
                const active = selectedGuestIds.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleGuest(id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active ? "border-[#780B2C] bg-[#780B2C] text-white" : "border-[#d9cfc1] bg-white text-[#252126]"
                    }`}
                  >
                    {g.name} ({g.mobile})
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {(tab === "arrival" || tab === "shuttles") && (
        <Card>
          <CardHeader
            title={tab === "arrival" ? "Assign Airport / Station Pickup" : "Assign Function-Day Cab or 20+ Seater Bus"}
            subtitle="Driver dispatch starts 30 min before landing/pickup. 30-min post-drop buffer prevents double-booking."
          />
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateTrip} className="grid gap-3 sm:grid-cols-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-1.5">Trip Type</label>
                <select
                  value={tripLeg}
                  onChange={(e) => setTripLeg(e.target.value as TransportTripItem["legType"])}
                  className="w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm"
                >
                  <option value="arrival_pickup">Station / Airport → Hotel/Home</option>
                  <option value="hotel_to_event">Hotel → Event Location (Cab)</option>
                  <option value="home_to_event_bus">Home → Event Location (20+ Bus)</option>
                  <option value="return_to_hotel">Event → Hotel / Home</option>
                  <option value="departure_drop">Hotel / Event → Station / Airport</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-1.5">Driver / Vehicle</label>
                <select
                  required
                  value={selectedDriverId}
                  onChange={(e) => setSelectedDriverId(e.target.value)}
                  className="w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select driver...</option>
                  {drivers.map((d) => {
                    const id = String(d.id ?? d._id ?? "");
                    return (
                      <option key={id} value={id}>
                        {d.name} — {d.vehicleType} ({d.seatCapacity} seats)
                      </option>
                    );
                  })}
                </select>
              </div>
              <Input label="Seats / Guests Count" type="number" min={1} value={guestCount} onChange={(e) => setGuestCount(Number(e.target.value))} />
              <Input label="Pickup Location" required value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)} placeholder="IGI Airport T3 / Hotel Lobby" />
              <Input label="Drop Location" required value={dropLocation} onChange={(e) => setDropLocation(e.target.value)} placeholder="Taj Palace / Wedding Venue" />
              <Input label="Landing / Pickup Time" type="datetime-local" required value={landingTime} onChange={(e) => setLandingTime(e.target.value)} />
              <div className="sm:col-span-3 flex justify-end">
                <Button type="submit">Assign Driver &amp; Schedule Trip</Button>
              </div>
            </form>

            <div className="space-y-2">
              {trips.map((t) => {
                const id = String(t.id ?? t._id ?? "");
                return (
                  <div key={id} className="rounded-xl border border-[#e8dfd1] bg-white p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant={t.status === "dropped" ? "success" : t.status === "picked_up" ? "info" : "warning"}>
                          {t.status.replace("_", " ")}
                        </Badge>
                        <span className="font-semibold text-[#252126]">{t.legType.replace(/_/g, " ")}</span>
                        <span className="text-[#6a6168]">• {t.driverName} ({t.vehicleType}, {t.guestCount}/{t.seatCapacity} seats)</span>
                      </div>
                      <p className="text-[#6a6168] mt-1">
                        {t.pickupLocation} → {t.dropLocation} • Dispatch (-30m): {new Date(t.dispatchAt).toLocaleString()} • Landing/Pickup: {new Date(t.landingOrScheduledAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {t.notifications?.length ? (
                        <Badge variant={t.notifications.every((n) => n.status === "sent") ? "success" : "warning"}>
                          Details sent {t.notifications.filter((n) => n.status === "sent").length}/{t.notifications.length}
                        </Badge>
                      ) : null}
                      <Button size="sm" variant="outline" onClick={() => void resendDetails(id)}>
                        <Send className="w-3 h-3" /> Send driver details
                      </Button>
                      {t.guestConfirmedPickupAt && <Badge variant="success">Guest Confirmed Pickup</Badge>}
                      {t.guestConfirmedDropAt && <Badge variant="success">Guest Confirmed Drop</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "rooms" && (
        <Card>
          <CardHeader title="Hotel Room Allocation (2+2+1 or 3+2 Sharing)" subtitle="Standard 2 per room, or 3 per room when guests are comfortable." />
          <CardContent className="space-y-4">
            <form onSubmit={handleAutoArrangeRooms} className="grid gap-3 sm:grid-cols-4 items-end">
              <Input label="Hotel Name" required value={hotelName} onChange={(e) => setHotelName(e.target.value)} placeholder="The Oberoi" />
              <Input label="Total Guests (Pax)" type="number" min={1} value={totalPax} onChange={(e) => setTotalPax(Number(e.target.value))} />
              <div>
                <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-1.5">Room Sharing Mode</label>
                <select
                  value={sharingMode}
                  onChange={(e) => setSharingMode(e.target.value as "2_per_room" | "3_per_room_if_comfortable")}
                  className="w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm"
                >
                  <option value="2_per_room">2 per room (e.g. 5 pax → 2+2+1)</option>
                  <option value="3_per_room_if_comfortable">3 per room if comfortable (e.g. 5 pax → 3+2)</option>
                </select>
              </div>
              <Button type="submit">Auto-Arrange Rooms</Button>
            </form>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="block text-xs font-semibold text-[#252126]">
                WhatsApp template for sending room details
                <select
                  value={events.find((ev) => ev.id === currentEventId)?.communication?.roomTemplateId ?? ""}
                  onChange={(e) => void chooseRoomTemplate(e.target.value)}
                  className="mt-1.5 block w-full max-w-md rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="">None (only reaches guests who messaged in the last 24 hours)</option>
                  {templates
                    .filter((tpl) => tpl.approvalStatus === "APPROVED")
                    .map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                </select>
              </label>
              <Button
                size="sm"
                variant="outline"
                disabled={!rooms.some((r) => !needsRoomNumber(r) && r.assignedGuestIds?.length)}
                onClick={() =>
                  void sendRoomDetails(
                    rooms
                      .filter((r) => !needsRoomNumber(r) && r.assignedGuestIds?.length && !r.notifications?.some((n) => n.status === "sent"))
                      .map((r) => String(r.id ?? r._id))
                  )
                }
              >
                <Send className="w-3 h-3" /> Send to all rooms not yet sent
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rooms.map((r) => {
                const id = String(r.id ?? r._id ?? "");
                return (
                  <div key={id} className="rounded-xl border border-[#e8dfd1] bg-[#FBF7EF]/50 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#252126]">{r.hotelName} • Room {r.roomNumber}</span>
                      <Badge variant={r.guestConfirmedAt ? "success" : "warning"}>
                        {r.guestConfirmedAt ? "Guest Confirmed" : "Assigned"}
                      </Badge>
                    </div>
                    <p className="text-[#6a6168]">Occupancy: {r.assignedPax} / {r.capacity} beds</p>
                    <p className="text-[#6a6168]">
                      {r.assignedGuestIds?.map((g) => g.guestId?.name ?? "Guest").join(", ") || "No guest assigned"}
                    </p>
                    {needsRoomNumber(r) && <p className="font-semibold text-amber-700">Enter the real room number and save.</p>}
                    <form
                      // Remounts with the saved values after each change.
                      key={`${r.roomNumber}|${r.roomType}|${r.checkInAt}`}
                      className="space-y-2 pt-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        const roomNumber = String(form.get("roomNumber")).trim();
                        const checkIn = String(form.get("checkInAt"));
                        void runRoomAction(
                          () =>
                            logisticsApi.updateRoom(id, {
                              // Saving other details must not accept a made-up number as real.
                              ...(roomNumber !== r.roomNumber ? { roomNumber } : {}),
                              roomType: String(form.get("roomType")).trim(),
                              checkInAt: checkIn ? new Date(checkIn).toISOString() : null,
                            }),
                          "Room saved."
                        );
                      }}
                    >
                      <Input id={`room-number-${id}`} label="Room Number" name="roomNumber" required defaultValue={r.roomNumber} />
                      <Input id={`room-type-${id}`} label="Room Type" name="roomType" defaultValue={r.roomType ?? ""} placeholder="Deluxe Double" />
                      <Input id={`room-checkin-${id}`} label="Check-in" name="checkInAt" type="datetime-local" defaultValue={toLocalInput(r.checkInAt)} />
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" type="submit" variant="outline">Save</Button>
                        <Button
                          size="sm"
                          type="button"
                          variant="outline"
                          disabled={!selectedGuestIds.length}
                          onClick={() =>
                            void runRoomAction(
                              () =>
                                logisticsApi.allocateRoom(id, {
                                  eventGuestIds: selectedGuestIds,
                                  // Too many guests is left to the server, which explains the limit.
                                  paxCount: selectedGuestIds.length > r.capacity ? undefined : Math.max(r.assignedPax, selectedGuestIds.length) || undefined,
                                }),
                              "Guests assigned to the room."
                            )
                          }
                        >
                          Put selected guests here
                        </Button>
                        <Button size="sm" type="button" onClick={() => void sendRoomDetails([id])}>
                          <Send className="w-3 h-3" /> Send room details
                        </Button>
                      </div>
                    </form>
                    {r.notifications?.length ? (
                      <p className="text-[#6a6168]">
                        Sent to {r.notifications.filter((n) => n.status === "sent").length} of {r.notifications.length}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "return" && (
        <Card>
          <CardHeader
            title="Post-Event Return &amp; Station/Airport Departure"
            subtitle="Track guests who reached home safely and send departure transport prompts."
            action={
              <Button size="sm" onClick={handleSendDeparturePrompt}>
                <Send className="w-3.5 h-3.5" /> Ask Guests: Need Station/Airport Drop?
              </Button>
            }
          />
          <CardContent className="space-y-2">
            {requirements.length === 0 ? (
              <p className="text-xs text-[#6a6168]">No guest logistics records yet.</p>
            ) : (
              requirements.map((req) => {
                const id = String(req.id ?? req._id ?? "");
                const guestName = req.eventGuestId?.guestId?.name ?? "Guest";
                return (
                  <div key={id} className="rounded-xl border border-[#e8dfd1] bg-white p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#252126]">{guestName}</p>
                      <p className="text-[#6a6168]">
                        Return choice: <strong>{req.returnTransportChoice ?? "pending"}</strong>
                        {req.reachedHomeAt ? ` • Reached home at ${new Date(req.reachedHomeAt).toLocaleString()}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {req.departureNotificationSentAt && <Badge variant="info">Prompt Sent</Badge>}
                      {req.departureDropRequested && <Badge variant="warning">Drop Requested</Badge>}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
