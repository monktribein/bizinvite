"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Car, CheckCircle2, Clock, MapPin, Users } from "lucide-react";

interface DriverTrip {
  _id?: string;
  id?: string;
  legType: string;
  pickupLocation: string;
  dropLocation: string;
  landingOrScheduledAt: string;
  dispatchAt: string;
  guestCount: number;
  status: "scheduled" | "picked_up" | "dropped" | "cancelled";
  eventGuestIds?: Array<{ guestId?: { name?: string; mobile?: string } }>;
}

interface DriverPortalData {
  driver: {
    name: string;
    phone: string;
    vehicleType: string;
    vehicleNumber?: string;
    seatCapacity: number;
  };
  trips: DriverTrip[];
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function DriverPortalPage() {
  const params = useParams();
  const token = String(params?.token ?? "");
  const [data, setData] = useState<DriverPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingTripId, setUpdatingTripId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/v1/driver/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Invalid driver link");
      } else {
        setData(json.data);
      }
    } catch {
      setError("Could not connect to server");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (tripId: string, action: "picked_up" | "dropped") => {
    setUpdatingTripId(tripId);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/v1/driver/${encodeURIComponent(token)}/trips/${encodeURIComponent(tripId)}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Update failed");
      } else {
        await load();
      }
    } catch {
      setError("Network error while updating trip");
    } finally {
      setUpdatingTripId(null);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-[#FBF7EF] flex items-center justify-center text-sm text-[#6a6168]">Loading driver trips...</div>;
  }

  return (
    <div className="min-h-screen bg-[#FBF7EF] text-[#252126] px-4 py-6">
      <div className="max-w-lg mx-auto space-y-4">
        <div className="rounded-2xl bg-[#42091D] text-white p-5 shadow-md">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#C5A059] font-semibold">
            <Car className="w-4 h-4" /> NimantranAI Driver Portal
          </div>
          <h1 className="text-xl font-bold mt-1">{data?.driver.name ?? "Driver"}</h1>
          <p className="text-xs text-[#FBF7EF]/80 mt-0.5">
            {data?.driver.vehicleType.replace(/_/g, " ")} • {data?.driver.seatCapacity} seats • Arrive 30 min before landing/pickup
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{error}</div>
        )}

        {!data || data.trips.length === 0 ? (
          <div className="rounded-2xl border border-[#e8dfd1] bg-white p-8 text-center text-sm text-[#6a6168]">
            No trips assigned right now.
          </div>
        ) : (
          data.trips.map((trip) => {
            const id = String(trip.id ?? trip._id ?? "");
            const guestNames = (trip.eventGuestIds ?? [])
              .map((g) => g.guestId?.name)
              .filter(Boolean)
              .join(", ");

            return (
              <div key={id} className="rounded-2xl border border-[#e8dfd1] bg-white p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#780B2C]">
                    {trip.legType.replace(/_/g, " ")}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      trip.status === "dropped"
                        ? "bg-emerald-100 text-emerald-700"
                        : trip.status === "picked_up"
                          ? "bg-sky-100 text-sky-700"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {trip.status.replace("_", " ")}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#780B2C] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#780B2C]">
                        Dispatch / Reach by: {new Date(trip.dispatchAt).toLocaleString()} (30m early)
                      </p>
                      <p className="text-[#6a6168]">
                        Landing / Pickup: {new Date(trip.landingOrScheduledAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#8c6239] shrink-0 mt-0.5" />
                    <p>
                      <strong>{trip.pickupLocation}</strong> → <strong>{trip.dropLocation}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[#6a6168]">
                    <Users className="w-4 h-4 shrink-0" />
                    <span>
                      {trip.guestCount} guest(s){guestNames ? `: ${guestNames}` : ""}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={updatingTripId === id || trip.status === "picked_up" || trip.status === "dropped"}
                    onClick={() => handleAction(id, "picked_up")}
                    className="rounded-xl bg-[#780B2C] py-2.5 text-xs font-semibold text-white hover:bg-[#5E0822] disabled:opacity-40"
                  >
                    Picked Up
                  </button>
                  <button
                    type="button"
                    disabled={updatingTripId === id || trip.status === "dropped"}
                    onClick={() => handleAction(id, "dropped")}
                    className="rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Successfully Dropped
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
