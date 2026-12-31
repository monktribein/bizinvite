"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Circle, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";

const MAX_SECONDS = 120;
const FORMATS = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

/** Records a video with the device camera and hands back the file. */
export function VideoRecorder({ onRecorded }: { onRecorded: (file: File) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<"idle" | "ready" | "recording">("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");

  const closeCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  // Leaving the page turns the camera off and drops an unfinished recording.
  useEffect(
    () => () => {
      if (recorderRef.current) recorderRef.current.onstop = null;
      closeCamera();
    },
    [closeCamera]
  );

  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    const limit = setTimeout(() => recorderRef.current?.stop(), MAX_SECONDS * 1000);
    return () => {
      clearInterval(timer);
      clearTimeout(limit);
    };
  }, [state]);

  const openCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record video. Record with your phone's camera and upload the file.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setState("ready");
    } catch {
      setError("Camera or microphone is blocked. Allow both in the browser's site settings, then try again.");
    }
  };

  const start = () => {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const type = (recorder.mimeType || "video/webm").split(";")[0];
      onRecorded(new File(chunks, `recording.${type === "video/mp4" ? "mp4" : "webm"}`, { type }));
      closeCamera();
      setState("idle");
    };
    recorderRef.current = recorder;
    setSeconds(0);
    recorder.start(1000);
    setState("recording");
  };

  return (
    <div className="space-y-3">
      <video ref={videoRef} autoPlay muted playsInline aria-label="Camera preview" className={`aspect-video w-full rounded-lg bg-black ${state === "idle" ? "hidden" : ""}`} />
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        {state === "idle" && (
          <Button type="button" variant="outline" size="sm" onClick={openCamera}>
            Open camera
          </Button>
        )}
        {state === "ready" && (
          <Button type="button" size="sm" onClick={start}>
            <Circle className="h-3.5 w-3.5 fill-current" /> Start recording
          </Button>
        )}
        {state === "recording" && (
          <>
            <Button type="button" variant="danger" size="sm" onClick={() => recorderRef.current?.stop()}>
              <Square className="h-3.5 w-3.5 fill-current" /> Stop
            </Button>
            <span className="text-xs tabular-nums text-slate-700" aria-live="off">
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} of 2:00
            </span>
          </>
        )}
      </div>
    </div>
  );
}
