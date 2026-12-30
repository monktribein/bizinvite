import { FeatureDevStatus, FeatureMaster, Package, PackageCategory, PackageFeature, PackageVersion } from "./package.model";

const CATEGORIES = [
  { code: "WED", name: "NimantranAI Wedding", billingModel: "Per wedding", status: "active", sortOrder: 1 },
  { code: "PTY", name: "NimantranAI Celebration", billingModel: "Per event", status: "active", sortOrder: 2 },
  { code: "FAM", name: "NimantranAI Family", billingModel: "Annual", status: "configurable", sortOrder: 3 },
  { code: "PRO", name: "NimantranAI Pro", billingModel: "Monthly / Annual", status: "configurable", sortOrder: 4 },
  { code: "COR", name: "NimantranAI Corporate", billingModel: "Per event / Subscription", status: "future", sortOrder: 5 },
  { code: "SPR", name: "NimantranAI Spiritual", billingModel: "Per event / Subscription", status: "future", sortOrder: 6 },
  { code: "CON", name: "NimantranAI Concierge", billingModel: "Managed-service add-on", status: "configurable", sortOrder: 7 },
] as const;

const FEATURES: Array<{ key: string; name: string; category: string; developmentStatus: FeatureDevStatus }> = [
  { key: "EVENT_CREATE", name: "Event creation", category: "Events", developmentStatus: "AVAILABLE" },
  { key: "EVENT_MULTI_FUNCTION", name: "Multiple functions", category: "Events", developmentStatus: "AVAILABLE" },
  { key: "GUEST_MANUAL_ADD", name: "Manual guest entry", category: "Guests", developmentStatus: "AVAILABLE" },
  { key: "GUEST_BULK_IMPORT", name: "Excel/CSV guest import", category: "Guests", developmentStatus: "AVAILABLE" },
  { key: "GUEST_SEGMENTATION", name: "Guest segmentation", category: "Guests", developmentStatus: "AVAILABLE" },
  { key: "GUEST_FAMILY_DIRECTORY", name: "Reusable family directory", category: "Guests", developmentStatus: "IN_DEVELOPMENT" },
  { key: "INVITE_DIGITAL", name: "Digital invitation", category: "Invitations", developmentStatus: "AVAILABLE" },
  { key: "INVITE_MANUAL_SHARE", name: "Manual invitation sharing", category: "Invitations", developmentStatus: "AVAILABLE" },
  { key: "INVITE_WHATSAPP", name: "Personalized WhatsApp invitation", category: "Invitations", developmentStatus: "AVAILABLE" },
  { key: "INVITE_VIDEO_PERSONALIZED", name: "Personalized video invitation", category: "Invitations", developmentStatus: "AVAILABLE" },
  { key: "RSVP_BASIC", name: "Basic RSVP", category: "RSVP", developmentStatus: "AVAILABLE" },
  { key: "RSVP_FAMILY", name: "Family-wise RSVP", category: "RSVP", developmentStatus: "AVAILABLE" },
  { key: "RSVP_FUNCTION", name: "Function-wise RSVP", category: "RSVP", developmentStatus: "AVAILABLE" },
  { key: "RSVP_MANUAL_UPDATE", name: "Manual RSVP update", category: "RSVP", developmentStatus: "AVAILABLE" },
  { key: "REMINDER_AUTO", name: "Automated RSVP reminders", category: "Reminders", developmentStatus: "AVAILABLE" },
  { key: "REMINDER_SCHEDULED", name: "Scheduled event reminders", category: "Reminders", developmentStatus: "AVAILABLE" },
  { key: "REMINDER_HOST_VOICE", name: "Personalized host voice reminder", category: "Reminders", developmentStatus: "NOT_AVAILABLE" },
  { key: "EVENT_MICROSITE", name: "Event information page", category: "Guest Portal", developmentStatus: "AVAILABLE" },
  { key: "VENUE_MAPS", name: "Venue navigation", category: "Guest Portal", developmentStatus: "AVAILABLE" },
  { key: "LANGUAGE_MULTILINGUAL", name: "Hindi and English support", category: "Guest Portal", developmentStatus: "AVAILABLE" },
  { key: "MESSAGE_TRACKING", name: "WhatsApp delivery tracking", category: "Messaging", developmentStatus: "AVAILABLE" },
  { key: "DASHBOARD_BASIC", name: "Basic dashboard", category: "Analytics", developmentStatus: "AVAILABLE" },
  { key: "DASHBOARD_ADVANCED", name: "Advanced dashboard", category: "Analytics", developmentStatus: "AVAILABLE" },
  { key: "ATTENDANCE_ESTIMATION", name: "Expected attendance calculation", category: "Analytics", developmentStatus: "AVAILABLE" },
  { key: "FAMILY_MULTI_ACCESS", name: "Bride and groom family access", category: "Team", developmentStatus: "AVAILABLE" },
  { key: "FAMILY_OCCASION_CALENDAR", name: "Family occasion calendar", category: "Events", developmentStatus: "IN_DEVELOPMENT" },
  { key: "ACCOMMODATION_MANAGE", name: "Accommodation management", category: "Logistics", developmentStatus: "AVAILABLE" },
  { key: "TRANSPORT_MANAGE", name: "Transportation management", category: "Logistics", developmentStatus: "AVAILABLE" },
  { key: "QR_PASS", name: "Digital QR guest pass", category: "Check-in", developmentStatus: "AVAILABLE" },
  { key: "QR_CHECKIN", name: "QR check-in", category: "Check-in", developmentStatus: "AVAILABLE" },
  { key: "ATTENDANCE_LIVE", name: "Live attendance dashboard", category: "Check-in", developmentStatus: "AVAILABLE" },
  { key: "GUEST_SUPPORT", name: "Guest assistance requests", category: "Support", developmentStatus: "AVAILABLE" },
  { key: "GUEST_VIP", name: "VIP guest management", category: "Guests", developmentStatus: "NOT_AVAILABLE" },
  { key: "VIP_ARRIVAL_ALERT", name: "VIP arrival notification", category: "Check-in", developmentStatus: "NOT_AVAILABLE" },
  { key: "THANKYOU_AUTO", name: "Automated thank-you messages", category: "Messaging", developmentStatus: "AVAILABLE" },
  { key: "PHOTO_SHARE", name: "Photo and video sharing links", category: "Guest Portal", developmentStatus: "AVAILABLE" },
  { key: "REPORT_ADVANCED", name: "Advanced reports", category: "Analytics", developmentStatus: "AVAILABLE" },
  { key: "REPORT_EXPORT", name: "Excel report export", category: "Analytics", developmentStatus: "AVAILABLE" },
  { key: "CLIENT_MANAGE", name: "Multiple customer management", category: "Pro", developmentStatus: "NOT_AVAILABLE" },
  { key: "CLIENT_DASHBOARD", name: "Client dashboard access", category: "Pro", developmentStatus: "NOT_AVAILABLE" },
  { key: "BRAND_CUSTOM", name: "Custom business branding", category: "Pro", developmentStatus: "NOT_AVAILABLE" },
  { key: "BRANCH_MULTI", name: "Multiple branch management", category: "Pro", developmentStatus: "NOT_AVAILABLE" },
  { key: "SUPPORT_PRIORITY", name: "Priority support", category: "Support", developmentStatus: "AVAILABLE" },
  { key: "SUPPORT_ASSISTED_SETUP", name: "Assisted event setup", category: "Support", developmentStatus: "AVAILABLE" },
  { key: "SUPPORT_ACCOUNT_MANAGER", name: "Dedicated account manager", category: "Support", developmentStatus: "NOT_AVAILABLE" },
  { key: "CONCIERGE_REMOTE", name: "Remote concierge", category: "Concierge", developmentStatus: "AVAILABLE" },
  { key: "CONCIERGE_ONSITE", name: "Physical executive support", category: "Concierge", developmentStatus: "NOT_AVAILABLE" },
  { key: "HOST_DAILY_REPORT", name: "Daily personalized host reports", category: "Analytics", developmentStatus: "NOT_AVAILABLE" },
];

