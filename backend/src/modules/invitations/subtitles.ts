/** Subtitle lines for invitation videos. Times are in seconds. */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

const MAX_CUE_CHARS = 42;
const MAX_CUE_SECONDS = 4;

/** Groups spoken words into short, readable lines; a sentence end or a pause starts a new one. */
export function wordsToCues(words: TimedWord[]): Cue[] {
  const cues: Cue[] = [];
  let current: Cue | null = null;
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const fits: boolean =
      current !== null &&
      current.text.length + 1 + text.length <= MAX_CUE_CHARS &&
      w.end - current.start <= MAX_CUE_SECONDS &&
      w.start - current.end < 0.8 &&
      !/[.!?।]$/.test(current.text);
    if (fits && current) {
      current.text += ` ${text}`;
      current.end = w.end;
    } else {
      current = { start: w.start, end: w.end, text };
      cues.push(current);
    }
  }
  return cues;
}

/** Words with their times from ElevenLabs' per-character alignment. */
export function alignmentToWords(a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }): TimedWord[] {
  const words: TimedWord[] = [];
  let word: TimedWord | null = null;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      word = null;
      return;
    }
    if (!word) words.push((word = { text: "", start: a.character_start_times_seconds[i], end: 0 }));
    word.text += ch;
    word.end = a.character_end_times_seconds[i];
  });
  return words;
}

function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(cs / 360000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
}

/** An ASS subtitle file sized for the video: white text on a dark box near the bottom. */
export function cuesToAss(cues: Cue[], size: { width: number; height: number }): string {
  const fontSize = Math.round(Math.min(size.width, size.height) * 0.055);
  // Braces and backslashes would be read as styling commands.
  const safe = (text: string) => text.replace(/[{}\\]/g, "").replace(/\s+/g, " ").trim();
  const lines = cues
    .filter((c) => safe(c.text) && c.end > c.start)
    .map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Main,,0,0,0,,${safe(c.text)}`);
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${size.width}`,
    `PlayResY: ${size.height}`,
    "WrapStyle: 0",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Main,Noto Sans,${fontSize},&H00FFFFFF,&H80000000,&H80000000,1,3,${Math.max(2, Math.round(fontSize * 0.25))},0,2,30,30,${Math.round(size.height * 0.07)},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...lines,
    "",
  ].join("\n");
}
