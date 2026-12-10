import { Router } from "express";
import { requirePermission, requirePlatformAdmin } from "../../middleware/rbac";
import * as controller from "./controller";

/** Mounted behind authenticate + resolveTenant. */
export const billingRouter = Router();

billingRouter.get("/plans", controller.listPlans);
billingRouter.post("/plans", requirePlatformAdmin, controller.createPlan);
billingRouter.patch("/plans/:id", requirePlatformAdmin, controller.updatePlan);
billingRouter.post("/organizations/:orgId/subscription", requirePlatformAdmin, controller.setOrgSubscription);

billingRouter.use(requirePermission("settings:manage"));
billingRouter.get("/usage", controller.usage);
billingRouter.get("/subscription", controller.subscription);
billingRouter.get("/invoices", controller.invoices);
