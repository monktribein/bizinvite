import { execFile } from "child_process";
import { createHash } from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { promisify } from "util";
import { env } from "../../config/env";
import { logger } from "../../common/utils/logger";
import { alignmentToWords, Cue, cuesToAss, TimedWord, wordsToCues } from "./subtitles";

const execFileAsync = promisify(execFile);

export const MAX_WHATSAPP_VIDEO_BYTES = 16 * 1024 * 1024;
const DEFAULT_ELEVENLABS_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"; // Rachel (multilingual v2)
const ELEVENLABS_API = "https://api.elevenlabs.io/v1";

export interface GreetingInput {
  guestName: string;
  eventTitle: string;
  /** The functions this guest is invited to, in order. */
  functionNames?: string[];
  language?: "en" | "hi";
  /** The host's own wording, with {guest}, {event} and {functions} filled in per guest. */
  script?: string;
  voiceId?: string;
}

/** What the voice says for one guest; the subtitles show the same words. */
export function greetingText(input: GreetingInput): string {
  const names = (input.functionNames ?? []).filter(Boolean);
  const and = input.language === "hi" ? "aur" : "and";
  const functions = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}` : (names[0] ?? "");
  const script = input.script?.trim();
  if (script) {
    const values: Record<string, string> = { guest: input.guestName, event: input.eventTitle, functions: functions || input.eventTitle };
    return script.replace(/\{(guest|event|functions)\}/gi, (_m, key: string) => values[key.toLowerCase()]);
  }
  return input.language === "hi"
    ? `Namaste ${input.guestName} ji. Aapko ${input.eventTitle} mein hardik aamantran hai.${functions ? ` Hum ${functions} mein aapka intezaar karenge.` : ""}`
    : `Namaste ${input.guestName}. You are warmly invited to ${input.eventTitle}.${functions ? ` We look forward to welcoming you at ${functions}.` : ""}`;
}

/** Speaks a guest's greeting with ElevenLabs and returns when each word is said, for the subtitles. */
export async function generateElevenLabsGreeting(input: GreetingInput): Promise<{ audioBuffer: Buffer | null; usedElevenLabs: boolean; cues: Cue[]; text: string }> {
  const text = greetingText(input);
  const none = { audioBuffer: null, usedElevenLabs: false, cues: [], text };
  if (!env.ELEVENLABS_API_KEY) return none;

  const voiceId = input.voiceId?.trim() || DEFAULT_ELEVENLABS_VOICE_ID;
  try {
    const res = await fetch(`${ELEVENLABS_API}/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`, {
      method: "POST",
      headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "ElevenLabs TTS request failed");
      return none;
    }
    const body = (await res.json()) as { audio_base64: string; alignment?: Parameters<typeof alignmentToWords>[0] | null };
    return {
      audioBuffer: Buffer.from(body.audio_base64, "base64"),
      usedElevenLabs: true,
      cues: body.alignment ? wordsToCues(alignmentToWords(body.alignment)) : [],
      text,
    };
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "ElevenLabs TTS error");
    return none;
  }
}

/** Subtitle lines for what is said in a video, from ElevenLabs speech-to-text. */
export async function transcribeVideo(video: Buffer, language?: "en" | "hi"): Promise<Cue[]> {
  if (!env.ELEVENLABS_API_KEY) throw new Error("Set ELEVENLABS_API_KEY on the server to create subtitles");
  const form = new FormData();
  form.append("model_id", "scribe_v2");
  form.append("tag_audio_events", "false");
  if (language) form.append("language_code", language);
  form.append("file", new Blob([new Uint8Array(video)], { type: "video/mp4" }), "video.mp4");
  const res = await fetch(`${ELEVENLABS_API}/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY },
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    logger.warn({ status: res.status }, "ElevenLabs speech-to-text request failed");
    throw new Error(`ElevenLabs could not read the speech (HTTP ${res.status}); check the API key's speech-to-text permission and quota`);
  }
  const body = (await res.json()) as { words?: Array<{ text: string; type: string; start?: number | null; end?: number | null }> };
  const words = (body.words ?? []).filter((w): w is TimedWord & { type: string } => w.type === "word" && typeof w.start === "number" && typeof w.end === "number");
  return wordsToCues(words);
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

interface MediaInfo {
  seconds: number;
  hasAudio: boolean;
  width: number;
  height: number;
}

/**
 * ffmpeg starts a thread per CPU it can see, and each holds its own frames. A small server sees
 * the whole host's CPUs, so a large phone video can exhaust its memory and restart it.
 */
