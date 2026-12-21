export type CategoryStatus = "active" | "configurable" | "future" | "inactive";
export type PackageStatus = "draft" | "active" | "inactive" | "archived";
export type VersionStatus = "draft" | "published" | "archived";
export type BillingType = "free" | "one_time" | "monthly" | "annual";
export type FeatureDevStatus =
  | "NOT_AVAILABLE"
  | "IN_DEVELOPMENT"
  | "TESTING"
  | "AVAILABLE"
  | "MAINTENANCE"
  | "DEPRECATED";

export interface PackageCategory {
  id: string;
  code: string;
  name: string;
  billingModel: string;
  description?: string;
  status: CategoryStatus;
  sortOrder: number;
}

export interface PackageLimits {
  maxEvents: number;
  maxFunctions: number;
  maxGuestContacts: number;
  includedWhatsAppCredits: number;
  creditResetFrequency?: "none" | "monthly" | "annual";
  maxOrganizerLogins: number;
  maxTeamMembers: number;
  includedSupportHours?: number;
  physicalExecutiveDays?: number;
}

export interface PackageVersion {
  id: string;
  packageId: string;
  versionNumber: number;
  versionLabel: string;
  standardPricePaise: number;
  sellingPricePaise: number;
  currency: string;
  gstPercent: number;
  billingType: BillingType;
  validityValue: number;
  validityUnit: "days" | "months" | "years";
  limits: PackageLimits;
  supportLevel: "standard" | "priority" | "dedicated";
  status: VersionStatus;
  publishedAt?: string;
}

export interface FeatureMasterItem {
  id: string;
  key: string;
  name: string;
  category: string;
  description?: string;
  developmentStatus: FeatureDevStatus;
  sortOrder: number;
}

export interface AdminPackage {
  id: string;
  categoryCode: string;
  code: string;
  name: string;
  shortDescription?: string;
  status: PackageStatus;
  publicVisibility: boolean;
  displayOrder: number;
  recommended: boolean;
  currentPublishedVersionId?: string;
  versions: PackageVersion[];
}

export interface PublicPackage {
  description?: string;
  id: string;
  categoryCode: string;
  code: string;
  name: string;
  shortDescription?: string;
  recommended: boolean;
  version: PackageVersion;
  features: Array<{ key: string; name: string; category: string }>;
}

export function formatPaiseToInr(paise: number): string {
  if (paise === 0) return "Free";
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString("en-IN")}`;
}
