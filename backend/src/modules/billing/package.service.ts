import { Errors } from "../../common/errors/app-error";
import {
  CategoryStatus,
  FeatureDevStatus,
  FeatureMaster,
  Package,
  PackageCategory,
  PackageFeature,
  PackageStatus,
  PackageVersion,
} from "./package.model";
import { ensurePackageCatalogSeeded } from "./package.seed";

export async function listPublicCategories() {
  await ensurePackageCatalogSeeded();
  const cats = await PackageCategory.find({ status: "active" }).sort({ sortOrder: 1 });
  return cats.map((c) => c.toJSON());
}

export async function listAllCategories() {
  await ensurePackageCatalogSeeded();
  const cats = await PackageCategory.find().sort({ sortOrder: 1 });
  return cats.map((c) => c.toJSON());
}

export async function updateCategoryStatus(code: string, status: CategoryStatus) {
  await ensurePackageCatalogSeeded();
  const cat = await PackageCategory.findOneAndUpdate(
    { code: code.toUpperCase() },
    { $set: { status } },
    { new: true }
  );
  if (!cat) throw Errors.notFound("PackageCategory");
  return cat.toJSON();
}

export async function listPublicPackages(categoryCode?: string) {
  await ensurePackageCatalogSeeded();
  const activeCats = await PackageCategory.find({ status: "active" }).select("code");
  const activeCatCodes = activeCats.map((c) => c.code);

  const query: Record<string, unknown> = {
    status: "active",
    publicVisibility: true,
    currentPublishedVersionId: { $exists: true, $ne: null },
    categoryCode: categoryCode ? categoryCode.toUpperCase() : { $in: activeCatCodes },
  };
  if (categoryCode && !activeCatCodes.includes(categoryCode.toUpperCase())) {
    return [];
  }

  const pkgs = await Package.find(query).sort({ categoryCode: 1, displayOrder: 1 });
  const versionIds = pkgs.map((p) => p.currentPublishedVersionId).filter(Boolean);
  const versions = await PackageVersion.find({ _id: { $in: versionIds }, status: "published" });
  const versionMap = new Map(versions.map((v) => [v.id as string, v.toJSON()]));

  const pkgFeatures = await PackageFeature.find({ packageVersionId: { $in: versionIds }, enabled: true });
  const featureMaster = await FeatureMaster.find().sort({ sortOrder: 1 });
  const featureNameMap = new Map(featureMaster.map((f) => [f.key, { name: f.name, category: f.category, developmentStatus: f.developmentStatus }]));

  const featuresByVer = new Map<string, Array<{ key: string; name: string; category: string }>>();
  for (const pf of pkgFeatures) {
    const meta = featureNameMap.get(pf.featureKey);
    if (!meta || meta.developmentStatus !== "AVAILABLE") continue;
    const vid = String(pf.packageVersionId);
    const list = featuresByVer.get(vid) ?? [];
    list.push({ key: pf.featureKey, name: meta.name, category: meta.category });
    featuresByVer.set(vid, list);
  }

  return pkgs
    .map((p) => {
      const ver = versionMap.get(String(p.currentPublishedVersionId));
      if (!ver) return null;
      return {
        ...p.toJSON(),
        id: p.id as string,
        version: ver,
        features: featuresByVer.get(String(p.currentPublishedVersionId)) ?? [],
      };
    })
    .filter(Boolean);
}

export async function getPublicPackageById(packageId: string) {
  await ensurePackageCatalogSeeded();
  const pkg = await Package.findOne({ _id: packageId, status: "active", publicVisibility: true });
  if (!pkg || !pkg.currentPublishedVersionId) throw Errors.notFound("Package");
  if (!(await PackageCategory.exists({ code: pkg.categoryCode, status: "active" }))) {
    throw Errors.notFound("Package");
  }
  const ver = await PackageVersion.findOne({ _id: pkg.currentPublishedVersionId, packageId: pkg._id, status: "published" });
  if (!ver) throw Errors.notFound("PackageVersion");
  const pfs = await PackageFeature.find({ packageVersionId: ver._id, enabled: true });
  const fm = await FeatureMaster.find({ key: { $in: pfs.map((f) => f.featureKey) }, developmentStatus: "AVAILABLE" });
  return {
    ...pkg.toJSON(),
    id: pkg.id as string,
    version: { ...ver.toJSON(), id: ver.id as string },
    features: fm.map((f) => ({ key: f.key, name: f.name, category: f.category })),
  };
}

