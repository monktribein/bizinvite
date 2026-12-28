"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/context";
import { apiClient, ApiError } from "@/lib/api/client";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import {
  getTicketId,
  statusBadgeVariant,
  SupportTicketItem,
  TicketChatPanel,
} from "@/components/support/TicketChatPanel";
import { LifeBuoy, Plus, Sparkles, MessageSquare, AlertCircle, ShieldCheck, ArrowLeft } from "lucide-react";

interface ProblemSuggestion {
  id: string;
  title: string;
  defaultDescription: string;
  priority: "low" | "medium" | "high" | "urgent";
}

interface SupportCategory {
  id: string;
  label: string;
  description: string;
  suggestions: ProblemSuggestion[];
}

interface PlanSummary {
  hasActivePlan: boolean;
  status: string;
  planName: string;
  retentionDays: number;
}

export default function OrganizerSupportPage() {
  const { user } = useAuth();
  const isSupportStaff = user?.role === "PLATFORM_SUPPORT";

  const [plan, setPlan] = useState<PlanSummary | null>(null);
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketItem | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [category, setCategory] = useState("");
  const [suggestionId, setSuggestionId] = useState<string | undefined>(undefined);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const sugRes = await apiClient.get<{ categories: SupportCategory[]; retentionDays: number }>("/api/v1/support/suggestions");
      if (sugRes.data?.categories) {
        setCategories(sugRes.data.categories);
        if (!category && sugRes.data.categories.length > 0) {
          setCategory(sugRes.data.categories[0].id);
        }
      }

      if (isSupportStaff) {
        const assignedRes = await apiClient.get<SupportTicketItem[]>("/api/v1/support/assigned/tickets");
        const list = assignedRes.data ?? [];
        setTickets(list);
        if (list.length > 0 && !selectedTicket) setSelectedTicket(list[0]);
      } else {
        const [planRes, ticketsRes] = await Promise.all([
          apiClient.get<PlanSummary>("/api/v1/support/plan-status"),
          apiClient.get<SupportTicketItem[]>("/api/v1/support/tickets"),
        ]);
        if (planRes.data) setPlan(planRes.data);
        const list = ticketsRes.data ?? [];
        setTickets(list);
        if (list.length > 0 && !selectedTicket) setSelectedTicket(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load support data");
    }
  }, [isSupportStaff, category, selectedTicket]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeCategory = categories.find((c) => c.id === category);

  const handleSelectSuggestion = (s: ProblemSuggestion) => {
    setSuggestionId(s.id);
    setSubject(s.title);
    setDescription(s.defaultDescription);
    setPriority(s.priority);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post<SupportTicketItem>("/api/v1/support/tickets", {
        category,
        suggestionId,
        subject,
        description,
        priority,
      });
      setShowCreateForm(false);
      setSubject("");
      setDescription("");
      setSuggestionId(undefined);
      if (res.data) setSelectedTicket(res.data);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        const fieldMsgs = Object.values(err.fields).flat().filter(Boolean);
        setError(fieldMsgs.length > 0 ? fieldMsgs.join(" • ") : err.message);
      } else {
        setError(err instanceof Error ? err.message : "Failed to raise support ticket");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#780B2C] hover:underline mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#42091D] flex items-center gap-2">
              <LifeBuoy className="w-6 h-6 text-[#780B2C]" />
              {isSupportStaff ? "Assigned Support Tickets" : "Priority Support & Feature Help"}
            </h1>
            <p className="text-sm text-[#6a6168] mt-1">
              {isSupportStaff
                ? "Reply to tickets assigned to you by the Platform Admin. Chats stay active for 7 days."
                : "Raise an issue for any feature in your active plan. Every ticket includes a 7-day support chat."}
            </p>
          </div>

          {!isSupportStaff && (
            <Button onClick={() => setShowCreateForm((v) => !v)}>
              <Plus className="w-4 h-4" /> {showCreateForm ? "Close Form" : "Raise Support Ticket"}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!isSupportStaff && plan && !plan.hasActivePlan && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#252126]">Plan Status: {plan.status.replace(/_/g, " ")}</p>
              <p className="text-xs text-[#6a6168] mt-0.5">
                Activate your plan in Package &amp; Billing for full priority support, or click &ldquo;Raise Ticket&rdquo; to contact support now.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setShowCreateForm(true)}>
                <Plus className="w-4 h-4" /> Raise Ticket
              </Button>
              <Link href="/dashboard/billing">
                <Button>View Plans &amp; Billing</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {!isSupportStaff && plan?.hasActivePlan && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#C5A059]/40 bg-white px-4 py-3 text-xs text-[#252126]">
          <ShieldCheck className="w-4 h-4 text-[#780B2C]" />
          <span className="font-semibold">{plan.planName}</span>
          <Badge variant="success">Active</Badge>
          <span className="text-[#6a6168]">• 7-day ticket chat retention enabled</span>
        </div>
      )}

      {showCreateForm && !isSupportStaff && (
        <Card>
          <CardHeader
            title="Raise a Support Ticket"
            subtitle="Pick a feature category and click a suggested problem to auto-fill details."
          />
          <CardContent>
            <form onSubmit={handleCreateTicket} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-2">
                  1. Which feature are you having trouble with?
                </label>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {categories.map((cat) => (
                    <button
                      type="button"
                      key={cat.id}
                      onClick={() => {
                        setCategory(cat.id);
                        setSuggestionId(undefined);
                      }}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        category === cat.id
                          ? "border-[#780B2C] bg-[#780B2C]/6"
                          : "border-[#e8dfd1] bg-white hover:bg-[#FBF7EF]"
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#252126]">{cat.label}</p>
                      <p className="text-[11px] text-[#6a6168] mt-0.5">{cat.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              {activeCategory && activeCategory.suggestions.length > 0 && (
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-[#780B2C] uppercase tracking-wider mb-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#C5A059]" />
                    2. Quick Problem Suggestions (click to pre-fill)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {activeCategory.suggestions.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => handleSelectSuggestion(s)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          suggestionId === s.id
                            ? "border-[#780B2C] bg-[#780B2C] text-white"
                            : "border-[#C5A059]/60 bg-[#FBF7EF] text-[#252126] hover:border-[#780B2C]"
                        }`}
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Subject"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief summary of the issue"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-1.5">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as "low" | "medium" | "high" | "urgent")}
                    className="w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm text-[#252126] focus:outline-none focus:ring-2 focus:ring-[#780B2C]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#252126] uppercase tracking-wider mb-1.5">
                  Describe What Happened
                </label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share steps to reproduce, event/guest name, or any error message you saw..."
                  className="w-full rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-sm text-[#252126] focus:outline-none focus:ring-2 focus:ring-[#780B2C]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowCreateForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={submitting}>
                  Submit Ticket & Start 7-Day Chat
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3">
          <Card>
            <CardHeader title={isSupportStaff ? "Assigned Queue" : "Your Tickets"} subtitle={`${tickets.length} ticket(s)`} />
            <CardContent className="p-0 divide-y divide-[#f0e9dd]">
              {tickets.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6a6168]">
                  <MessageSquare className="w-8 h-8 mx-auto mb-2 text-[#C5A059]" />
                  No support tickets yet.
                </div>
              ) : (
                tickets.map((t) => {
                  const id = getTicketId(t);
                  const active = selectedTicket && getTicketId(selectedTicket) === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedTicket(t)}
                      className={`w-full text-left p-4 transition-colors ${
                        active ? "bg-[#FBF7EF]" : "bg-white hover:bg-[#FBF7EF]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#780B2C]">{t.ticketNumber}</span>
                        <Badge variant={statusBadgeVariant(t.status)}>{t.status.replace("_", " ")}</Badge>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#252126] line-clamp-1">{t.subject}</p>
                      <p className="mt-1 text-xs text-[#6a6168]">
                        {t.assignedToName ? `Assigned: ${t.assignedToName}` : "Waiting for admin assignment"}
                      </p>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-7">
          {selectedTicket ? (
            <TicketChatPanel
              ticket={selectedTicket}
              canManageStatus={isSupportStaff}
              onTicketUpdated={loadData}
            />
          ) : (
            <Card>
              <CardContent className="py-16 text-center text-xs text-[#6a6168]">
                Select a ticket from the left to view or reply in the 7-day support chat.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
