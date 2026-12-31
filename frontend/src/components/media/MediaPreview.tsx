"use client";

import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { mediaLibraryApi } from "@/lib/api/media-library";

/** Shows a stored card or video. Files need the login token, so they are fetched rather than linked. */
export function MediaPreview({ mediaId, kind, title, className }: { mediaId: string; kind: "card" | "video"; title: string; className?: string }) {
  const { data: blob, isError } = useQuery({
    queryKey: ["media_file", mediaId],
    queryFn: () => mediaLibraryApi.file(mediaId),
    staleTime: Infinity,
  });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    // The object URL must be created and released together with this element.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);

  if (isError) return <div className={`flex items-center justify-center bg-slate-100 text-xs text-slate-500 ${className}`}>Could not load</div>;
  if (!url) return <div className={`flex items-center justify-center bg-slate-100 text-xs text-slate-500 ${className}`}>Loading...</div>;
  return kind === "video" ? (
    <video src={url} controls playsInline aria-label={title} className={`bg-black object-contain ${className}`} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={title} className={`bg-slate-50 object-contain ${className}`} />
  );
}
