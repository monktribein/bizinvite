"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { CallOutcome, followUpApi, RsvpCall, StayChoice } from "@/lib/api/follow-up";
import { apiErrorMessage } from "@/lib/utils/api-error";
import { formatDate } from "@/lib/utils/formatters";

const OUTCOMES: Record<CallOutcome["outcome"], string> = { attending: "Yes, coming", declined: "No", maybe: "Maybe", no_answer: "No answer" };

/** Guests who still have not confirmed one day before their function. */
export function CallList({ eventId, canUpdate }: { eventId: string; canUpdate: boolean }) {
  const [active, setActive] = useState<RsvpCall | null>(null);
  const { data: calls = [] } = useQuery({ queryKey: ["rsvp_calls", eventId], queryFn: () => followUpApi.calls(eventId), refetchInterval: 60_000 });
  if (calls.length === 0) return null;
  const pending = calls.filter((c) => c.status === "pending");

  return (
    <Card className="mb-6">
      <CardHeader title="Guests to call" subtitle={pending.length ? `${pending.length} still to confirm by phone` : "Everyone on this list has answered"} />
      <CardContent className="p-0">
        <ul className="divide-y divide-slate-100">
          {calls.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
              <div>
                <p className="font-semibold text-slate-900">{c.guestName}</p>
                <p className="text-slate-600">
                  {c.functionName}, {formatDate(c.functionAt)}
                  {c.callCount > 0 && ` · called ${c.callCount} time${c.callCount === 1 ? "" : "s"}${c.outcome ? `, ${OUTCOMES[c.outcome].toLowerCase()}` : ""}`}
                </p>
                {c.notes && <p className="text-slate-500">{c.notes}</p>}
              </div>
              {c.status === "pending" ? (
                <div className="flex items-center gap-2">
                  <a href={`tel:${c.mobile}`} className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#d9cfc1] px-3 font-medium text-[#252126] hover:bg-[#FBF7EF]">
                    <Phone className="h-3.5 w-3.5" /> {c.mobile}
                  </a>
                  {canUpdate && (
                    <Button size="sm" onClick={() => setActive(c)}>
                      Save answer
                    </Button>
                  )}
                </div>
              ) : (
                <span className="font-medium text-emerald-700">{c.status === "replied" ? "Already answered" : "Done"}</span>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
      {active && <OutcomeForm call={active} onClose={() => setActive(null)} />}
    </Card>
  );
}

function OutcomeForm({ call, onClose }: { call: RsvpCall; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<CallOutcome["outcome"]>("attending");
  const [count, setCount] = useState(1);
  const [sessionIds, setSessionIds] = useState(call.functions.map((f) => f.id));
  const [stay, setStay] = useState<StayChoice | "">("");
  const [notes, setNotes] = useState("");
  const save = useMutation({
    mutationFn: () =>
      followUpApi.saveOutcome(call.id, {
        outcome,
        notes: notes.trim() || undefined,
        ...(outcome === "attending" ? { count, sessionIds: call.functions.length ? sessionIds : undefined, stay: stay || undefined } : {}),
      }),
    onSuccess: () => {
      for (const key of ["rsvp_calls", "rsvps", "rsvp_summary", "rsvp_function_summary", "guests"]) queryClient.invalidateQueries({ queryKey: [key] });
      onClose();
    },
  });

  return (
    <Modal isOpen onClose={onClose} title={`Call with ${call.guestName}`} description={call.mobile} maxWidth="md">
      <form
        className="space-y-4 text-xs text-slate-800"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1.5 font-semibold">What did they say?</legend>
          {(Object.keys(OUTCOMES) as CallOutcome["outcome"][]).map((o) => (
            <label key={o} className="flex items-center gap-1.5">
              <input type="radio" name="outcome" checked={outcome === o} onChange={() => setOutcome(o)} /> {OUTCOMES[o]}
            </label>
          ))}
        </fieldset>
        {outcome === "attending" && (
          <>
            <Input label={`People coming (up to ${call.maxPeople})`} type="number" min={1} max={call.maxPeople} required value={count} onChange={(e) => setCount(Number(e.target.value))} />
            {call.functions.length > 1 && (
              <fieldset className="flex flex-wrap gap-4">
                <legend className="mb-1.5 font-semibold">Functions they will join</legend>
                {call.functions.map((f) => (
                  <label key={f.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={sessionIds.includes(f.id)}
                      onChange={(e) => setSessionIds(e.target.checked ? [...sessionIds, f.id] : sessionIds.filter((id) => id !== f.id))}
                    />
                    {f.name}
                  </label>
                ))}
              </fieldset>
            )}
            <label className="block font-semibold">
              Accommodation or transportation
              <select value={stay} onChange={(e) => setStay(e.target.value as StayChoice | "")} className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal">
                <option value="">Not asked</option>
                <option value="accommodation">Accommodation</option>
                <option value="transport">Transportation</option>
                <option value="both">Both</option>
                <option value="none">Not needed</option>
              </select>
            </label>
          </>
        )}
        <Input label="Note (optional)" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
        {save.error && (
          <p role="alert" className="text-rose-700">
            {apiErrorMessage(save.error, "Could not save the answer.")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" size="sm" isLoading={save.isPending}>
            Save answer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
