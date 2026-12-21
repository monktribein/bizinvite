import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";
import { env } from "../../config/env";
import { logger } from "../../common/utils/logger";

const execFileAsync = promisify(execFile);

const DEFAULT_ELEVENLABS_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"; // Rachel (multilingual v2)

export async function generateElevenLabsGreeting(input: {
  guestName: string;
  eventTitle: string;
  voiceId?: string;
  language?: "en" | "hi";
}): Promise<{ audioBuffer: Buffer | null; usedElevenLabs: boolean }> {
  if (!env.ELEVENLABS_API_KEY) {
    return { audioBuffer: null, usedElevenLabs: false };
  }

  const voiceId = input.voiceId?.trim() || DEFAULT_ELEVENLABS_VOICE_ID;
  const text =
    input.language === "hi"
      ? `Namaste ${input.guestName} ji, aapko ${input.eventTitle} mein hardik aamantran hai.`
      : `Namaste ${input.guestName}, you are warmly invited to ${input.eventTitle}.`;

  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: "POST",
      headers: {
        "xi-api-key": env.ELEVENLABS_API_KEY,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "ElevenLabs TTS request failed; falling back");
      return { audioBuffer: null, usedElevenLabs: false };
    }

    const arr = await res.arrayBuffer();
    return { audioBuffer: Buffer.from(arr), usedElevenLabs: true };
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "ElevenLabs TTS error; falling back");
    return { audioBuffer: null, usedElevenLabs: false };
  }
}

export async function isFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Overlays/mixes the personalized ElevenLabs audio greeting at the start of the host's base MP4.
 * Falls back to copying the base video if ffmpeg is not installed.
 */
export async function composePersonalizedVideo(input: {
  baseVideoPath: string;
  audioBuffer: Buffer | null;
  outputPath: string;
}): Promise<{ outputPath: string; usedFfmpeg: boolean }> {
  await fs.mkdir(path.dirname(input.outputPath), { recursive: true });

  if (!input.audioBuffer || !(await isFfmpegAvailable())) {
    await fs.copyFile(input.baseVideoPath, input.outputPath);
    return { outputPath: input.outputPath, usedFfmpeg: false };
  }

  const audioPath = `${input.outputPath}.mp3`;
  await fs.writeFile(audioPath, input.audioBuffer);

  try {
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      input.baseVideoPath,
      "-i",
      audioPath,
      "-filter_complex",
      "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=2[aout]",
      "-map",
      "0:v",
      "-map",
      "[aout]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-shortest",
      input.outputPath,
    ]);
    return { outputPath: input.outputPath, usedFfmpeg: true };
  } finally {
    await fs.unlink(audioPath).catch(() => undefined);
  }
}
