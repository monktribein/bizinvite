"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/context";
import { useEvents } from "@/hooks/useEvents";
import { getRoleDisplayName } from "@/lib/auth/permissions";
import { WhatsAppIndicator } from "./WhatsAppIndicator";
import {
  Menu,
  Building2,
  Calendar,
  LogOut,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";

interface HeaderProps {
  onOpenMobileSidebar: () => void;
}

export function Header({ onOpenMobileSidebar }: HeaderProps) {
  const { user, organization, logout, currentEventId, setCurrentEventId } = useAuth();
  const { events } = useEvents();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Keep the selected event valid: fall back to the first real event when none (or a stale id) is selected
  useEffect(() => {
    if (events.length > 0 && !events.some((evt) => evt.id === currentEventId)) {
      setCurrentEventId(events[0].id);
    }
  }, [events, currentEventId, setCurrentEventId]);

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-[#e8dfd1] bg-white/95 px-4 md:px-6 backdrop-blur-xs">
      {/* Left: Mobile Toggle & Context Selectors */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileSidebar}
          className="rounded-lg p-2 text-[#574f55] hover:bg-[#FBF7EF] lg:hidden cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Current Organization Badge */}
        <div className="hidden sm:flex items-center gap-2 rounded-xl bg-[#FBF7EF] px-3 py-1.5 border border-[#e8dfd1]">
          <Building2 className="w-3.5 h-3.5 text-[#780B2C]" />
          <span className="text-xs font-semibold text-[#252126]">
            {organization?.name || "Aura Events & Hospitality"}
          </span>
          <span className="rounded bg-[#780B2C]/10 px-1.5 py-0.2 text-[10px] font-bold text-[#780B2C] uppercase">
            {organization?.plan || "Enterprise"}
          </span>
        </div>

        {/* Event Context Selector */}
        {events && events.length > 0 ? (
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                aria-label="Active Event Scope"
                value={currentEventId || events[0]?.id}
                onChange={(e) => setCurrentEventId(e.target.value)}
                className="appearance-none rounded-xl border border-[#e8dfd1] bg-[#FBF7EF]/70 pl-8 pr-8 py-1.5 text-xs font-medium text-[#252126] hover:bg-[#FBF7EF] focus:outline-none focus:ring-2 focus:ring-[#780B2C] cursor-pointer"
              >
                {events.map((evt) => (
                  <option key={evt.id} value={evt.id}>
                    {evt.name}
                  </option>
                ))}
              </select>
              <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#780B2C]" />
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>
        ) : (
          <Link
            href="/dashboard/events"
            className="hidden sm:flex items-center gap-1.5 rounded-xl border border-dashed border-[#C5A059] bg-[#FBF7EF]/60 px-2.5 py-1 text-xs font-medium text-[#574f55] hover:border-[#780B2C] hover:text-[#780B2C] transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-[#8c6239]" />
            <span>No Events (Create One)</span>
          </Link>
        )}
      </div>

      {/* Right: WhatsApp Health, User Menu */}
      <div className="flex items-center gap-3">
        {/* WhatsApp Channel Indicator */}
        <WhatsAppIndicator variant="pill" />

        {/* User Profile Dropdown */}
        <div className="relative">
          <button
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-[#FBF7EF] transition-colors cursor-pointer"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#780B2C] text-xs font-bold text-[#FBF7EF] ring-1 ring-[#C5A059]/40 shadow-xs">
              {user?.name?.slice(0, 2).toUpperCase() || "KM"}
            </div>
            <div className="hidden text-left sm:block">
              <p className="text-xs font-semibold text-[#252126] leading-tight">
                {user?.name || "Kabir Malhotra"}
              </p>
              <p className="text-[10px] text-[#6a6168] font-medium leading-none">
                {user?.role ? getRoleDisplayName(user.role) : "Organization Owner"}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#e8dfd1] bg-white p-2 shadow-xl z-50 animate-in fade-in zoom-in-95 duration-100">
              <div className="px-3 py-2 border-b border-[#f0e9dd] mb-1">
                <p className="text-xs font-semibold text-[#252126]">{user?.name || "User"}</p>
                <p className="text-xs text-[#6a6168] truncate">{user?.email || ""}</p>
                <div className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-[#780B2C]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>{user?.role ? getRoleDisplayName(user.role) : "Owner"}</span>
                </div>
              </div>

              <button
                onClick={() => {
                  setIsUserMenuOpen(false);
                  logout();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
