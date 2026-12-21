"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Film, Sparkles, Volume2 } from "lucide-react";
import { apiClient } from "@/lib/api/client";

export default function PersonalizedVideoPage() {
  const [guestName, setGuestName] = useState("Rahul");
  const [eventTitle, setEventTitle] = useState("Aarav & Meera's Wedding");
  const [language, setLanguage] = useState<"en" | "hi">("hi");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    usedElevenLabs: boolean;
    audioBytes: number;
    ffmpegAvailable: boolean;
    audioBase64: string | null;
  } | null>(null);

  const handleGeneratePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.post<{
        usedElevenLabs: boolean;
        audioBytes: number;
        ffmpegAvailable: boolean;
        audioBase64: string | null;
      }>("/api/v1/invitations/personalized-video/preview", {
        guestName,
        eventTitle,
        language,
      });
      if (res.data) setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate greeting preview");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 max-w-3xl">
      <div className="space-y-1">
        <Link
          href="/dashboard/campaigns"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Invitations
        </Link>
        <div className="flex items-center gap-3">
          <Film className="w-6 h-6 text-indigo-600" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900">AI Personalized Video Studio</h1>
            <p className="text-sm text-slate-600">
              Preview ElevenLabs voice-cloned guest greetings and pair them with your <code className="font-mono text-xs">custom_video_invite</code> template.
            </p>
          </div>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <form onSubmit={handleGeneratePreview} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Sample Guest Name</span>
            <input
              required
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Event Title</span>
            <input
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="radio" name="lang" checked={language === "hi"} onChange={() => setLanguage("hi")} />
            Hindi Greeting
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="radio" name="lang" checked={language === "en"} onChange={() => setLanguage("en")} />
            English Greeting
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Sparkles className="w-4 h-4" />
          {loading ? "Generating Voice Greeting..." : "Preview Personalized Greeting"}
        </button>
      </form>

      {result && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Volume2 className="w-4 h-4 text-indigo-600" />
            Greeting Result
          </div>
          <div className="text-xs text-slate-600 space-y-1">
            <div>ElevenLabs TTS: {result.usedElevenLabs ? `Generated (${result.audioBytes} bytes)` : "Not configured / fallback"}</div>
            <div>FFmpeg Compositor: {result.ffmpegAvailable ? "Ready" : "Not installed on server (using base video fallback)"}</div>
          </div>
          {result.audioBase64 && (
            <audio controls className="w-full mt-2" src={`data:audio/mpeg;base64,${result.audioBase64}`} />
          )}
        </div>
      )}
    </div>
  );
}