export async function comparePublicPackages(categoryCode?: string) {
  const packages = await listPublicPackages(categoryCode);
  const allFeatures = await FeatureMaster.find({ developmentStatus: "AVAILABLE" }).sort({ sortOrder: 1 });
  return {
    packages,
    featureMatrix: allFeatures.map((f) => ({
      key: f.key,
      name: f.name,
      category: f.category,
      includedInPackageIds: packages
        .filter((p) => p && p.features.some((pf) => pf.key === f.key))
        .map((p) => p!.id),
    })),
  };
}

// ─── Super Admin Services ────────────────────────────────────────────────────

export async function listAdminPackages() {
  await ensurePackageCatalogSeeded();
  const pkgs = await Package.find().sort({ categoryCode: 1, displayOrder: 1, createdAt: 1 });
  const versions = await PackageVersion.find().sort({ versionNumber: -1 });
  const versionsByPkg = new Map<string, ReturnType<typeof versions[number]["toJSON"]>[]>();
  for (const v of versions) {
    const pid = String(v.packageId);
    const list = versionsByPkg.get(pid) ?? [];
    list.push(v.toJSON());
    versionsByPkg.set(pid, list);
  }
  return pkgs.map((p) => ({
    ...p.toJSON(),
    versions: versionsByPkg.get(p.id as string) ?? [],
  }));
}

export async function createAdminPackage(input: {
  categoryCode: string;
  code: string;
  name: string;
  shortDescription?: string;
  description?: string;
  publicVisibility?: boolean;
  displayOrder?: number;
  recommended?: boolean;
  standardPricePaise: number;
  sellingPricePaise: number;
  gstPercent?: number;
  billingType: "free" | "one_time" | "monthly" | "annual";
  validityValue: number;
  validityUnit?: "days" | "months" | "years";
  limits: {
    maxEvents: number;
    maxFunctions: number;
    maxGuestContacts: number;
    includedWhatsAppCredits: number;
    maxOrganizerLogins: number;
    maxTeamMembers?: number;
  };
  featureKeys?: string[];
}) {
  await ensurePackageCatalogSeeded();
  const code = input.code.toUpperCase().trim();
  if (await Package.exists({ code })) throw Errors.conflict(`Package code "${code}" already exists`);
  if (!(await PackageCategory.exists({ code: input.categoryCode.toUpperCase() }))) {
    throw Errors.notFound("PackageCategory");
  }

  const pkg = await Package.create({
    categoryCode: input.categoryCode.toUpperCase(),
    code,
    name: input.name,
    shortDescription: input.shortDescription,
    description: input.description,
    status: "draft",
    publicVisibility: Boolean(input.publicVisibility),
    displayOrder: input.displayOrder ?? 0,
    recommended: Boolean(input.recommended),
  });

  const version = await PackageVersion.create({
    packageId: pkg._id,
    versionNumber: 1,
    versionLabel: "v1.0",
    standardPricePaise: input.standardPricePaise,
    sellingPricePaise: input.sellingPricePaise,
    currency: "INR",
    gstPercent: input.gstPercent ?? 18,
    billingType: input.billingType,
    validityValue: input.validityValue,
    validityUnit: input.validityUnit ?? "days",
    limits: {
      ...input.limits,
      maxTeamMembers: input.limits.maxTeamMembers ?? input.limits.maxOrganizerLogins,
    },
    status: "draft",
  });

  if (input.featureKeys?.length) {
    await PackageFeature.insertMany(
      input.featureKeys.map((k) => ({ packageVersionId: version._id, featureKey: k.toUpperCase(), enabled: true })),
      { ordered: false }
    );
  }

  return { package: pkg.toJSON(), version: version.toJSON() };
}

export async function updateAdminPackageMeta(
  packageId: string,
  changes: Partial<{
    name: string;
    shortDescription: string;
    description: string;
    status: PackageStatus;
    publicVisibility: boolean;
    displayOrder: number;
    recommended: boolean;
  }>
) {
  const pkg = await Package.findByIdAndUpdate(packageId, { $set: changes }, { new: true });
  if (!pkg) throw Errors.notFound("Package");
  return pkg.toJSON();
}

