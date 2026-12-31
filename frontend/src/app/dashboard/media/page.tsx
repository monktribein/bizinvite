"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Captions, Trash2, Upload } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { MediaPreview } from "@/components/media/MediaPreview";
import { VideoRecorder } from "@/components/media/VideoRecorder";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useEvents } from "@/hooks/useEvents";
import { MediaAsset, mediaLibraryApi, SubtitleLine } from "@/lib/api/media-library";
import { useAuth } from "@/lib/auth/context";
import { apiErrorMessage } from "@/lib/utils/api-error";
import { EventSession } from "@/types/event";

const CARD_MAX = 2 * 1024 * 1024;
const VIDEO_MAX = 60 * 1024 * 1024;

export default function MediaLibraryPage() {
  const { currentEventId, can } = useAuth();
  const { events } = useEvents();
  const functions = (events.find((e) => e.id === currentEventId)?.sessions ?? []).filter((s) => s.status !== "cancelled");
  const { data: assets = [], isLoading, error } = useQuery({
    queryKey: ["media_library", currentEventId],
    queryFn: () => mediaLibraryApi.list(currentEventId),
    enabled: !!currentEventId,
  });
  const canCreate = can("campaigns:create");

  return (
    <DashboardShell>
      <div className="mb-6">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Cards &amp; Videos</h1>
        <p className="mt-1 text-xs text-slate-500">Upload invitation cards, upload or record a video, and choose which function each one is for.</p>
      </div>

      {!currentEventId ? (
        <p className="text-sm text-slate-600">Create or choose an event first.</p>
      ) : (
        <>
          {canCreate && <AddMedia key={currentEventId} eventId={currentEventId} />}
          {error ? (
            <p role="alert" className="text-xs text-rose-700">
              {apiErrorMessage(error, "Could not load the library.")}
            </p>
          ) : isLoading ? (
            <p className="text-xs text-slate-500">Loading...</p>
          ) : assets.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">No cards or videos for this event yet.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {assets.map((asset) => (
                <AssetCard key={asset.id} asset={asset} functions={functions} canCreate={canCreate} canAssign={can("events:edit")} />
              ))}
            </div>
          )}
        </>
      )}
    </DashboardShell>
  );
}

