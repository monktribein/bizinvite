import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions } from "../../common/utils/model";

export const CATEGORY_STATUSES = ["active", "configurable", "future", "inactive"] as const;
export type CategoryStatus = (typeof CATEGORY_STATUSES)[number];

export const PACKAGE_STATUSES = ["draft", "active", "inactive", "archived"] as const;
export type PackageStatus = (typeof PACKAGE_STATUSES)[number];

export const VERSION_STATUSES = ["draft", "published", "archived"] as const;
export type VersionStatus = (typeof VERSION_STATUSES)[number];

export const BILLING_TYPES = ["free", "one_time", "monthly", "annual"] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const FEATURE_DEV_STATUSES = [
  "NOT_AVAILABLE",
  "IN_DEVELOPMENT",
  "TESTING",
  "AVAILABLE",
  "MAINTENANCE",
  "DEPRECATED",
] as const;
export type FeatureDevStatus = (typeof FEATURE_DEV_STATUSES)[number];

const packageCategorySchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 16 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    billingModel: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: CATEGORY_STATUSES, default: "configurable" },
    sortOrder: { type: Number, default: 0 },
  },
  { ...baseSchemaOptions(), collection: "packageCategories" }
);
packageCategorySchema.index({ status: 1, sortOrder: 1 });
export type PackageCategoryDoc = HydratedDocument<InferSchemaType<typeof packageCategorySchema>>;
export const PackageCategory = model("PackageCategory", packageCategorySchema);

const packageSchema = new Schema(
  {
    categoryCode: { type: String, required: true, uppercase: true, trim: true, maxlength: 16 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 32 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    shortDescription: { type: String, trim: true, maxlength: 240 },
    description: { type: String, trim: true, maxlength: 2000 },
    currentPublishedVersionId: { type: Schema.Types.ObjectId, ref: "PackageVersion" },
    status: { type: String, enum: PACKAGE_STATUSES, default: "draft" },
    publicVisibility: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
    recommended: { type: Boolean, default: false },
  },
  { ...baseSchemaOptions(), collection: "packages" }
);
packageSchema.index({ categoryCode: 1, status: 1, publicVisibility: 1, displayOrder: 1 });
export type PackageDoc = HydratedDocument<InferSchemaType<typeof packageSchema>>;
export const Package = model("Package", packageSchema);

const packageVersionSchema = new Schema(
  {
    packageId: { type: Schema.Types.ObjectId, ref: "Package", required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    versionLabel: { type: String, required: true, trim: true, maxlength: 32 },
    /** All monetary values stored in integer minor units (paise). */
    standardPricePaise: { type: Number, required: true, min: 0 },
    sellingPricePaise: { type: Number, required: true, min: 0 },
    promoPricePaise: { type: Number, min: 0 },
    promoStartAt: { type: Date },
    promoEndAt: { type: Date },
    currency: { type: String, default: "INR", maxlength: 10 },
    gstPercent: { type: Number, default: 18, min: 0, max: 100 },
    billingType: { type: String, enum: BILLING_TYPES, required: true },
    billingInterval: { type: String, enum: ["none", "month", "year"], default: "none" },
    eventAllowancePeriod: { type: String, enum: ["per_purchase", "monthly", "annual"], default: "per_purchase" },
    validityValue: { type: Number, required: true, min: 1 },
    validityUnit: { type: String, enum: ["days", "months", "years"], default: "days" },
    limits: {
      maxEvents: { type: Number, default: 1 }, // -1 means unlimited
      maxFunctions: { type: Number, default: 1 }, // -1 means unlimited
      maxGuestContacts: { type: Number, default: 50 }, // -1 means unlimited
      includedWhatsAppCredits: { type: Number, default: 0, min: 0 },
      creditResetFrequency: { type: String, enum: ["none", "monthly", "annual"], default: "none" },
      maxOrganizerLogins: { type: Number, default: 1, min: 1 },
      maxTeamMembers: { type: Number, default: 1, min: 1 },
      includedSupportHours: { type: Number, default: 0, min: 0 },
      physicalExecutiveDays: { type: Number, default: 0, min: 0 },
    },
    supportLevel: { type: String, enum: ["standard", "priority", "dedicated"], default: "standard" },
    referralCommissionPercent: { type: Number, default: 0, min: 0, max: 100 },
    upgradeEligible: { type: Boolean, default: true },
    renewalEligible: { type: Boolean, default: true },
    addonEligible: { type: Boolean, default: true },
    termsAndConditions: { type: String, trim: true, maxlength: 4000 },
    status: { type: String, enum: VERSION_STATUSES, default: "draft" },
    publishedAt: { type: Date },
  },
  { ...baseSchemaOptions(), collection: "packageVersions" }
);
packageVersionSchema.index({ packageId: 1, versionNumber: 1 }, { unique: true });
packageVersionSchema.index({ packageId: 1, status: 1 });
export type PackageVersionDoc = HydratedDocument<InferSchemaType<typeof packageVersionSchema>>;
export const PackageVersion = model("PackageVersion", packageVersionSchema);

const featureMasterSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 64 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, trim: true, maxlength: 64 },
    description: { type: String, trim: true, maxlength: 500 },
    developmentStatus: { type: String, enum: FEATURE_DEV_STATUSES, default: "AVAILABLE" },
    sortOrder: { type: Number, default: 0 },
  },
  { ...baseSchemaOptions(), collection: "featureMaster" }
);
featureMasterSchema.index({ category: 1, sortOrder: 1 });
export type FeatureMasterDoc = HydratedDocument<InferSchemaType<typeof featureMasterSchema>>;
export const FeatureMaster = model("FeatureMaster", featureMasterSchema);

