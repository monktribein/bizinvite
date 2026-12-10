import { Resvg } from "@resvg/resvg-js";
import type { SeedSystemTemplate } from "./system-templates";

export interface RoyalCardPngInput {
  eventName?: string;
  hostNames?: string;
  eventDate?: string;
  eventTime?: string;
  venue?: string;
  sessionsSummary?: string;
  guestName?: string;
  customMessage?: string;
  speakerLine?: string;
  dressCode?: string;
  sevadarContact?: string;
  language?: "en" | "hi" | "bilingual";
  category?: "wedding" | "corporate" | "spiritual";
  theme?: Partial<SeedSystemTemplate["theme"]>;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Splits long names (including Hindi Devanagari) across at most 2 lines and shrinks font if needed. */
function fitTextLines(text: string, maxCharsPerLine = 26): { lines: string[]; fontSize: number } {
  const clean = text.trim();
  if (clean.length <= maxCharsPerLine) return { lines: [clean], fontSize: 34 };

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) current = word;
    else if (current.length + 1 + word.length <= maxCharsPerLine) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= 2) {
    const longest = Math.max(...lines.map((l) => l.length));
    return { lines, fontSize: longest > 24 ? 26 : 30 };
  }
  return {
    lines: [lines[0], lines.slice(1).join(" ").slice(0, maxCharsPerLine + 10)],
    fontSize: 24,
  };
}

/**
 * Generic WhatsApp-compliant PNG card renderer (800x1200 RGB PNG under 500 KB).
 * Supports English & Hindi (Devanagari) with system fonts and auto-shrink/wrap.
 */
