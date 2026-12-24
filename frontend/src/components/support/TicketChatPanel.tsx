"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/api/client";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Clock, Send, CheckCircle2, Lock } from "lucide-react";

export interface SupportTicketItem {
  id?: string;
  _id?: string;
  ticketNumber: string;
  organizationId: string;
  createdByName: string;
  createdByEmail: string;
  packageName?: string;
  category: string;
  suggestionId?: string;
  subject: string;
  description: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "assigned" | "in_progress" | "resolved" | "closed";
  assignedToUserId?: string;
  assignedToName?: string;
  chatExpiresAt: string;
  messageCount?: number;
  createdAt: string;
}

interface SupportMessageItem {
  id?: string;
  _id?: string;
  senderName: string;
  senderRole: "organizer" | "admin" | "support";
  body: string;
  createdAt: string;
}

interface TicketMessagesResponse {
  ticket: SupportTicketItem;
  messages: SupportMessageItem[];
  chatActive: boolean;
  daysRemaining: number;
}

export function getTicketId(t: SupportTicketItem): string {
  return String(t.id ?? t._id ?? "");
}

export function statusBadgeVariant(status: SupportTicketItem["status"]) {
  switch (status) {
    case "resolved":
      return "success" as const;
    case "in_progress":
      return "info" as const;
    case "assigned":
      return "warning" as const;
    case "closed":
      return "outline" as const;
    default:
      return "danger" as const;
  }
}

export function TicketChatPanel({
  ticket,
  canManageStatus = false,
  onTicketUpdated,
}: {
  ticket: SupportTicketItem;
  canManageStatus?: boolean;
  onTicketUpdated?: () => void;
}) {
  const ticketId = getTicketId(ticket);
  const [thread, setThread] = useState<TicketMessagesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    if (!ticketId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<TicketMessagesResponse>(`/api/v1/support/tickets/${ticketId}/messages`);
      if (res.data) setThread(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chat messages");
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await apiClient.post(`/api/v1/support/tickets/${ticketId}/messages`, { body: reply.trim() });
      setReply("");
      await loadMessages();
      onTicketUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (status: SupportTicketItem["status"]) => {
    setError(null);
    try {
      await apiClient.patch(`/api/v1/support/tickets/${ticketId}/status`, { status });
      await loadMessages();
      onTicketUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update ticket status");
    }
  };

  const currentTicket = thread?.ticket ?? ticket;
  const chatActive = thread?.chatActive ?? true;

  return (
    <Card className="flex flex-col h-full">
      <CardHeader
        title={`${currentTicket.ticketNumber} · ${currentTicket.subject}`}
        subtitle={
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <Badge variant={statusBadgeVariant(currentTicket.status)}>{currentTicket.status.replace("_", " ")}</Badge>
            <span>Category: {currentTicket.category.replace(/_/g, " ")}</span>
            {currentTicket.assignedToName && <span>Assigned to: {currentTicket.assignedToName}</span>}
            <span className="inline-flex items-center gap-1 text-[#780B2C] font-medium">
              <Clock className="w-3.5 h-3.5" />
              {chatActive
                ? `7-day chat active (${thread?.daysRemaining ?? 7}d left)`
                : "7-day chat window closed"}
            </span>
          </div>
        }
        action={
          <div className="flex items-center gap-2">
            {canManageStatus && currentTicket.status !== "resolved" && currentTicket.status !== "closed" && (
              <Button size="sm" variant="secondary" onClick={() => handleStatusChange("resolved")}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
              </Button>
            )}
            {currentTicket.status !== "closed" && (
              <Button size="sm" variant="outline" onClick={() => handleStatusChange("closed")}>
                Close
              </Button>
            )}
          </div>
        }
      />

      <CardContent className="flex-1 flex flex-col gap-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>
        )}

        <div className="flex-1 min-h-[260px] max-h-[420px] overflow-y-auto space-y-3 rounded-xl bg-[#FBF7EF]/60 border border-[#e8dfd1] p-4">
          {loading ? (
            <p className="text-xs text-[#6a6168] text-center py-8">Loading 7-day chat history...</p>
          ) : !thread || thread.messages.length === 0 ? (
            <p className="text-xs text-[#6a6168] text-center py-8">No messages yet.</p>
          ) : (
            thread.messages.map((msg, idx) => {
              const isStaff = msg.senderRole === "admin" || msg.senderRole === "support";
              return (
                <div key={msg.id ?? msg._id ?? idx} className={`flex flex-col ${isStaff ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                      isStaff
                        ? "bg-[#780B2C] text-white"
                        : "bg-white text-[#252126] border border-[#e8dfd1]"
                    }`}
                  >
                    <div className={`text-[11px] font-semibold mb-1 ${isStaff ? "text-[#FBF7EF]/80" : "text-[#780B2C]"}`}>
                      {msg.senderName} • {msg.senderRole}
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                  </div>
                  <span className="mt-1 text-[10px] text-[#6a6168]">
                    {new Date(msg.createdAt).toLocaleString()}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {chatActive ? (
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="Write a message (retained for 7 days)..."
              className="flex-1 rounded-xl border border-[#d9cfc1] bg-white px-3.5 py-2 text-sm text-[#252126] focus:outline-none focus:ring-2 focus:ring-[#780B2C]"
            />
            <Button type="submit" isLoading={sending} disabled={!reply.trim()}>
              <Send className="w-4 h-4" /> Send
            </Button>
          </form>
        ) : (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[#e8dfd1] bg-[#FBF7EF] px-4 py-3 text-xs text-[#6a6168]">
            <Lock className="w-3.5 h-3.5" />
            <span>This ticket&apos;s 7-day chat window has ended or the ticket is closed.</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
