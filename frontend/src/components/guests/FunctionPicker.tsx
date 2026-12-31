"use client";

import React from "react";
import { EventSession } from "@/types/event";
import { formatDate } from "@/lib/utils/formatters";

/** Which functions a guest is invited to. `null` means every function, including ones added later. */
export function FunctionPicker({
  sessions,
  value,
  onChange,
}: {
  sessions: EventSession[];
  value: string[] | null;
  onChange: (next: string[] | null) => void;
}) {
  const active = sessions.filter((s) => s.status !== "cancelled");
  if (active.length === 0) return null;

  return (
    <fieldset className="space-y-2">
      <legend className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">Invited to</legend>
      <div className="flex flex-wrap gap-4 text-xs text-slate-700">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="radio" checked={value === null} onChange={() => onChange(null)} /> All functions
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="radio" checked={value !== null} onChange={() => onChange(value ?? [])} /> Only these
        </label>
      </div>
      {value !== null && (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {active.map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={value.includes(s.id)}
                onChange={(e) => onChange(e.target.checked ? [...value, s.id] : value.filter((id) => id !== s.id))}
              />
              <span>
                <span className="font-semibold text-slate-900">{s.name}</span>
                <span className="block text-[10px] text-slate-500">{formatDate(s.startTime)}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