const WED_FREE_FEATURES = [
  "EVENT_CREATE", "INVITE_DIGITAL", "EVENT_MICROSITE", "VENUE_MAPS",
  "LANGUAGE_MULTILINGUAL", "GUEST_MANUAL_ADD", "INVITE_MANUAL_SHARE", "RSVP_BASIC", "DASHBOARD_BASIC",
];
const WED_ESSENTIAL_FEATURES = [
  ...WED_FREE_FEATURES,
  "EVENT_MULTI_FUNCTION", "GUEST_BULK_IMPORT", "INVITE_WHATSAPP", "RSVP_FAMILY", "RSVP_FUNCTION",
  "REMINDER_AUTO", "REMINDER_SCHEDULED", "MESSAGE_TRACKING", "DASHBOARD_ADVANCED",
];
const WED_SMART_FEATURES = [
  ...WED_ESSENTIAL_FEATURES,
  "GUEST_SEGMENTATION", "FAMILY_MULTI_ACCESS", "ATTENDANCE_ESTIMATION", "THANKYOU_AUTO", "REPORT_EXPORT",
];
const WED_PREMIUM_FEATURES = [
  ...WED_SMART_FEATURES,
  "ACCOMMODATION_MANAGE", "TRANSPORT_MANAGE", "QR_PASS", "QR_CHECKIN", "ATTENDANCE_LIVE", "GUEST_SUPPORT",
];
const WED_ROYAL_FEATURES = [
  ...WED_PREMIUM_FEATURES,
  "SUPPORT_ASSISTED_SETUP", "SUPPORT_PRIORITY",
];
const WED_PLATINUM_FEATURES = [
  ...WED_ROYAL_FEATURES,
  "INVITE_VIDEO_PERSONALIZED", "REMINDER_HOST_VOICE", "CONCIERGE_ONSITE", "GUEST_VIP",
  "VIP_ARRIVAL_ALERT", "HOST_DAILY_REPORT", "SUPPORT_ACCOUNT_MANAGER",
];