const DECODE_LIGHT = ["-threads", "2", "-filter_threads", "1", "-filter_complex_threads", "1"];

/** What ffmpeg prints about an input without decoding it (it exits with an error when given no output). */
async function readHeader(file: string): Promise<string> {
  try {
    await execFileAsync(ffmpegPath(), ["-hide_banner", "-i", file]);
    return "";
  } catch (err) {
    return (err as { stderr?: string }).stderr ?? "";
  }
}

/** ffmpeg's description of an input file (it prints this to stderr). */
async function describeMedia(file: string): Promise<MediaInfo> {
  let stderr = await readHeader(file);
  // Browser recordings carry no duration in the header, so only those are decoded to find it.
  if (!/Duration: \d/.test(stderr)) {
    ({ stderr } = await execFileAsync(ffmpegPath(), ["-hide_banner", ...DECODE_LIGHT, "-i", file, "-f", "null", "-"], { maxBuffer: 10 * 1024 * 1024 }));
  }
  const inputInfo = stderr.split("Output #0")[0];
  // Without a header duration, the decoded time is in the last progress line.
  const clock = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(inputInfo) ?? [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].pop();
  if (!clock) throw new Error("Could not read the media duration");
  const size = /Video:.*?\s(\d{2,5})x(\d{2,5})/.exec(inputInfo);
  const turned = /rotation of -?(90|270)/.test(inputInfo);
  const [width, height] = size ? [Number(size[1]), Number(size[2])] : [0, 0];
  return {
    seconds: Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]),
    hasAudio: inputInfo.includes("Audio:"),
    width: turned ? height : width,
    height: turned ? width : height,
  };
}

/** Output size of the scale filter below: at most 720 wide, even numbers. */
function scaledSize(info: MediaInfo) {
  const width = Math.floor(Math.min(720, info.width) / 2) * 2;
  return { width, height: Math.round((info.height * width) / info.width / 2) * 2 };
}
const SCALE = "scale='trunc(min(720,iw)/2)*2':-2";
const STEREO = "aresample=44100,aformat=channel_layouts=stereo";
const ENCODE = [
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-maxrate", "1600k", "-bufsize", "3200k", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "128k",
  "-movflags", "+faststart",
  "-threads", "2",
];

/** Runs a step in its own folder, which is removed afterwards. */
async function inTempDir<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "invite-video-"));
  try {
    return await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function encode(dir: string, args: string[]): Promise<Buffer> {
  await execFileAsync(ffmpegPath(), ["-y", "-loglevel", "error", ...DECODE_LIGHT, ...args, ...ENCODE, "out.mp4"], { cwd: dir, maxBuffer: 10 * 1024 * 1024, timeout: 180_000 });
  const result = await fs.readFile(path.join(dir, "out.mp4"));
  if (result.length > MAX_WHATSAPP_VIDEO_BYTES) throw new Error("The video is over WhatsApp's 16 MB limit; use a shorter video");
  return result;
}

/** Converts any uploaded or browser-recorded video into an MP4 that WhatsApp plays. */
export async function convertToWhatsAppVideo(input: Buffer): Promise<{ video: Buffer; seconds: number }> {
  return inTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, "in"), input);
    const info = await describeMedia(path.join(dir, "in"));
    if (!info.width) throw new Error("This file has no video");
    const video = await encode(dir, [
      "-i", "in",
      // A silent track keeps later steps (and WhatsApp) happy when the video has no sound.
      ...(info.hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest"]),
      "-map", "0:v:0", "-map", info.hasAudio ? "0:a:0" : "1:a:0",
      "-vf", `${SCALE},fps=30`,
    ]);
    return { video, seconds: info.seconds };
  });
}

/** Writes subtitles into the picture, because WhatsApp shows no separate subtitle track. */
export async function burnSubtitles(video: Buffer, cues: Cue[]): Promise<Buffer> {
  return inTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, "in"), video);
    const info = await describeMedia(path.join(dir, "in"));
    await fs.writeFile(path.join(dir, "subs.ass"), cuesToAss(cues, scaledSize(info)));
    return encode(dir, ["-i", "in", "-vf", `${SCALE},ass=subs.ass`]);
  });
}

/** The host's video made ready once, so each guest only costs the few seconds of their greeting. */
interface PreparedVideo {
  /** The whole video, encoded so a greeting can be joined to it without encoding it again. */
  body: Buffer;
  /** Its opening picture, shown while the greeting is spoken. */
  frame: Buffer;
  size: { width: number; height: number };
}

