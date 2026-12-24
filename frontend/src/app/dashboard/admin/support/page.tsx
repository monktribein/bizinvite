"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/context";
import { apiClient } from "@/lib/api/client";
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
import Link from "next/link";
import { Headset, UserPlus, BarChart3, AlertCircle, ArrowLeft } from "lucide-react";

interface SupportStaffItem {
  id?: string;
  _id?: string;
  name: string;
  email: string;
  platformRole: string;
}

interface AdminInsights {
  byCategory: Array<{ category: string; count: number }>;
  byStatus: Array<{ status: string; count: number }>;
}

export default function AdminSupportDeskPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "PLATFORM_SUPER_ADMIN";

  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [staff, setStaff] = useState<SupportStaffItem[]>([]);
  const [insights, setInsights] = useState<AdminInsights | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketItem | null>(null);

  const [statusFilter, setStatusFilter] = useState("");
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [savingStaff, setSavingStaff] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    if (!isSuperAdmin) return;
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const [ticketsRes, staffRes, insightsRes] = await Promise.all([
        apiClient.get<SupportTicketItem[]>(`/api/v1/support/admin/tickets${qs}`),
        apiClient.get<SupportStaffItem[]>("/api/v1/support/admin/staff"),
        apiClient.get<AdminInsights>("/api/v1/support/admin/insights"),
      ]);
      const list = ticketsRes.data ?? [];
      setTickets(list);
      setStaff(staffRes.data ?? []);
      setInsights(insightsRes.data ?? null);
      if (list.length > 0 && !selectedTicket) {
        setSelectedTicket(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin support desk");
    }
  }, [isSuperAdmin, statusFilter, selectedTicket]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleAssign = async (ticketId: string, assignedToUserId: string) => {
    if (!assignedToUserId) return;
    setError(null);
    try {
      await apiClient.patch(`/api/v1/support/admin/tickets/${ticketId}/assign`, { assignedToUserId });
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign support person");
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStaff(true);
    setError(null);
    try {
      await apiClient.post("/api/v1/support/admin/staff", {
        name: staffName,
        email: staffEmail,
        password: staffPassword,
      });
      setStaffName("");
      setStaffEmail("");
      setStaffPassword("");
      setShowAddStaff(false);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create support specialist");
    } finally {
      setSavingStaff(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-rose-700">
          Platform Super Admin access required.
        </CardContent>
      </Card>
    );
  }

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
              <Headset className="w-6 h-6 text-[#780B2C]" />
              Admin Support Desk
            </h1>
            <p className="text-sm text-[#6a6168] mt-1">
              Review organizer tickets, assign support specialists, and track recurring feature issues (7-day chats).
            </p>
          </div>

          <Button variant="outline" onClick={() => setShowAddStaff((v) => !v)}>
            <UserPlus className="w-4 h-4" /> {showAddStaff ? "Close" : "Add Support Person"}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showAddStaff && (
        <Card>
          <CardHeader title="Create Support Specialist" subtitle="Support staff can log in and reply to tickets assigned by you." />
          <CardContent>
            <form onSubmit={handleCreateStaff} className="grid gap-4 sm:grid-cols-3 items-end">
              <Input label="Full Name" required value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="e.g. Riya Sharma" />
              <Input label="Email" type="email" required value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="riya@nimantranai.in" />
              <Input label="Temporary Password" type="password" required minLength={8} value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} placeholder="Min 8 characters" />
              <div className="sm:col-span-3 flex justify-end">
                <Button type="submit" isLoading={savingStaff}>Create Support User</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {insights && insights.byCategory.length > 0 && (
        <Card>
          <CardHeader
            title="Feature Issue Insights (Testing & Improvement)"
            subtitle="Most reported categories across customer plans"
            action={<BarChart3 className="w-4 h-4 text-[#780B2C]" />}
          />
          <CardContent className="flex flex-wrap gap-2">
            {insights.byCategory.map((item) => (
              <div
                key={item.category}
                className="rounded-xl border border-[#e8dfd1] bg-[#FBF7EF] px-3.5 py-2 text-xs text-[#252126]"
              >
                <span className="font-semibold">{item.category.replace(/_/g, " ")}</span>:{" "}
                <span className="font-bold text-[#780B2C]">{item.count}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3">
          <Card>
            <CardHeader
              title="All Organizer Tickets"
              subtitle={`${tickets.length} ticket(s)`}
              action={
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-[#d9cfc1] bg-white px-2.5 py-1 text-xs text-[#252126]"
                >
                  <option value="">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="assigned">Assigned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              }
            />
            <CardContent className="p-0 divide-y divide-[#f0e9dd]">
              {tickets.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6a6168]">No tickets match this filter.</div>
              ) : (
                tickets.map((t) => {
                  const id = getTicketId(t);
                  const active = selectedTicket && getTicketId(selectedTicket) === id;
                  return (
                    <div
                      key={id}
                      onClick={() => setSelectedTicket(t)}
                      className={`p-4 cursor-pointer transition-colors ${
                        active ? "bg-[#FBF7EF]" : "bg-white hover:bg-[#FBF7EF]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#780B2C]">{t.ticketNumber}</span>
                        <Badge variant={statusBadgeVariant(t.status)}>{t.status.replace("_", " ")}</Badge>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#252126] line-clamp-1">{t.subject}</p>
                      <p className="text-[11px] text-[#6a6168] mt-0.5">
                        {t.createdByName} ({t.packageName ?? "Active Plan"})
                      </p>
                      <div className="mt-2.5" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label="Assign Support Person"
                          value={t.assignedToUserId ?? ""}
                          onChange={(e) => handleAssign(id, e.target.value)}
                          className="w-full rounded-lg border border-[#d9cfc1] bg-white px-2.5 py-1.5 text-xs text-[#252126]"
                        >
                          <option value="">-- Assign Support Person --</option>
                          {staff.map((member) => {
                            const memberId = String(member.id ?? member._id ?? "");
                            return (
                              <option key={memberId} value={memberId}>
                                {member.name} ({member.platformRole === "PLATFORM_SUPER_ADMIN" ? "Admin" : "Support"})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-7">
          {selectedTicket ? (
            <TicketChatPanel ticket={selectedTicket} canManageStatus onTicketUpdated={loadAdminData} />
          ) : (
            <Card>
              <CardContent className="py-16 text-center text-xs text-[#6a6168]">
                Select a ticket to view the 7-day chat and update status.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