const PTY_MINI_FEATURES = [
  "EVENT_CREATE", "INVITE_DIGITAL", "INVITE_WHATSAPP", "EVENT_MICROSITE", "VENUE_MAPS",
  "GUEST_MANUAL_ADD", "GUEST_BULK_IMPORT", "RSVP_BASIC", "DASHBOARD_BASIC", "MESSAGE_TRACKING",
];
const PTY_SMART_FEATURES = [...PTY_MINI_FEATURES, "REMINDER_AUTO", "RSVP_FAMILY", "REMINDER_SCHEDULED"];
const PTY_PREMIUM_FEATURES = [
  ...PTY_SMART_FEATURES,
  "GUEST_SEGMENTATION", "THANKYOU_AUTO", "PHOTO_SHARE", "REPORT_ADVANCED", "REPORT_EXPORT",
];
const PTY_ELITE_FEATURES = [
  ...PTY_PREMIUM_FEATURES,
  "QR_PASS", "QR_CHECKIN", "ATTENDANCE_LIVE", "SUPPORT_PRIORITY",
];

interface SeedPkg {
  categoryCode: string;
  code: string;
  name: string;
  shortDescription: string;
  status: "draft" | "active";
  publicVisibility: boolean;
  displayOrder: number;
  recommended: boolean;
  pricePaise: number;
  standardPricePaise: number;
  billingType: "free" | "one_time";
  validityValue: number;
  limits: {
    maxEvents: number;
    maxFunctions: number;
    maxGuestContacts: number;
    includedWhatsAppCredits: number;
    maxOrganizerLogins: number;
    maxTeamMembers: number;
    physicalExecutiveDays?: number;
  };
  supportLevel: "standard" | "priority" | "dedicated";
  features: string[];
}

