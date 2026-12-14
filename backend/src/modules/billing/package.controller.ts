import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../common/utils/response";
import { parseId } from "../../common/validators/common";
import { CATEGORY_STATUSES, FEATURE_DEV_STATUSES, PACKAGE_STATUSES } from "./package.model";
import * as packageService from "./package.service";

export async function listCategories(req: Request, res: Response) {
  sendSuccess(req, res, await packageService.listAllCategories());
}

export async function updateCategoryStatus(req: Request, res: Response) {
  const { status } = z.object({ status: z.enum(CATEGORY_STATUSES) }).parse(req.body);
  sendSuccess(req, res, await packageService.updateCategoryStatus(String(req.params.code), status), {
    message: "Category status updated",
  });
}

export async function listPackages(req: Request, res: Response) {
  sendSuccess(req, res, await packageService.listAdminPackages());
}

export async function createPackage(req: Request, res: Response) {
  const body = z
    .object({
      categoryCode: z.string().trim().min(2).max(16),
      code: z.string().trim().min(2).max(32),
      name: z.string().trim().min(2).max(120),
      shortDescription: z.string().trim().max(240).optional(),
      description: z.string().trim().max(2000).optional(),
      publicVisibility: z.boolean().optional(),
      displayOrder: z.number().int().optional(),
      recommended: z.boolean().optional(),
      standardPricePaise: z.number().int().min(0),
      sellingPricePaise: z.number().int().min(0),
      gstPercent: z.number().min(0).max(100).optional(),
      billingType: z.enum(["free", "one_time", "monthly", "annual"]),
      validityValue: z.number().int().min(1),
      validityUnit: z.enum(["days", "months", "years"]).optional(),
      limits: z.object({
        maxEvents: z.number().int().min(-1),
        maxFunctions: z.number().int().min(-1),
        maxGuestContacts: z.number().int().min(-1),
        includedWhatsAppCredits: z.number().int().min(0),
        maxOrganizerLogins: z.number().int().min(1),
        maxTeamMembers: z.number().int().min(1).optional(),
      }),
      featureKeys: z.array(z.string()).optional(),
    })
    .parse(req.body);

  sendSuccess(req, res, await packageService.createAdminPackage(body), {
    status: 201,
    message: "Package created",
  });
}

export async function updatePackage(req: Request, res: Response) {
  const id = parseId(req.params.id, "Package");
  const body = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      shortDescription: z.string().trim().max(240).optional(),
      description: z.string().trim().max(2000).optional(),
      status: z.enum(PACKAGE_STATUSES).optional(),
      publicVisibility: z.boolean().optional(),
      displayOrder: z.number().int().optional(),
      recommended: z.boolean().optional(),
    })
    .parse(req.body);
  sendSuccess(req, res, await packageService.updateAdminPackageMeta(id, body), { message: "Package updated" });
}

export async function createVersion(req: Request, res: Response) {
  const id = parseId(req.params.id, "Package");
  const body = z
    .object({
      standardPricePaise: z.number().int().min(0).optional(),
      sellingPricePaise: z.number().int().min(0).optional(),
      gstPercent: z.number().min(0).max(100).optional(),
      validityValue: z.number().int().min(1).optional(),
      validityUnit: z.enum(["days", "months", "years"]).optional(),
      limits: z.record(z.string(), z.unknown()).optional(),
      termsAndConditions: z.string().max(4000).optional(),
    })
    .parse(req.body);
  sendSuccess(req, res, await packageService.createPackageVersion(id, body), {
    status: 201,
    message: "New package version created",
  });
}

export async function listVersionFeatures(req: Request, res: Response) {
  const id = parseId(req.params.id, "PackageVersion");
  sendSuccess(req, res, await packageService.listVersionFeatures(id));
}

export async function updateVersionFeatures(req: Request, res: Response) {
  const id = parseId(req.params.id, "PackageVersion");
  const { features } = z
    .object({
      features: z.array(z.object({ featureKey: z.string().trim().min(1), enabled: z.boolean() })),
    })
    .parse(req.body);
  sendSuccess(req, res, await packageService.updateVersionFeatures(id, features), {
    message: "Version features updated",
  });
}

export async function updateVersionLimits(req: Request, res: Response) {
  const id = parseId(req.params.id, "PackageVersion");
  const { limits } = z.object({ limits: z.record(z.string(), z.unknown()) }).parse(req.body);
  sendSuccess(req, res, await packageService.updateVersionLimits(id, limits), {
    message: "Version limits updated",
  });
}

export async function publishVersion(req: Request, res: Response) {
  const id = parseId(req.params.id, "PackageVersion");
  sendSuccess(req, res, await packageService.publishPackageVersion(id), {
    message: "Package version published",
  });
}

export async function listFeatures(req: Request, res: Response) {
  sendSuccess(req, res, await packageService.listFeatureMaster());
}

export async function updateFeatureStatus(req: Request, res: Response) {
  const { developmentStatus } = z.object({ developmentStatus: z.enum(FEATURE_DEV_STATUSES) }).parse(req.body);
  sendSuccess(req, res, await packageService.updateFeatureMasterStatus(String(req.params.key), developmentStatus), {
    message: "Feature status updated",
  });
}
