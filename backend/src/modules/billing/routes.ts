import { Router } from "express";
import { requirePermission, requirePlatformAdmin } from "../../middleware/rbac";
import * as controller from "./controller";
import * as packageController from "./package.controller";
import * as customers from "./customers.admin";

/** Mounted behind authenticate + resolveTenant. */
export const billingRouter = Router();

billingRouter.get("/plans", controller.listPlans);
billingRouter.get("/entitlements", controller.entitlements);
billingRouter.post("/plans", requirePlatformAdmin, controller.createPlan);
billingRouter.patch("/plans/:id", requirePlatformAdmin, controller.updatePlan);
billingRouter.post("/organizations/:orgId/subscription", requirePlatformAdmin, controller.setOrgSubscription);

// Super Admin Package & Feature Master routes
billingRouter.get("/admin/categories", requirePlatformAdmin, packageController.listCategories);
billingRouter.patch("/admin/categories/:code", requirePlatformAdmin, packageController.updateCategoryStatus);
billingRouter.get("/admin/packages", requirePlatformAdmin, packageController.listPackages);
billingRouter.post("/admin/packages", requirePlatformAdmin, packageController.createPackage);
billingRouter.patch("/admin/packages/:id", requirePlatformAdmin, packageController.updatePackage);
billingRouter.post("/admin/packages/:id/versions", requirePlatformAdmin, packageController.createVersion);
billingRouter.get("/admin/package-versions/:id/features", requirePlatformAdmin, packageController.listVersionFeatures);
billingRouter.patch("/admin/package-versions/:id/features", requirePlatformAdmin, packageController.updateVersionFeatures);
billingRouter.patch("/admin/package-versions/:id/limits", requirePlatformAdmin, packageController.updateVersionLimits);
billingRouter.post("/admin/package-versions/:id/publish", requirePlatformAdmin, packageController.publishVersion);
billingRouter.get("/admin/features", requirePlatformAdmin, packageController.listFeatures);
billingRouter.patch("/admin/features/:key", requirePlatformAdmin, packageController.updateFeatureStatus);
billingRouter.get("/admin/credit-rates", requirePlatformAdmin, controller.listCreditRates);
billingRouter.post("/admin/credit-rates", requirePlatformAdmin, controller.createCreditRate);
billingRouter.post("/admin/wallets/:id/adjust", requirePlatformAdmin, controller.adjustWallet);
billingRouter.get("/admin/orders", requirePlatformAdmin, controller.listAdminOrders);
billingRouter.post("/admin/orders/:id/verify-offline", requirePlatformAdmin, controller.verifyOfflineOrder);
billingRouter.post("/admin/orders/:id/refund", requirePlatformAdmin, controller.refundOrder);
billingRouter.post("/admin/coupons", requirePlatformAdmin, controller.createCoupon);
billingRouter.get("/admin/commercial-reports", requirePlatformAdmin, controller.commercialReports);
billingRouter.get("/admin/commercial-reports/export", requirePlatformAdmin, controller.exportCommercialReports);
billingRouter.get("/admin/organizations", requirePlatformAdmin, controller.listAdminOrganizations);
billingRouter.patch("/admin/organizations/:orgId/contact", requirePlatformAdmin, customers.updateContact);
billingRouter.patch("/admin/organizations/:orgId/status", requirePlatformAdmin, customers.updateStatus);
billingRouter.put("/admin/organizations/:orgId/plan", requirePlatformAdmin, customers.updatePlan);
billingRouter.post("/admin/organizations/:orgId/delete", requirePlatformAdmin, customers.deleteCustomer);
billingRouter.post("/admin/organizations/:orgId/grant-test-plan", requirePlatformAdmin, controller.grantTestPlan);
billingRouter.patch("/admin/organizations/:orgId/feature-overrides", requirePlatformAdmin, controller.updateOrgFeatureOverrides);

billingRouter.post("/subscriptions/upgrade-preview", controller.upgradePreview);
billingRouter.post("/subscriptions/upgrade", controller.upgradeSubscription);
billingRouter.post("/subscriptions/renew", controller.renewSubscription);
billingRouter.post("/coupons/validate", controller.validateCoupon);
billingRouter.post("/service-requests", controller.createServiceRequest);

billingRouter.get("/add-ons", controller.listAddOns);
billingRouter.get("/orders", controller.listOrders);
billingRouter.post("/orders", controller.createOrder);
billingRouter.get("/wallet", controller.getWallet);
billingRouter.get("/wallet/transactions", controller.getWalletTransactions);
billingRouter.post("/campaigns/estimate", controller.estimateCampaign);

billingRouter.use(requirePermission("settings:manage"));
billingRouter.get("/usage", controller.usage);
billingRouter.get("/subscription", controller.subscription);
billingRouter.get("/invoices", controller.invoices);
billingRouter.post("/razorpay/order", controller.createRazorpayOrder);
billingRouter.post("/razorpay/verify", controller.verifyRazorpayPayment);
billingRouter.post("/orders/:id/complete-test-payment", controller.completeTestOrderPayment);
billingRouter.post("/subscription/complete-test-activation", controller.completeTestPlanActivation);
