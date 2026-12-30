import type { CARD_LANGUAGES } from "./model";

export interface CardRenderInput {
  language: (typeof CARD_LANGUAGES)[number];
  guestName: string;
  hostNames: string;
  eventName: string;
  eventDate: string;
  eventTime: string;
  venue: string;
  sessionsSummary: string;
  greetingText?: string;
  footerText?: string;
  accentColor?: string;
  textColor?: string;
  artworkBase64?: string;
  artworkMimeType?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Splits long guest names (including Hindi Devanagari) across at most two balanced lines. */
function splitDisplayLines(text: string, maxCharsPerLine = 28): string[] {
  const clean = text.trim();
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= 2) return lines;
  return [lines[0], lines.slice(1).join(" ").slice(0, maxCharsPerLine + 8)];
}

/**
 * Renders a UTF-8 SVG personalized invitation card with English + Hindi (Devanagari)
 * font fallback and optional embedded JPEG/PNG base artwork.
 */
export function renderInvitationCardSvg(input: CardRenderInput): Buffer {
  const accent = escapeXml(input.accentColor || "#7c2d12");
  const textColor = escapeXml(input.textColor || "#1e293b");
  const fontFamily = "'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Mangal', system-ui, -apple-system, sans-serif";

  const defaultGreeting =
    input.language === "hi"
      ? "सादर निमंत्रण"
      : input.language === "en"
        ? "Cordially Invited"
        : "सादर निमंत्रण · Cordially Invited";

  const greeting = escapeXml(input.greetingText || defaultGreeting);
  const guestLines = splitDisplayLines(input.guestName, 26).map(escapeXml);
  const eventName = escapeXml(input.eventName);
  const hostNames = escapeXml(input.hostNames || "");
  const dateLine = escapeXml([input.eventDate, input.eventTime].filter(Boolean).join(" · "));
  const venue = escapeXml(input.venue || "");
  const sessions = escapeXml(input.sessionsSummary || "");
  const footer = escapeXml(input.footerText || "NimantranAI Digital Invitation");

  const hasImageArtwork =
    Boolean(input.artworkBase64) &&
    (input.artworkMimeType === "image/jpeg" || input.artworkMimeType === "image/png");

  const backgroundLayer = hasImageArtwork
    ? `<image href="data:${input.artworkMimeType};base64,${input.artworkBase64}" x="0" y="0" width="800" height="1000" preserveAspectRatio="xMidYMid slice" opacity="0.22" />`
    : `<rect x="0" y="0" width="800" height="1000" fill="#fffbeb" />`;

  const guestNameSvg =
    guestLines.length === 1
      ? `<text x="400" y="290" text-anchor="middle" font-size="38" font-weight="700" fill="${accent}">${guestLines[0]}</text>`
      : `<text x="400" y="270" text-anchor="middle" font-size="34" font-weight="700" fill="${accent}">${guestLines[0]}</text>
         <text x="400" y="315" text-anchor="middle" font-size="34" font-weight="700" fill="${accent}">${guestLines[1]}</text>`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000" style="font-family: ${fontFamily};">
  <rect x="0" y="0" width="800" height="1000" fill="#fffbeb" />
  ${backgroundLayer}
  <rect x="36" y="36" width="728" height="928" rx="24" fill="#ffffff" fill-opacity="0.88" stroke="${accent}" stroke-width="4" />
  <rect x="52" y="52" width="696" height="896" rx="18" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="6 6" />
  <text x="400" y="150" text-anchor="middle" font-size="24" font-weight="600" fill="${accent}">${greeting}</text>
  <line x1="220" y1="180" x2="580" y2="180" stroke="${accent}" stroke-width="1.5" opacity="0.5" />
  ${guestNameSvg}
  <text x="400" y="420" text-anchor="middle" font-size="42" font-weight="800" fill="${textColor}">${eventName}</text>
  ${hostNames ? `<text x="400" y="480" text-anchor="middle" font-size="22" fill="${textColor}">Host: ${hostNames}</text>` : ""}
  ${dateLine ? `<text x="400" y="560" text-anchor="middle" font-size="24" font-weight="600" fill="${accent}">${dateLine}</text>` : ""}
  ${venue ? `<text x="400" y="615" text-anchor="middle" font-size="22" fill="${textColor}">${venue}</text>` : ""}
  ${sessions ? `<text x="400" y="700" text-anchor="middle" font-size="20" fill="${textColor}">Functions: ${sessions}</text>` : ""}
  <text x="400" y="900" text-anchor="middle" font-size="16" fill="#64748b">${footer}</text>
</svg>`;

  return Buffer.from(svg, "utf8");
}