/** The last few host videos (a campaign sends the same one to every guest). */
const prepared = new Map<string, Promise<PreparedVideo>>();
const PREPARED_KEPT = 3;

async function ffmpeg(dir: string, args: string[]) {
  await execFileAsync(ffmpegPath(), ["-y", "-loglevel", "error", ...DECODE_LIGHT, ...args], { cwd: dir, maxBuffer: 10 * 1024 * 1024, timeout: 180_000 });
}

function prepareVideo(baseVideo: Buffer): Promise<PreparedVideo> {
  const key = createHash("sha1").update(baseVideo).digest("hex");
  const known = prepared.get(key);
  if (known) return known;
  const made = inTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, "base"), baseVideo);
    const info = await describeMedia(path.join(dir, "base"));
    if (!info.hasAudio) throw new Error("The invitation video has no sound track");
    await ffmpeg(dir, ["-i", "base", "-vf", `${SCALE},fps=30,format=yuv420p`, "-af", STEREO, ...ENCODE, "body.ts"]);
    await ffmpeg(dir, ["-i", "body.ts", "-frames:v", "1", "frame.y4m"]);
    return { body: await fs.readFile(path.join(dir, "body.ts")), frame: await fs.readFile(path.join(dir, "frame.y4m")), size: scaledSize(info) };
  });
  prepared.set(key, made);
  made.catch(() => prepared.delete(key));
  if (prepared.size > PREPARED_KEPT) prepared.delete(prepared.keys().next().value!);
  return made;
}

/** One video is built at a time: ffmpeg already uses every core, and several at once can exhaust a small server. */
let building: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = building.then(run, run);
  building = next.catch(() => undefined);
  return next;
}

/**
 * Plays the spoken greeting over the opening frame, then the host's video with its own sound,
 * so the guest's name never talks over the host. Greeting subtitles are written into the picture.
 */
export async function composePersonalizedVideo(input: { baseVideo: Buffer; greeting: Buffer; cues?: Cue[] }): Promise<Buffer> {
  return inTurn(async () => {
    const video = await prepareVideo(input.baseVideo);
    return inTempDir(async (dir) => {
      await Promise.all([
        fs.writeFile(path.join(dir, "body.ts"), video.body),
        fs.writeFile(path.join(dir, "frame.y4m"), video.frame),
        fs.writeFile(path.join(dir, "greeting.mp3"), input.greeting),
        fs.writeFile(path.join(dir, "list.txt"), "file intro.ts\nfile body.ts\n"),
      ]);
      const audio = await describeMedia(path.join(dir, "greeting.mp3"));
      const subtitles = Boolean(input.cues?.length);
      if (subtitles) await fs.writeFile(path.join(dir, "subs.ass"), cuesToAss(input.cues!, video.size));
      await ffmpeg(dir, [
        "-stream_loop", "-1", "-i", "frame.y4m",
        "-i", "greeting.mp3",
        "-t", audio.seconds.toFixed(3),
        "-vf", `${subtitles ? "ass=subs.ass," : ""}format=yuv420p`,
        "-af", STEREO,
        ...ENCODE,
        "intro.ts",
      ]);
      await ffmpeg(dir, ["-f", "concat", "-i", "list.txt", "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "+faststart", "out.mp4"]);
      const result = await fs.readFile(path.join(dir, "out.mp4"));
      if (result.length > MAX_WHATSAPP_VIDEO_BYTES) throw new Error("The video is over WhatsApp's 16 MB limit; use a shorter video");
      return result;
    });
  });
}

/** One guest's copy of the host's video, greeting them by name and naming their functions. */
export async function buildPersonalizedVideo(input: GreetingInput & { baseVideo: Buffer; subtitles?: boolean }): Promise<Buffer> {
  const { audioBuffer, cues } = await generateElevenLabsGreeting(input);
  if (!audioBuffer) throw new Error("ElevenLabs could not generate the greeting; check the API key, voice ID and quota");
  return composePersonalizedVideo({ baseVideo: input.baseVideo, greeting: audioBuffer, cues: input.subtitles === false ? undefined : cues });
}

/** Why personalized videos cannot be produced on this server, if anything. */
export async function personalizedVideoProblem(): Promise<string | null> {
  if (!env.ELEVENLABS_API_KEY) return "Set ELEVENLABS_API_KEY on the server to personalize videos";
  if (!(await isFfmpegAvailable())) return "Install ffmpeg on the server to personalize videos";
  return null;
}
