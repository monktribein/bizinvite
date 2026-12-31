"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useEvents } from "@/hooks/useEvents";
import { functionsApi, FunctionInput } from "@/lib/api/functions";
import { Event, EventSession } from "@/types/event";

/** An ISO time as the value of a datetime-local input. */
function toLocal(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const toIso = (local: string) => new Date(local).toISOString();

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Please try again.");

/** Edit an event's details, customer care numbers and functions after it has been created. */
export function EditEventModal({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const { events } = useEvents();
  const event = events.find((e) => e.id === eventId);
  if (!event) return null;
  return (
    <Modal isOpen onClose={onClose} title={`Edit ${event.name}`} maxWidth="3xl">
      <div className="space-y-6">
        <DetailsForm event={event} />
        <Functions event={event} />
      </div>
    </Modal>
  );
}

function DetailsForm({ event }: { event: Event }) {
  const { updateEvent, isUpdating } = useEvents();
  const [name, setName] = useState(event.name);
  const [hosts, setHosts] = useState(event.hosts.map((h) => h.name).join(", "));
  const [startDate, setStartDate] = useState(toLocal(event.startDate));
  const [endDate, setEndDate] = useState(toLocal(event.endDate));
  const [rsvpDeadline, setRsvpDeadline] = useState(toLocal(event.rsvpDeadline));
  const [venueName, setVenueName] = useState(event.venue.name);
  const [city, setCity] = useState(event.venue.city);
  const [address, setAddress] = useState(event.venue.address);
  const [mapUrl, setMapUrl] = useState(event.venue.googleMapsUrl ?? "");
  const [contacts, setContacts] = useState(event.contactPersons.map((c) => ({ ...c })));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const setContact = (i: number, patch: Partial<(typeof contacts)[number]>) =>
    setContacts((list) => list.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (new Date(endDate) < new Date(startDate)) return setStatus({ ok: false, text: "The end must be after the start." });
    if (new Date(rsvpDeadline) > new Date(endDate)) return setStatus({ ok: false, text: "The RSVP deadline must be before the event ends." });
    try {
      await updateEvent({
        id: event.id,
        updates: {
          name: name.trim(),
          hosts: hosts
            .split(",")
            .map((h) => h.trim())
            .filter(Boolean)
            .map((h) => event.hosts.find((existing) => existing.name === h) ?? { name: h, relationship: "Host" }),
          startDate: toIso(startDate),
          endDate: toIso(endDate),
          rsvpDeadline: toIso(rsvpDeadline),
          venue: {
            name: venueName.trim(),
            city: city.trim(),
            address: address.trim(),
            googleMapsUrl: mapUrl.trim() || undefined,
            gateNotes: event.venue.gateNotes,
          },
          contactPersons: contacts
            .filter((c) => c.name.trim() && c.phone.trim())
            .map((c) => ({ name: c.name.trim(), phone: c.phone.trim(), role: c.role || "Customer Care" })),
        },
      });
      setStatus({ ok: true, text: "Event saved." });
    } catch (err) {
      setStatus({ ok: false, text: message(err) });
    }
  };

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Event Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Host Names" value={hosts} onChange={(e) => setHosts(e.target.value)} helperText="Separate with commas; printed on cards" />
        <Input label="Starts" type="datetime-local" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <Input label="Ends" type="datetime-local" required value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        <Input label="RSVP Deadline" type="datetime-local" required value={rsvpDeadline} onChange={(e) => setRsvpDeadline(e.target.value)} />
        <Input label="Venue Name" required value={venueName} onChange={(e) => setVenueName(e.target.value)} />
        <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
        <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <Input
        label="Google Maps Link"
        type="url"
        value={mapUrl}
        onChange={(e) => setMapUrl(e.target.value)}
        helperText="Optional. When empty, guests get a map search for the address."
      />

      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Customer Care Numbers</p>
        <p className="text-xs text-slate-500">Guests see these and can call them about the venue, timings, pickup and drop.</p>
        {contacts.map((c, i) => (
          <div key={i} className="flex gap-2 items-center">
            <Input aria-label="Contact name" placeholder="Name" value={c.name} onChange={(e) => setContact(i, { name: e.target.value })} />
            <Input aria-label="Contact phone" placeholder="+91 ..." value={c.phone} onChange={(e) => setContact(i, { phone: e.target.value })} />
            <button type="button" aria-label="Remove number" onClick={() => setContacts((l) => l.filter((_, idx) => idx !== i))} className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => setContacts((l) => [...l, { name: "", phone: "", role: "Customer Care" }])}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Add number
        </Button>
      </div>

      {status && <p className={`text-xs ${status.ok ? "text-emerald-700" : "text-rose-600"}`}>{status.text}</p>}
      <div className="flex justify-end">
        <Button type="submit" size="sm" isLoading={isUpdating}>
          Save event
        </Button>
      </div>
    </form>
  );
}

function Functions({ event }: { event: Event }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Functions ({event.sessions.length})</p>
      {event.sessions.map((s) => (
        <FunctionRow key={s.id} event={event} session={s} />
      ))}
      {adding ? (
        <FunctionRow event={event} onDone={() => setAdding(false)} />
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Add function
        </Button>
      )}
    </div>
  );
}

/** One function; without `session` it is the form for a new one. */
function FunctionRow({ event, session, onDone }: { event: Event; session?: EventSession; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(session?.name ?? "");
  const [startTime, setStartTime] = useState(toLocal(session?.startTime ?? event.startDate));
  const [endTime, setEndTime] = useState(toLocal(session?.endTime ?? new Date(new Date(event.startDate).getTime() + 3 * 3600000).toISOString()));
  const [venueName, setVenueName] = useState(session?.venueName ?? "");
  const [venueAddress, setVenueAddress] = useState(session?.venueAddress ?? "");
  const [mapUrl, setMapUrl] = useState(session?.googleMapsUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const cancelled = session?.status === "cancelled";

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setStatus(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      if (done) setStatus({ ok: true, text: done });
    } catch (err) {
      setStatus({ ok: false, text: message(err) });
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (new Date(endTime) < new Date(startTime)) return setStatus({ ok: false, text: "The end must be after the start." });
    const input: FunctionInput = {
      name: name.trim(),
      startTime: toIso(startTime),
      endTime: toIso(endTime),
      venueName: venueName.trim(),
      venueAddress: venueAddress.trim(),
      googleMapsUrl: mapUrl.trim(),
    };
    void run(async () => {
      if (session) await functionsApi.update(session.id, input);
      else {
        await functionsApi.create(event.id, input);
        onDone?.();
      }
    }, "Saved.");
  };

  const viewCard = () =>
    run(async () => {
      const res = await functionsApi.cardImage(session!.id);
      window.open(URL.createObjectURL(res.data), "_blank");
    });

  return (
    <form onSubmit={save} className={`rounded-lg border border-slate-200 p-3 space-y-3 ${cancelled ? "bg-slate-50" : "bg-white"}`}>
      {cancelled && <p className="text-xs font-semibold text-rose-600">Cancelled: guests no longer see this function.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Input aria-label="Function name" placeholder="Haldi, Sangeet, Cocktail Party..." required value={name} onChange={(e) => setName(e.target.value)} />
        <Input aria-label="Starts" type="datetime-local" required value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        <Input aria-label="Ends" type="datetime-local" required value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        <Input aria-label="Venue for this function" placeholder={`Venue (default: ${event.venue.name})`} value={venueName} onChange={(e) => setVenueName(e.target.value)} />
        <Input aria-label="Address for this function" placeholder="Address" value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} />
        <Input aria-label="Google Maps link for this function" type="url" placeholder="Maps link (optional)" value={mapUrl} onChange={(e) => setMapUrl(e.target.value)} />
      </div>

      {session && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold">Invitation card:</span>
          <span>{session.hasCustomCard ? "your artwork" : "generated automatically"}</span>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void viewCard()}>
            View
          </Button>
          <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:bg-slate-50">
            {session.hasCustomCard ? "Replace" : "Upload your own"}
            <input
              type="file"
              accept="image/jpeg,image/png"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void run(() => functionsApi.uploadCard(session.id, file), "Card uploaded.");
              }}
            />
          </label>
          {session.hasCustomCard && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void run(() => functionsApi.removeCard(session.id), "Card removed.")}>
              Remove
            </Button>
          )}
        </div>
      )}

      {status && <p className={`text-xs ${status.ok ? "text-emerald-700" : "text-rose-600"}`}>{status.text}</p>}

      <div className="flex justify-end gap-2">
        {session ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Delete "${session.name}"?`)) void run(() => functionsApi.remove(session.id));
              }}
            >
              Delete
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (cancelled || window.confirm(`Cancel "${session.name}"? Invited guests' replies for it will be cancelled.`)) {
                  void run(() => functionsApi.update(session.id, { status: cancelled ? "scheduled" : "cancelled" }));
                }
              }}
            >
              {cancelled ? "Restore" : "Cancel function"}
            </Button>
          </>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            Discard
          </Button>
        )}
        <Button type="submit" size="sm" isLoading={busy}>
          {session ? "Save function" : "Add function"}
        </Button>
      </div>
    </form>
  );
}