const PACKAGES_SEED: SeedPkg[] = [
  {
    categoryCode: "WED", code: "WED-01", name: "Wedding Free",
    shortDescription: "Try digital wedding invitations & basic RSVP for up to 50 contacts.",
    status: "active", publicVisibility: true, displayOrder: 1, recommended: false,
    pricePaise: 0, standardPricePaise: 0, billingType: "free", validityValue: 15,
    limits: { maxEvents: 1, maxFunctions: 1, maxGuestContacts: 50, includedWhatsAppCredits: 0, maxOrganizerLogins: 1, maxTeamMembers: 1 },
    supportLevel: "standard", features: WED_FREE_FEATURES,
  },
  {
    categoryCode: "WED", code: "WED-02", name: "Wedding Essential",
    shortDescription: "WhatsApp invitations, multi-function RSVP & automated reminders.",
    status: "active", publicVisibility: true, displayOrder: 2, recommended: false,
    pricePaise: 99900, standardPricePaise: 99900, billingType: "one_time", validityValue: 30,
    limits: { maxEvents: 1, maxFunctions: 3, maxGuestContacts: 100, includedWhatsAppCredits: 200, maxOrganizerLogins: 1, maxTeamMembers: 1 },
    supportLevel: "standard", features: WED_ESSENTIAL_FEATURES,
  },
  {
    categoryCode: "WED", code: "WED-03", name: "Wedding Smart",
    shortDescription: "Ideal for multi-function weddings with family access & Excel exports.",
    status: "active", publicVisibility: true, displayOrder: 3, recommended: true,
    pricePaise: 199900, standardPricePaise: 199900, billingType: "one_time", validityValue: 60,
    limits: { maxEvents: 1, maxFunctions: 5, maxGuestContacts: 300, includedWhatsAppCredits: 600, maxOrganizerLogins: 2, maxTeamMembers: 2 },
    supportLevel: "standard", features: WED_SMART_FEATURES,
  },
  {
    categoryCode: "WED", code: "WED-04", name: "Wedding Premium",
    shortDescription: "Full logistics, QR guest passes, mobile check-in & live attendance.",
    status: "active", publicVisibility: true, displayOrder: 4, recommended: false,
    pricePaise: 349900, standardPricePaise: 349900, billingType: "one_time", validityValue: 90,
    limits: { maxEvents: 1, maxFunctions: 10, maxGuestContacts: 500, includedWhatsAppCredits: 1200, maxOrganizerLogins: 5, maxTeamMembers: 5 },
    supportLevel: "standard", features: WED_PREMIUM_FEATURES,
  },
  {
    categoryCode: "WED", code: "WED-05", name: "Wedding Royal",
    shortDescription: "Unlimited functions, 1,000 contacts, assisted setup & priority support.",
    status: "active", publicVisibility: true, displayOrder: 5, recommended: false,
    pricePaise: 599900, standardPricePaise: 599900, billingType: "one_time", validityValue: 120,
    limits: { maxEvents: 1, maxFunctions: -1, maxGuestContacts: 1000, includedWhatsAppCredits: 2500, maxOrganizerLogins: 10, maxTeamMembers: 10 },
    supportLevel: "priority", features: WED_ROYAL_FEATURES,
  },
  {
    categoryCode: "WED", code: "WED-06", name: "Wedding Platinum",
    shortDescription: "Future enterprise wedding concierge package (unpublished draft).",
    status: "draft", publicVisibility: false, displayOrder: 6, recommended: false,
    pricePaise: 4999900, standardPricePaise: 5999900, billingType: "one_time", validityValue: 180,
    limits: { maxEvents: 1, maxFunctions: -1, maxGuestContacts: 5000, includedWhatsAppCredits: 15000, maxOrganizerLogins: 25, maxTeamMembers: 25, physicalExecutiveDays: 3 },
    supportLevel: "dedicated", features: WED_PLATINUM_FEATURES,
  },
  {
    categoryCode: "PTY", code: "PTY-01", name: "Celebration Mini",
    shortDescription: "Quick digital & WhatsApp invites for intimate parties up to 25 guests.",
    status: "active", publicVisibility: true, displayOrder: 1, recommended: false,
    pricePaise: 29900, standardPricePaise: 29900, billingType: "one_time", validityValue: 15,
    limits: { maxEvents: 1, maxFunctions: 1, maxGuestContacts: 25, includedWhatsAppCredits: 50, maxOrganizerLogins: 1, maxTeamMembers: 1 },
    supportLevel: "standard", features: PTY_MINI_FEATURES,
  },
  {
    categoryCode: "PTY", code: "PTY-02", name: "Celebration Smart",
    shortDescription: "Automated reminders & family attendance for birthdays & anniversaries.",
    status: "active", publicVisibility: true, displayOrder: 2, recommended: false,
    pricePaise: 59900, standardPricePaise: 59900, billingType: "one_time", validityValue: 30,
    limits: { maxEvents: 1, maxFunctions: 1, maxGuestContacts: 50, includedWhatsAppCredits: 120, maxOrganizerLogins: 1, maxTeamMembers: 1 },
    supportLevel: "standard", features: PTY_SMART_FEATURES,
  },
  {
    categoryCode: "PTY", code: "PTY-03", name: "Celebration Premium",
    shortDescription: "Segmentation, thank-you messages, photo links & Excel exports.",
    status: "active", publicVisibility: true, displayOrder: 3, recommended: true,
    pricePaise: 99900, standardPricePaise: 99900, billingType: "one_time", validityValue: 30,
    limits: { maxEvents: 1, maxFunctions: 1, maxGuestContacts: 100, includedWhatsAppCredits: 250, maxOrganizerLogins: 2, maxTeamMembers: 2 },
    supportLevel: "standard", features: PTY_PREMIUM_FEATURES,
  },
  {
    categoryCode: "PTY", code: "PTY-04", name: "Celebration Elite",
    shortDescription: "QR guest passes, live check-in & priority support for large parties.",
    status: "active", publicVisibility: true, displayOrder: 4, recommended: false,
    pricePaise: 199900, standardPricePaise: 199900, billingType: "one_time", validityValue: 60,
    limits: { maxEvents: 1, maxFunctions: 1, maxGuestContacts: 250, includedWhatsAppCredits: 500, maxOrganizerLogins: 3, maxTeamMembers: 3 },
    supportLevel: "priority", features: PTY_ELITE_FEATURES,
  },
];

