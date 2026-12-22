"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";
import { apiClient } from "@/lib/api/client";
import type { Event } from "@/types/event";

export interface SystemCardTemplateItem {
  id: string;
  slug: string;
  category: "wedding" | "corporate" | "spiritual";
  name: string;
  layoutId: string;
  theme: {
    bgColor: string;
    cardColor: string;
    accentColor: string;
    textColor: string;
    borderColor: string;
  };
  supportedFields: string[];
  supportedLanguages: string[];
}

interface CardFieldValues {
  hostNames: string;
  eventTitle: string;
  dateText: string;
  timeText: string;
  venueText: string;
  mapUrl: string;
  functionsText: string;
  customMessage: string;
  speakerLine: string;
  dressCode: string;
  sevadarContact: string;
}

export function CardGalleryEditor({
  event,
  onSaved,
}: {
  event: Event;
  onSaved?: () => void;
}) {
  const [templates, setTemplates] = useState<SystemCardTemplateItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [language, setLanguage] = useState<"en" | "hi" | "bilingual">("bilingual");
  const [personalizeName, setPersonalizeName] = useState(true);
  const [fields, setFields] = useState<CardFieldValues>(() => ({
    hostNames: event.hosts?.map((h) => h.name).filter(Boolean).join(" & ") || "",
    eventTitle: event.name || "",
    dateText: event.startDate ? new Date(event.startDate).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "",
    timeText: event.startDate ? new Date(event.startDate).toLocaleTimeString("en-IN", { timeStyle: "short" }) : "",
    venueText: [event.venue?.name, event.venue?.city].filter(Boolean).join(", "),
    mapUrl: event.venue?.googleMapsUrl || "",
    functionsText: event.sessions?.map((s) => s.name).join(", ") || "",
    customMessage: "",
    speakerLine: "",
    dressCode: event.dressCode || "",
    sevadarContact: event.contactPersons?.[0] ? `${event.contactPersons[0].name} (${event.contactPersons[0].phone || ""})` : "",
  }));

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const savedCard = (event as Event & {
    invitationCard?: {
      templateId?: string;
      language?: "en" | "hi" | "bilingual";
      personalizeName?: boolean;
      fieldValues?: Partial<CardFieldValues>;
    };
  }).invitationCard;

  useEffect(() => {
    setLoading(true);
    apiClient
      .get<SystemCardTemplateItem[]>(`/api/v1/invitations/system-templates?category=${encodeURIComponent(event.category || "wedding")}`)
      .then((res) => {
        const list = res.data || [];
        setTemplates(list);
        if (savedCard?.templateId && list.some((t) => t.id === savedCard.templateId)) {
          setSelectedId(savedCard.templateId);
        } else if (list.length > 0) {
          let preferred: string | null = null;
          try { preferred = sessionStorage.getItem("nimantran.design"); } catch { /* Storage disabled */ }
          setSelectedId((list.find(item => item.slug === preferred) ?? list[0]).id);
        }
        if (savedCard?.language) setLanguage(savedCard.language);
        if (savedCard?.personalizeName !== undefined) setPersonalizeName(savedCard.personalizeName);
        if (savedCard?.fieldValues) {
          setFields((prev) => ({ ...prev, ...savedCard.fieldValues }));
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [event.category, event.id, savedCard]);

  const activeTemplate = templates.find((t) => t.id === selectedId) ?? templates[0];
  const category = activeTemplate?.category ?? "wedding";

  const [needsResendConfirm, setNeedsResendConfirm] = useState(false);

  async function handleSave(allowUpdateAfterSend = false) {
    if (!activeTemplate) return;
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    setNeedsResendConfirm(false);
    try {
      await apiClient.patch(`/api/v1/invitations/event-card/${event.id}`, {
        templateId: activeTemplate.id,
        language,
        personalizeName,
        allowUpdateAfterSend,
        fieldValues: {
          ...fields,
          mapUrl: fields.mapUrl.trim() || undefined,
        },
      });
      setSaveMsg(allowUpdateAfterSend ? "Updated card saved for resend campaigns." : "Invitation card saved to event.");
      onSaved?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save card";
      if (msg.toLowerCase().includes("already been scheduled or sent")) {
        setNeedsResendConfirm(true);
      }
      setSaveErr(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleRenderPngPreview() {
    if (!activeTemplate) return;
    setPreviewLoading(true);
    try {
      const res = await apiClient.post<{ dataUrl: string }>("/api/v1/invitations/system-templates/preview", {
        templateId: activeTemplate.id,
        eventId: event.id,
        language,
        personalizeName,
        sampleGuestName: "Rajeev Sharma",
        fieldValues: { ...fields, mapUrl: fields.mapUrl.trim() || undefined },
      });
      setPngPreviewUrl(res.data.dataUrl);
    } catch {
      // ignore preview errors
    } finally {
      setPreviewLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading sample cards...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Category-filtered gallery */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
            Sample Cards ({category})
          </span>
          <span className="text-[11px] text-slate-500">{templates.length} designs available</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {templates.map((tpl) => {
            const selected = tpl.id === activeTemplate?.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setSelectedId(tpl.id);
                  setPngPreviewUrl(null);
                }}
                className={`rounded-xl border p-2 text-left transition cursor-pointer ${
                  selected ? "border-indigo-600 ring-2 ring-indigo-200 bg-indigo-50/40" : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div
                  className="h-12 w-full rounded-lg p-1.5 flex items-center justify-center mb-1.5"
                  style={{ backgroundColor: tpl.theme.bgColor }}
                >
                  <div
                    className="w-full h-full rounded border flex items-center justify-center text-[10px] font-bold"
                    style={{
                      backgroundColor: tpl.theme.cardColor,
                      borderColor: tpl.theme.borderColor,
                      color: tpl.theme.accentColor,
                    }}
                  >
                    {selected && <Check className="w-3 h-3 mr-1" />}
                    Preview
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-slate-800 truncate">{tpl.name}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Preview + Editor */}
      {activeTemplate && (
        <div className="grid gap-4 md:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          {/* Form Fields */}
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as "en" | "hi" | "bilingual")}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              >
                <option value="bilingual">English + Hindi</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer">
              <span className="font-medium text-slate-700">Personalize guest name on card image</span>
              <input
                type="checkbox"
                checked={personalizeName}
                onChange={(e) => setPersonalizeName(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
            </label>

            <input
              type="text"
              maxLength={200}
              value={fields.eventTitle}
              onChange={(e) => setFields((f) => ({ ...f, eventTitle: e.target.value }))}
              placeholder={category === "corporate" ? "Event Title *" : category === "spiritual" ? "Programme Title *" : "Couple / Event Title *"}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <input
              type="text"
              maxLength={200}
              value={fields.hostNames}
              onChange={(e) => setFields((f) => ({ ...f, hostNames: e.target.value }))}
              placeholder={category === "corporate" ? "Organization Name" : category === "spiritual" ? "Trust / Organizer Name" : "Host / Family Names"}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                maxLength={120}
                value={fields.dateText}
                onChange={(e) => setFields((f) => ({ ...f, dateText: e.target.value }))}
                placeholder="Date"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <input
                type="text"
                maxLength={120}
                value={fields.timeText}
                onChange={(e) => setFields((f) => ({ ...f, timeText: e.target.value }))}
                placeholder="Time"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <input
              type="text"
              maxLength={250}
              value={fields.venueText}
              onChange={(e) => setFields((f) => ({ ...f, venueText: e.target.value }))}
              placeholder="Venue & City"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <input
              type="text"
              maxLength={400}
              value={fields.functionsText}
              onChange={(e) => setFields((f) => ({ ...f, functionsText: e.target.value }))}
              placeholder="Functions / Schedule"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
            {category === "corporate" && (
              <input
                type="text"
                maxLength={200}
                value={fields.speakerLine}
                onChange={(e) => setFields((f) => ({ ...f, speakerLine: e.target.value }))}
                placeholder="Speakers / Dress Code"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
            )}
            {category === "spiritual" && (
              <input
                type="text"
                maxLength={200}
                value={fields.sevadarContact}
                onChange={(e) => setFields((f) => ({ ...f, sevadarContact: e.target.value }))}
                placeholder="Sevadar / Contact Line"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
            )}
            <input
              type="text"
              maxLength={500}
              value={fields.customMessage}
              onChange={(e) => setFields((f) => ({ ...f, customMessage: e.target.value }))}
              placeholder="Custom message (optional)"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSave(false)}
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Saving..." : "Save Card to Event"}
              </button>
              {needsResendConfirm && (
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  disabled={saving}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                >
                  Update Card for Resend
                </button>
              )}
              <button
                type="button"
                onClick={handleRenderPngPreview}
                disabled={previewLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {previewLoading ? "Rendering..." : "Preview PNG"}
              </button>
            </div>
            {saveMsg && <p className="text-[11px] text-emerald-700 font-medium">{saveMsg}</p>}
            {saveErr && <p className="text-[11px] text-rose-600">{saveErr}</p>}
          </div>

          {/* Live Card Preview */}
          <div className="flex flex-col items-center justify-center">
            {pngPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pngPreviewUrl} alt="WhatsApp PNG preview" className="max-h-72 rounded-xl shadow-md border border-slate-200" />
            ) : (
              <div className="w-full max-w-[260px] rounded-xl p-2.5 shadow-md" style={{ backgroundColor: activeTemplate.theme.bgColor }}>
                <div
                  className="rounded-lg border-2 p-4 text-center space-y-2"
                  style={{
                    backgroundColor: activeTemplate.theme.cardColor,
                    borderColor: activeTemplate.theme.borderColor,
                    color: activeTemplate.theme.textColor,
                  }}
                >
                  <p className="text-[9px] font-bold tracking-widest uppercase" style={{ color: activeTemplate.theme.accentColor }}>
                    {category === "corporate" ? "OFFICIAL INVITATION" : category === "spiritual" ? "|| SACRED INVITATION ||" : "|| SHREE GANESHAYA NAMAH ||"}
                  </p>
                  <p className="text-[11px] italic">{fields.hostNames || "Host Name"}</p>
                  {personalizeName && (
                    <p className="text-xs font-bold" style={{ color: activeTemplate.theme.accentColor }}>
                      {"{{Guest Name}}"}
                    </p>
                  )}
                  <p className="text-base font-bold leading-tight" style={{ color: activeTemplate.theme.accentColor }}>
                    {fields.eventTitle || "Event Title"}
                  </p>
                  <p className="text-[11px] font-semibold">
                    {[fields.dateText, fields.timeText].filter(Boolean).join(" · ")}
                  </p>
                  {fields.functionsText && (
                    <div
                      className="rounded border px-2 py-1 text-[10px] bg-white/80"
                      style={{ borderColor: activeTemplate.theme.borderColor }}
                    >
                      {fields.functionsText}
                    </div>
                  )}
                  {fields.venueText && <p className="text-[11px]">{fields.venueText}</p>}
                  {fields.customMessage && <p className="text-[10px] italic">{fields.customMessage}</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
