import { execFile } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { promisify } from "util";
import { env } from "../../config/env";
import { logger } from "../../common/utils/logger";

const execFileAsync = promisify(execFile);

const MAX_WHATSAPP_VIDEO_BYTES = 16 * 1024 * 1024;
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

const ffmpegPath = () => process.env.FFMPEG_PATH || "ffmpeg";

export async function isFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync(ffmpegPath(), ["-version"]);
    return true;
  } catch {
    return false;
  }
}

/** ffmpeg's description of an input file (it prints this to stderr). */
async function describeMedia(file: string): Promise<{ seconds: number; hasAudio: boolean }> {
  const { stderr } = await execFileAsync(ffmpegPath(), ["-hide_banner", "-i", file, "-f", "null", "-"], { maxBuffer: 10 * 1024 * 1024 });
  const match = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!match) throw new Error("Could not read the media duration");
  const inputInfo = stderr.split("Output #0")[0];
  return { seconds: Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]), hasAudio: inputInfo.includes("Audio:") };
}

/**
 * Plays the spoken greeting over the opening frame, then the host's video with its own sound,
 * so the guest's name never talks over the host.
 */
export async function composePersonalizedVideo(input: { baseVideo: Buffer; greeting: Buffer }): Promise<Buffer> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "invite-video-"));
  try {
    const base = path.join(dir, "base.mp4");
    const voice = path.join(dir, "greeting.mp3");
    const output = path.join(dir, "invite.mp4");
    await Promise.all([fs.writeFile(base, input.baseVideo), fs.writeFile(voice, input.greeting)]);
    const [video, audio] = await Promise.all([describeMedia(base), describeMedia(voice)]);
    if (!video.hasAudio) throw new Error("The invitation video has no sound track");

    const stereo = "aresample=44100,aformat=channel_layouts=stereo";
    await execFileAsync(
      ffmpegPath(),
      [
        "-y", "-loglevel", "error",
        "-i", base,
        "-i", voice,
        "-filter_complex",
        `[0:v]scale='trunc(min(720,iw)/2)*2':-2,tpad=start_duration=${audio.seconds.toFixed(3)}:start_mode=clone,format=yuv420p[v];` +
          `[1:a]${stereo}[g];[0:a]${stereo}[o];[g][o]concat=n=2:v=0:a=1[a]`,
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        output,
      ],
      { maxBuffer: 10 * 1024 * 1024, timeout: 180_000 }
    );
    const result = await fs.readFile(output);
    if (result.length > MAX_WHATSAPP_VIDEO_BYTES) throw new Error("The personalized video is over WhatsApp's 16 MB limit; upload a shorter video");
    return result;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** One guest's copy of the host's video, greeting them by name. */
export async function buildPersonalizedVideo(input: {
  baseVideo: Buffer;
  guestName: string;
  eventTitle: string;
  voiceId?: string;
  language?: "en" | "hi";
}): Promise<Buffer> {
  const { audioBuffer } = await generateElevenLabsGreeting(input);
  if (!audioBuffer) throw new Error("ElevenLabs could not generate the greeting; check the API key, voice ID and quota");
  return composePersonalizedVideo({ baseVideo: input.baseVideo, greeting: audioBuffer });
}

/** Why personalized videos cannot be produced on this server, if anything. */
export async function personalizedVideoProblem(): Promise<string | null> {
  if (!env.ELEVENLABS_API_KEY) return "Set ELEVENLABS_API_KEY on the server to personalize videos";
  if (!(await isFfmpegAvailable())) return "Install ffmpeg on the server to personalize videos";
  return null;
}