let seededOnce = false;

export async function ensurePackageCatalogSeeded(): Promise<void> {
  if (seededOnce) return;

  for (const cat of CATEGORIES) {
    await PackageCategory.updateOne({ code: cat.code }, { $setOnInsert: cat }, { upsert: true });
    // Databases seeded earlier keep their names through $setOnInsert. Matching only the exact old
    // names (old brand and/or trademark sign) leaves any other rename alone.
    const oldBrand = cat.name.replace("NimantranAI", "Aamantra");
    await PackageCategory.updateOne(
      { code: cat.code, name: { $in: [oldBrand, `${oldBrand}\u2122`, `${cat.name}\u2122`] } },
      { $set: { name: cat.name } }
    );
  }

  for (let i = 0; i < FEATURES.length; i += 1) {
    const f = FEATURES[i];
    await FeatureMaster.updateOne(
      { key: f.key },
      { $setOnInsert: { ...f, sortOrder: i + 1 } },
      { upsert: true }
    );
  }

  for (const item of PACKAGES_SEED) {
    let pkg = await Package.findOne({ code: item.code });
    if (!pkg) {
      pkg = await Package.create({
        categoryCode: item.categoryCode,
        code: item.code,
        name: item.name,
        shortDescription: item.shortDescription,
        status: item.status,
        publicVisibility: item.publicVisibility,
        displayOrder: item.displayOrder,
        recommended: item.recommended,
      });
    }

    const existingVer = await PackageVersion.findOne({ packageId: pkg._id, versionNumber: 1 });
    if (!existingVer) {
      const versionStatus = item.status === "active" ? "published" : "draft";
      const ver = await PackageVersion.create({
        packageId: pkg._id,
        versionNumber: 1,
        versionLabel: "v1.0",
        standardPricePaise: item.standardPricePaise,
        sellingPricePaise: item.pricePaise,
        currency: "INR",
        gstPercent: 18,
        billingType: item.billingType,
        billingInterval: "none",
        eventAllowancePeriod: "per_purchase",
        validityValue: item.validityValue,
        validityUnit: "days",
        limits: {
          ...item.limits,
          creditResetFrequency: "none",
          includedSupportHours: 0,
          physicalExecutiveDays: item.limits.physicalExecutiveDays ?? 0,
        },
        supportLevel: item.supportLevel,
        status: versionStatus,
        publishedAt: versionStatus === "published" ? new Date() : undefined,
      });

      if (versionStatus === "published") {
        pkg.currentPublishedVersionId = ver._id;
        await pkg.save();
      }

      if (item.features.length > 0) {
        await PackageFeature.insertMany(
          item.features.map((featureKey) => ({
            packageVersionId: ver._id,
            featureKey,
            enabled: true,
          })),
          { ordered: false }
        ).catch(() => undefined);
      }
    }
  }

  seededOnce = true;
}

export function resetPackageSeedCache(): void {
  seededOnce = false;
}