function AddMedia({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [title, setTitle] = useState("");
  const [subtitles, setSubtitles] = useState(true);
  const [language, setLanguage] = useState<"hi" | "en">("hi");
  const [message, setMessage] = useState("");
  const isVideo = Boolean(file?.type.startsWith("video/"));

  useEffect(() => () => void (previewUrl && URL.revokeObjectURL(previewUrl)), [previewUrl]);

  const choose = (next: File | null) => {
    setMessage("");
    if (next) {
      const video = next.type.startsWith("video/");
      if (!video && !["image/jpeg", "image/png"].includes(next.type)) return setMessage("Choose a JPEG or PNG card, or a video.");
      if (next.size > (video ? VIDEO_MAX : CARD_MAX)) return setMessage(video ? "The video must be 60 MB or smaller." : "The card must be 2 MB or smaller.");
    }
    setFile(next);
    setPreviewUrl(next ? URL.createObjectURL(next) : undefined);
  };

  const save = useMutation({
    mutationFn: async () => {
      const asset = await mediaLibraryApi.add(eventId, title, file!);
      if (asset.kind !== "video" || !subtitles) return "";
      try {
        await mediaLibraryApi.generateSubtitles(asset.id, language);
        return "";
      } catch (err) {
        return `The video is saved, but subtitles could not be added: ${apiErrorMessage(err, "please try again")}`;
      }
    },
    onSuccess: (warning) => {
      choose(null);
      setTitle("");
      setMessage(warning);
    },
    onError: (err) => setMessage(apiErrorMessage(err, "Could not save the file.")),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["media_library"] }),
  });

  return (
    <Card className="mb-6">
      <CardHeader title="Add a card or video" subtitle="Card: JPEG or PNG up to 2 MB. Video: up to 2 minutes and 60 MB." />
      <CardContent className="space-y-4">
        {file && previewUrl ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {isVideo ? (
              <video src={previewUrl} controls playsInline aria-label="Video to save" className="max-h-72 w-full rounded-lg bg-black" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Card to save" className="max-h-72 w-full rounded-lg bg-slate-50 object-contain" />
            )}
            <div className="space-y-3">
              <Input label="Name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isVideo ? "e.g. Welcome video" : "e.g. Haldi card"} maxLength={120} />
              {isVideo && (
                <>
                  <label className="flex items-start gap-2 text-xs text-slate-700">
                    <input type="checkbox" className="mt-0.5" checked={subtitles} onChange={(e) => setSubtitles(e.target.checked)} />
                    Add subtitles of what is said (you can correct them after saving)
                  </label>
                  {subtitles && (
                    <label className="block text-xs text-slate-700">
                      Language spoken{" "}
                      <select value={language} onChange={(e) => setLanguage(e.target.value as "hi" | "en")} className="ml-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
                        <option value="hi">Hindi</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                  )}
                </>
              )}
              <div className="flex gap-2">
                <Button size="sm" isLoading={save.isPending} onClick={() => save.mutate()}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => choose(null)}>
                  Choose another
                </Button>
              </div>
              {save.isPending && isVideo && <p className="text-xs text-slate-500">Preparing the video. This can take a minute.</p>}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 p-6 text-xs text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-[#780B2C]">
              <Upload className="h-5 w-5" /> Upload a card or video
              <input
                type="file"
                accept="image/jpeg,image/png,video/*"
                className="sr-only"
                onChange={(e) => {
                  choose(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
            </label>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="mb-2 text-xs font-semibold text-slate-800">Record a video</p>
              <VideoRecorder onRecorded={choose} />
            </div>
          </div>
        )}
        {message && (
          <p role="alert" className="text-xs text-rose-700">
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function AssetCard({ asset, functions, canCreate, canAssign }: { asset: MediaAsset; functions: EventSession[]; canCreate: boolean; canAssign: boolean }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["media_library"] });
    queryClient.invalidateQueries({ queryKey: ["events"] });
  };
  const assign = useMutation({ mutationFn: (ids: string[]) => mediaLibraryApi.setFunctions(asset.id, ids), onSettled: refresh });
  const remove = useMutation({ mutationFn: () => mediaLibraryApi.remove(asset.id), onSuccess: refresh });
  const error = assign.error ?? remove.error;

  return (
    <Card>
      <MediaPreview mediaId={asset.mediaId} kind={asset.kind} title={asset.title} className="h-56 w-full rounded-t-xl" />
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-slate-900">{asset.title}</h2>
            <p className="text-xs text-slate-500">
              {asset.kind === "video" ? `Video${asset.durationSeconds ? `, ${asset.durationSeconds} seconds` : ""}` : "Card"}
            </p>
          </div>
          {asset.hasSubtitles && (
            <Badge size="sm" className="shrink-0 bg-emerald-50 text-emerald-700">
              Subtitles
            </Badge>
          )}
        </div>

        {functions.length > 0 && (
          <fieldset disabled={!canAssign || assign.isPending} className="space-y-1.5">
            <legend className="mb-1 text-xs font-semibold text-slate-700">Use for</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {functions.map((fn) => (
                <label key={fn.id} className="flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={asset.sessionIds.includes(fn.id)}
                    onChange={(e) => assign.mutate(e.target.checked ? [...asset.sessionIds, fn.id] : asset.sessionIds.filter((id) => id !== fn.id))}
                  />
                  {fn.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {canCreate && (
          <div className="flex flex-wrap gap-2">
            {asset.kind === "video" && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <Captions className="h-3.5 w-3.5" /> {asset.hasSubtitles ? "Edit subtitles" : "Add subtitles"}
              </Button>
            )}
            {confirming ? (
              <>
                <Button size="sm" variant="danger" isLoading={remove.isPending} onClick={() => remove.mutate(undefined, { onError: () => setConfirming(false) })}>
                  Delete it
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs text-rose-700">
            {apiErrorMessage(error, "Could not save the change.")}
          </p>
        )}
      </CardContent>
      {editing && <SubtitleEditor asset={asset} onClose={() => setEditing(false)} onSaved={refresh} />}
    </Card>
  );
}

function SubtitleEditor({ asset, onClose, onSaved }: { asset: MediaAsset; onClose: () => void; onSaved: () => void }) {
  const [lines, setLines] = useState<SubtitleLine[]>(asset.cues);
  const [language, setLanguage] = useState<"hi" | "en">("hi");
  const generate = useMutation({
    mutationFn: () => mediaLibraryApi.generateSubtitles(asset.id, language),
    onSuccess: (saved) => {
      setLines(saved.cues);
      onSaved();
    },
  });
  const save = useMutation({
    mutationFn: () => mediaLibraryApi.saveSubtitles(asset.id, lines),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const error = generate.error ?? save.error;
  const busy = generate.isPending || save.isPending;

  return (
    <Modal isOpen onClose={onClose} title="Subtitles" description={asset.title} maxWidth="xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
          <select aria-label="Language spoken" value={language} onChange={(e) => setLanguage(e.target.value as "hi" | "en")} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs">
            <option value="hi">Hindi</option>
            <option value="en">English</option>
          </select>
          <Button size="sm" variant="outline" isLoading={generate.isPending} disabled={busy} onClick={() => generate.mutate()}>
            {lines.length ? "Write them again from the voice" : "Write them from the voice"}
          </Button>
        </div>
        {lines.length === 0 ? (
          <p className="text-xs text-slate-500">No subtitles yet.</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((line, i) => (
              <li key={`${line.start}-${i}`} className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-xs tabular-nums text-slate-500">{line.start.toFixed(1)}s</span>
                <input
                  aria-label={`Subtitle at ${line.start.toFixed(1)} seconds`}
                  value={line.text}
                  maxLength={200}
                  onChange={(e) => setLines(lines.map((l, j) => (j === i ? { ...l, text: e.target.value } : l)))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                />
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-xs text-rose-700">
            {apiErrorMessage(error, "Could not save the subtitles.")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button size="sm" isLoading={save.isPending} disabled={busy || lines.length === 0} onClick={() => save.mutate()}>
            Save subtitles
          </Button>
        </div>
      </div>
    </Modal>
  );
}