export async function createPackageVersion(
  packageId: string,
  input: Partial<{
    standardPricePaise: number;
    sellingPricePaise: number;
    gstPercent: number;
    validityValue: number;
    validityUnit: "days" | "months" | "years";
    limits: Record<string, unknown>;
    termsAndConditions: string;
  }>
) {
  const pkg = await Package.findById(packageId);
  if (!pkg) throw Errors.notFound("Package");

  const latest = await PackageVersion.findOne({ packageId }).sort({ versionNumber: -1 });
  const nextNum = (latest?.versionNumber ?? 0) + 1;

  const newVer = await PackageVersion.create({
    packageId: pkg._id,
    versionNumber: nextNum,
    versionLabel: `v${nextNum}.0`,
    standardPricePaise: input.standardPricePaise ?? latest?.standardPricePaise ?? 0,
    sellingPricePaise: input.sellingPricePaise ?? latest?.sellingPricePaise ?? 0,
    currency: latest?.currency ?? "INR",
    gstPercent: input.gstPercent ?? latest?.gstPercent ?? 18,
    billingType: latest?.billingType ?? "one_time",
    billingInterval: latest?.billingInterval ?? "none",
    eventAllowancePeriod: latest?.eventAllowancePeriod ?? "per_purchase",
    validityValue: input.validityValue ?? latest?.validityValue ?? 30,
    validityUnit: input.validityUnit ?? latest?.validityUnit ?? "days",
    limits: { ...(latest?.toObject().limits ?? {}), ...(input.limits ?? {}) },
    supportLevel: latest?.supportLevel ?? "standard",
    termsAndConditions: input.termsAndConditions ?? latest?.termsAndConditions,
    status: "draft",
  });

  if (latest) {
    const prevFeatures = await PackageFeature.find({ packageVersionId: latest._id, enabled: true });
    if (prevFeatures.length) {
      await PackageFeature.insertMany(
        prevFeatures.map((f) => ({ packageVersionId: newVer._id, featureKey: f.featureKey, enabled: true })),
        { ordered: false }
      );
    }
  }

  return newVer.toJSON();
}

export async function updateVersionFeatures(
  versionId: string,
  features: Array<{ featureKey: string; enabled: boolean }>
) {
  const ver = await PackageVersion.findById(versionId);
  if (!ver) throw Errors.notFound("PackageVersion");
  if (ver.status === "published") {
    throw Errors.validation("Published versions are immutable. Create a new version to modify features.");
  }

  for (const item of features) {
    await PackageFeature.updateOne(
      { packageVersionId: ver._id, featureKey: item.featureKey.toUpperCase() },
      { $set: { enabled: item.enabled } },
      { upsert: true }
    );
  }
  const updated = await PackageFeature.find({ packageVersionId: ver._id });
  return updated.map((f) => f.toJSON());
}

export async function updateVersionLimits(versionId: string, limits: Record<string, unknown>) {
  const ver = await PackageVersion.findById(versionId);
  if (!ver) throw Errors.notFound("PackageVersion");
  if (ver.status === "published") {
    throw Errors.validation("Published versions are immutable. Create a new version to modify limits.");
  }
  ver.limits = { ...(ver.limits as Record<string, unknown>), ...limits } as typeof ver.limits;
  await ver.save();
  return ver.toJSON();
}

export async function publishPackageVersion(versionId: string) {
  const ver = await PackageVersion.findById(versionId);
  if (!ver) throw Errors.notFound("PackageVersion");

  const enabledFeatures = await PackageFeature.find({ packageVersionId: ver._id, enabled: true });
  const keys = enabledFeatures.map((f) => f.featureKey);
  const unavailable = await FeatureMaster.find({
    key: { $in: keys },
    developmentStatus: { $in: ["NOT_AVAILABLE", "IN_DEVELOPMENT"] },
  });
  if (unavailable.length > 0) {
    throw Errors.validation(
      `Cannot publish version: ${unavailable.map((f) => `${f.key} (${f.developmentStatus})`).join(", ")} not yet AVAILABLE.`
    );
  }

  ver.status = "published";
  ver.publishedAt = new Date();
  await ver.save();

  await Package.findByIdAndUpdate(ver.packageId, {
    $set: { currentPublishedVersionId: ver._id, status: "active" },
  });

  return ver.toJSON();
}

export async function listFeatureMaster() {
  await ensurePackageCatalogSeeded();
  const features = await FeatureMaster.find().sort({ sortOrder: 1 });
  return features.map((f) => f.toJSON());
}

export async function updateFeatureMasterStatus(featureKey: string, developmentStatus: FeatureDevStatus) {
  const feature = await FeatureMaster.findOneAndUpdate(
    { key: featureKey.toUpperCase() },
    { $set: { developmentStatus } },
    { new: true }
  );
  if (!feature) throw Errors.notFound("FeatureMaster");
  return feature.toJSON();
}

export async function listVersionFeatures(versionId: string) {
  const pfs = await PackageFeature.find({ packageVersionId: versionId });
  return pfs.map((f) => f.toJSON());
}