const packageFeatureSchema = new Schema(
  {
    packageVersionId: { type: Schema.Types.ObjectId, ref: "PackageVersion", required: true },
    featureKey: { type: String, required: true, uppercase: true, trim: true, maxlength: 64 },
    enabled: { type: Boolean, default: false },
  },
  { ...baseSchemaOptions(), collection: "packageFeatures" }
);
packageFeatureSchema.index({ packageVersionId: 1, featureKey: 1 }, { unique: true });
export type PackageFeatureDoc = HydratedDocument<InferSchemaType<typeof packageFeatureSchema>>;
export const PackageFeature = model("PackageFeature", packageFeatureSchema);

/** Immutable entitlement snapshot captured when a subscription is activated. */
const subscriptionEntitlementSnapshotSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription", required: true, unique: true },
    packageId: { type: Schema.Types.ObjectId, ref: "Package" },
    packageVersionId: { type: Schema.Types.ObjectId, ref: "PackageVersion" },
    packageCode: { type: String },
    packageName: { type: String },
    versionLabel: { type: String },
    purchasePricePaise: { type: Number, default: 0 },
    discountPaise: { type: Number, default: 0 },
    taxPaise: { type: Number, default: 0 },
    limits: {
      maxEvents: { type: Number, default: 1 },
      maxFunctions: { type: Number, default: 1 },
      maxGuestContacts: { type: Number, default: 50 },
      includedWhatsAppCredits: { type: Number, default: 0 },
      maxOrganizerLogins: { type: Number, default: 1 },
      maxTeamMembers: { type: Number, default: 1 },
    },
    enabledFeatureKeys: { type: [String], default: [] },
    grantedFeatures: { type: [String], default: [] },
    revokedFeatures: { type: [String], default: [] },
    validityDays: { type: Number, default: 30 },
    commercialTerms: { type: String },
  },
  { ...baseSchemaOptions(), collection: "subscriptionEntitlementSnapshots" }
);
subscriptionEntitlementSnapshotSchema.index({ organizationId: 1 });
export type SubscriptionEntitlementSnapshotDoc = HydratedDocument<
  InferSchemaType<typeof subscriptionEntitlementSnapshotSchema>
>;
export const SubscriptionEntitlementSnapshot = model(
  "SubscriptionEntitlementSnapshot",
  subscriptionEntitlementSnapshotSchema
);
