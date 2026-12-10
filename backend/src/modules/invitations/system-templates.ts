import { SystemCardTemplate, type SystemCardTemplateDoc } from "./model";

export interface SeedSystemTemplate {
  slug: string;
  category: "wedding" | "corporate" | "spiritual";
  name: string;
  layoutId: string;
  theme: {
    bgColor: string;
    cardColor: string;
    accentColor: string;
    textColor: string;
    borderColor: string;
    headingFont: string;
    bodyFont: string;
  };
  supportedFields: string[];
  supportedLanguages: string[];
  isActive: boolean;
  sortOrder: number;
}

export const SYSTEM_CARD_TEMPLATES: SeedSystemTemplate[] = [
  // Wedding (4 templates — Royal Ivory & Gold preserved first)
  {
    slug: "wedding-royal-ivory-gold",
    category: "wedding",
    name: "Royal Ivory & Gold",
    layoutId: "royal-frame",
    theme: {
      bgColor: "#1f1916",
      cardColor: "#fcf9f2",
      accentColor: "#8c6239",
      textColor: "#3a2e26",
      borderColor: "#c59d5f",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 1,
  },
  {
    slug: "wedding-crimson-marigold",
    category: "wedding",
    name: "Crimson & Marigold",
    layoutId: "arch-mandap",
    theme: {
      bgColor: "#3b0a14",
      cardColor: "#fff8f0",
      accentColor: "#9f1239",
      textColor: "#3b1d1d",
      borderColor: "#d97706",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 2,
  },
  {
    slug: "wedding-emerald-champagne",
    category: "wedding",
    name: "Emerald & Champagne",
    layoutId: "royal-frame",
    theme: {
      bgColor: "#062c22",
      cardColor: "#faf9f5",
      accentColor: "#065f46",
      textColor: "#1f2937",
      borderColor: "#ca8a04",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 3,
  },
  {
    slug: "wedding-blush-brass",
    category: "wedding",
    name: "Blush Rose & Brass",
    layoutId: "arch-mandap",
    theme: {
      bgColor: "#3f1d2b",
      cardColor: "#fff5f7",
      accentColor: "#9d174d",
      textColor: "#3b232b",
      borderColor: "#b45309",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 4,
  },

  // Corporate (3 templates)
  {
    slug: "corporate-executive-slate",
    category: "corporate",
    name: "Executive Slate & Gold",
    layoutId: "modern-clean",
    theme: {
      bgColor: "#0f172a",
      cardColor: "#ffffff",
      accentColor: "#1e3a8a",
      textColor: "#0f172a",
      borderColor: "#c59d5f",
      headingFont: "sans-serif",
      bodyFont: "sans-serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "speakerLine", "dressCode", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 1,
  },
  {
    slug: "corporate-midnight-silver",
    category: "corporate",
    name: "Midnight Navy & Silver",
    layoutId: "modern-clean",
    theme: {
      bgColor: "#111827",
      cardColor: "#f8fafc",
      accentColor: "#0f172a",
      textColor: "#1e293b",
      borderColor: "#64748b",
      headingFont: "sans-serif",
      bodyFont: "sans-serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "speakerLine", "dressCode", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 2,
  },
  {
    slug: "corporate-ivory-summit",
    category: "corporate",
    name: "Ivory Minimalist Summit",
    layoutId: "modern-clean",
    theme: {
      bgColor: "#1e293b",
      cardColor: "#fcfbf7",
      accentColor: "#334155",
      textColor: "#0f172a",
      borderColor: "#94a3b8",
      headingFont: "sans-serif",
      bodyFont: "sans-serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "speakerLine", "dressCode", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 3,
  },

  // Spiritual (3 templates)
  {
    slug: "spiritual-saffron-sandalwood",
    category: "spiritual",
    name: "Saffron & Sandalwood",
    layoutId: "sacred-lotus",
    theme: {
      bgColor: "#431407",
      cardColor: "#fffaf0",
      accentColor: "#c2410c",
      textColor: "#431407",
      borderColor: "#ea580c",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "sevadarContact", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 1,
  },
  {
    slug: "spiritual-lotus-cream",
    category: "spiritual",
    name: "Sacred Lotus Cream",
    layoutId: "sacred-lotus",
    theme: {
      bgColor: "#3b170e",
      cardColor: "#fefce8",
      accentColor: "#9a3412",
      textColor: "#422006",
      borderColor: "#d97706",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "sevadarContact", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 2,
  },
  {
    slug: "spiritual-temple-gold",
    category: "spiritual",
    name: "Temple Gold & Maroon",
    layoutId: "royal-frame",
    theme: {
      bgColor: "#450a0a",
      cardColor: "#fffbeb",
      accentColor: "#991b1b",
      textColor: "#450a0a",
      borderColor: "#ca8a04",
      headingFont: "Georgia, serif",
      bodyFont: "Georgia, serif",
    },
    supportedFields: ["hostNames", "eventTitle", "dateText", "timeText", "venueText", "mapUrl", "functionsText", "sevadarContact", "customMessage"],
    supportedLanguages: ["en", "hi", "bilingual"],
    isActive: true,
    sortOrder: 3,
  },
];

let seeded = false;

/** Idempotently ensures all global system card templates exist in MongoDB. */
export async function ensureSystemCardTemplates(): Promise<void> {
  if (seeded && (await SystemCardTemplate.countDocuments({ isActive: true })) >= SYSTEM_CARD_TEMPLATES.length) {
    return;
  }
  for (const tpl of SYSTEM_CARD_TEMPLATES) {
    await SystemCardTemplate.updateOne(
      { slug: tpl.slug },
      { $setOnInsert: tpl },
      { upsert: true }
    );
  }
  seeded = true;
}

export function normalizeTemplateCategory(category?: string | null): "wedding" | "corporate" | "spiritual" {
  const c = (category || "").toLowerCase();
  if (["corporate", "conference", "launch", "workshop", "exhibition"].includes(c)) return "corporate";
  if (["spiritual", "cultural"].includes(c)) return "spiritual";
  return "wedding";
}

export async function getDefaultSystemTemplateForCategory(category?: string | null): Promise<SystemCardTemplateDoc> {
  await ensureSystemCardTemplates();
  const normalized = normalizeTemplateCategory(category);
  const doc = await SystemCardTemplate.findOne({ category: normalized, isActive: true }).sort({ sortOrder: 1 });
  if (doc) return doc;
  return (await SystemCardTemplate.findOne({ isActive: true }).sort({ sortOrder: 1 }))!;
}