export function buildDefaultRoyalCardPng(input: RoyalCardPngInput = {}): Buffer {
  const theme = {
    bgColor: input.theme?.bgColor || "#1f1916",
    cardColor: input.theme?.cardColor || "#fcf9f2",
    accentColor: input.theme?.accentColor || "#8c6239",
    textColor: input.theme?.textColor || "#3a2e26",
    borderColor: input.theme?.borderColor || "#c59d5f",
    headingFont: input.theme?.headingFont || "'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Noto Sans Devanagari', Georgia, serif",
    bodyFont: input.theme?.bodyFont || "'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Noto Sans Devanagari', Georgia, serif",
  };

  const category = input.category || "wedding";
  const lang = input.language || "bilingual";

  const topHeader =
    category === "wedding"
      ? lang === "hi"
        ? "|| श्री गणेशाय नमः ||"
        : "|| SHREE GANESHAYA NAMAH ||"
      : category === "spiritual"
        ? lang === "hi"
          ? "|| सादर आमंत्रण ||"
          : "|| SACRED INVITATION ||"
        : "OFFICIAL EVENT INVITATION";

  const eventName = escapeXml((input.eventName || "Celebration").slice(0, 120));
  const hostLine = escapeXml((input.hostNames || (category === "corporate" ? "Hosted by" : "With blessings of our elders")).slice(0, 120));
  const dateLine = escapeXml([input.eventDate, input.eventTime].filter(Boolean).join(" · ").slice(0, 80));
  const venueLine = escapeXml((input.venue || "").slice(0, 80));
  const sessionsLine = escapeXml((input.sessionsSummary || "").slice(0, 80));
  const extraLine = escapeXml(
    (input.speakerLine || input.sevadarContact || input.dressCode || input.customMessage || "").slice(0, 90)
  );

  const guestDisplay = input.guestName ? fitTextLines(input.guestName, 24) : null;
  const guestSvg = guestDisplay
    ? guestDisplay.lines
        .map(
          (line, idx) =>
            `<text x="400" y="${335 + idx * 36}" text-anchor="middle" font-family="${theme.headingFont}" font-size="${guestDisplay.fontSize}" font-weight="700" fill="${escapeXml(theme.accentColor)}">${escapeXml(line)}</text>`
        )
        .join("\n")
    : `<text x="400" y="345" text-anchor="middle" font-family="${theme.bodyFont}" font-size="24" font-style="italic" fill="${escapeXml(theme.textColor)}">${lang === "hi" ? "सादर आमंत्रित" : "We joyfully invite you"}</text>`;

  const eventTitleLines = fitTextLines(eventName, 24);
  const eventTitleSvg = eventTitleLines.lines
    .map(
      (line, idx) =>
        `<text x="400" y="${445 + idx * 46}" text-anchor="middle" font-family="${theme.headingFont}" font-size="${Math.min(46, eventTitleLines.fontSize + 10)}" font-weight="700" fill="${escapeXml(theme.accentColor)}">${line}</text>`
    )
    .join("\n");

  const footerText =
    category === "corporate"
      ? "AAMANTRA CORPORATE INVITATION"
      : category === "spiritual"
        ? "AAMANTRA SPIRITUAL INVITATION"
        : "Your presence and blessings are the only gift we seek.";

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200">
  <rect x="0" y="0" width="800" height="1200" fill="${escapeXml(theme.bgColor)}" />
  <rect x="36" y="36" width="728" height="1128" rx="24" fill="${escapeXml(theme.cardColor)}" />
  <rect x="54" y="54" width="692" height="1092" rx="18" fill="${escapeXml(theme.cardColor)}" stroke="${escapeXml(theme.borderColor)}" stroke-width="4" />
  <rect x="70" y="70" width="660" height="1060" rx="12" fill="none" stroke="${escapeXml(theme.accentColor)}" stroke-width="1.5" stroke-dasharray="6 6" />

  <text x="400" y="145" text-anchor="middle" font-family="${theme.headingFont}" font-size="24" fill="${escapeXml(theme.borderColor)}" letter-spacing="8">*  *  *</text>
  <text x="400" y="205" text-anchor="middle" font-family="${theme.headingFont}" font-size="22" font-weight="700" fill="${escapeXml(theme.accentColor)}" letter-spacing="3">${escapeXml(topHeader)}</text>

  <text x="400" y="275" text-anchor="middle" font-family="${theme.bodyFont}" font-size="23" font-style="italic" fill="${escapeXml(theme.textColor)}">${hostLine}</text>
  ${guestSvg}
  ${eventTitleSvg}

  <line x1="180" y1="535" x2="620" y2="535" stroke="${escapeXml(theme.borderColor)}" stroke-width="2" />

  ${dateLine ? `<text x="400" y="605" text-anchor="middle" font-family="${theme.headingFont}" font-size="28" font-weight="700" fill="${escapeXml(theme.textColor)}" letter-spacing="1.5">${dateLine}</text>` : ""}

  ${
    sessionsLine
      ? `<rect x="110" y="655" width="580" height="115" rx="12" fill="#ffffff" fill-opacity="0.85" stroke="${escapeXml(theme.borderColor)}" stroke-width="1.5" />
         <text x="400" y="698" text-anchor="middle" font-family="${theme.headingFont}" font-size="19" font-weight="700" fill="${escapeXml(theme.accentColor)}" letter-spacing="2">SCHEDULE</text>
         <text x="400" y="740" text-anchor="middle" font-family="${theme.bodyFont}" font-size="21" fill="${escapeXml(theme.textColor)}">${sessionsLine}</text>`
      : ""
  }

  ${
    venueLine
      ? `<text x="400" y="845" text-anchor="middle" font-family="${theme.headingFont}" font-size="21" font-weight="700" fill="${escapeXml(theme.accentColor)}" letter-spacing="2">VENUE</text>
         <text x="400" y="890" text-anchor="middle" font-family="${theme.bodyFont}" font-size="23" fill="${escapeXml(theme.textColor)}">${venueLine}</text>`
      : ""
  }

  ${extraLine ? `<text x="400" y="965" text-anchor="middle" font-family="${theme.bodyFont}" font-size="20" font-style="italic" fill="${escapeXml(theme.textColor)}">${extraLine}</text>` : ""}

  <text x="400" y="1040" text-anchor="middle" font-family="${theme.bodyFont}" font-size="20" font-style="italic" fill="${escapeXml(theme.accentColor)}">${escapeXml(footerText)}</text>
  <text x="400" y="1095" text-anchor="middle" font-family="${theme.headingFont}" font-size="15" fill="${escapeXml(theme.accentColor)}" letter-spacing="3">AAMANTRA DIGITAL INVITATION</text>
</svg>`;

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 800 },
    font: { loadSystemFonts: true },
  });
  return Buffer.from(resvg.render().asPng());
}
