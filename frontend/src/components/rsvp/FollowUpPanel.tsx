"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { useCampaigns } from "@/hooks/useCampaigns";
import { FollowUpInput, followUpApi } from "@/lib/api/follow-up";
import { apiErrorMessage } from "@/lib/utils/api-error";
import { formatDate } from "@/lib/utils/formatters";

/** Reminders at 10, 5 and 2 days before each function, then a call list 1 day before. */
export function FollowUpPanel({ eventId, canEdit }: { eventId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const { templates } = useCampaigns(eventId);
  const { data } = useQuery({ queryKey: ["rsvp_follow_up", eventId], queryFn: () => followUpApi.settings(eventId) });
  const update = useMutation({
    mutationFn: (input: FollowUpInput) => followUpApi.update(eventId, input),
    onSuccess: (saved) => queryClient.setQueryData(["rsvp_follow_up", eventId], saved),
  });
  if (!data) return null;
  const approved = templates.filter((t) => t.approvalStatus === "APPROVED" && !t.mappingProblems?.length);

  const isPaxButton = (text: string) => /\d\s*(-|–|—|to)\s*\d+\s*(pax|people|persons?|guests?|members?)\b/i.test(text) || /\b(select|choose|pick)\b.*\b(functions?|pax)\b/i.test(text);
  const askAgain = [
    {
      field: "detailsTemplateId" as const,
      label: "People and functions",
      problem: data.detailsProblem,
      options: approved.filter((t) => t.buttons.some((b) => b.type === "QUICK_REPLY" && isPaxButton(b.text))),
    },
    {
      field: "stayTemplateId" as const,
      label: "Accommodation and transportation",
      problem: data.stayProblem,
      options: approved.filter((t) => t.buttons.some((b) => b.type === "FLOW")),
    },
  ];

  return (
    <Card className="mb-6">
      <CardHeader
        title="Automatic RSVP reminders"
        subtitle={`${data.waitingGuests} invited guest${data.waitingGuests === 1 ? " has" : "s have"} not confirmed. Yes or No stops the reminders for that guest.`}
      />
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-800">
            <input type="checkbox" checked={data.enabled} disabled={!canEdit || update.isPending} onChange={(e) => update.mutate({ enabled: e.target.checked })} />
            Send reminders
          </label>
          <label className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
            WhatsApp template
            <select
              value={data.templateId ?? ""}
              disabled={!canEdit || update.isPending}
              onChange={(e) => update.mutate({ templateId: e.target.value || null })}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
            >
              <option value="">Not chosen</option>
              {approved.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {data.enabled && !data.templateId && (
          <p className="text-xs text-amber-800">No WhatsApp reminders go out until you choose an approved template with Yes, No and Maybe buttons.</p>
        )}
        {(update.error || data.problem) && (
          <p role="alert" className="text-xs text-rose-700">
            {update.error ? apiErrorMessage(update.error, "Could not save.") : data.problem}
          </p>
        )}
        {data.enabled && (
          <fieldset className="space-y-2 border-t border-slate-100 pt-4">
            <legend className="sr-only">Guests who stop answering</legend>
            <p className="text-xs text-slate-700">
              If a guest says Yes but leaves a question unanswered for 24 hours, ask once more with a template:
            </p>
            <div className="flex flex-wrap gap-4">
              {askAgain.map(({ field, label, problem, options }) => (
                <label key={field} className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                  {label}
                  <select
                    value={data[field] ?? ""}
                    disabled={!canEdit || update.isPending}
                    onChange={(e) => update.mutate({ [field]: e.target.value || null })}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                  >
                    <option value="">Not chosen</option>
                    {options.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {problem && <span className="w-full text-rose-700">{problem}</span>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {data.enabled && data.schedule.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1 pr-4 font-medium">Function</th>
                  {data.schedule[0].reminders.map((r) => (
                    <th key={r.daysBefore} className="py-1 pr-4 font-medium">
                      {r.daysBefore} days before
                    </th>
                  ))}
                  <th className="py-1 font-medium">Call, 1 day before</th>
                </tr>
              </thead>
              <tbody>
                {data.schedule.map((fn) => (
                  <tr key={`${fn.functionName}-${fn.startTime}`} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 pr-4 font-semibold">{fn.functionName}</td>
                    {fn.reminders.map((r) => (
                      <td key={r.daysBefore} className="py-1.5 pr-4">
                        {formatDate(r.at)}
                      </td>
                    ))}
                    <td className="py-1.5">{formatDate(fn.callAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Sent at 10:00 AM. Each guest follows the next function they are invited to, so reminders continue until their last function.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
