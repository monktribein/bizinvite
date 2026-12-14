import { beforeEach, describe, expect, it } from "vitest";
import { CreditWallet } from "../src/modules/billing/credit.model";
import { allocateCredits } from "../src/modules/billing/credit.service";
import { getEntitlements } from "../src/modules/billing/entitlements.service";
import {
  createCoupon,
  executeUpgrade,
  renewSubscription,
  runSubscriptionExpiryJob,
  validateCoupon,
} from "../src/modules/billing/lifecycle.service";
import { createPackageOrder, verifyOfflineOrder } from "../src/modules/billing/order.service";
import { Package } from "../src/modules/billing/package.model";
import { ensurePackageCatalogSeeded, resetPackageSeedCache } from "../src/modules/billing/package.seed";
import { setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("Subscription Lifecycle, Upgrades, Coupons & Expiry Jobs (Phase 5)", () => {
  beforeEach(() => {
    resetPackageSeedCache();
  });

  it("upgrades Essential -> Smart allocating only credit delta, renews, validates coupons, and runs idempotent expiry", async () => {
    await ensurePackageCatalogSeeded();
    const owner = await setupTenant("ORGANIZATION_OWNER");

    const essPkg = await Package.findOne({ code: "WED-02" });
    const smartPkg = await Package.findOne({ code: "WED-03" });

    const essOrder = await createPackageOrder(owner.org.id, owner.user.id, {
      packageId: essPkg!.id as string,
      termsAccepted: true,
    });
    await verifyOfflineOrder((essOrder as unknown as { id: string }).id, owner.user.id);

    // UAT-18 & UAT-19: Upgrade WED-02 (200 credits) -> WED-03 (600 credits) => +400 delta
    const upg = await executeUpgrade(owner.org.id, smartPkg!.id as string, owner.user.id);
    expect(upg.preview.creditsDelta).toBe(400);
    expect((await getEntitlements(owner.org.id)).packageCode).toBe("WED-03");
    const wallet = await CreditWallet.findOne({ organizationId: owner.org.id });
    expect(wallet!.availableBalance).toBe(600);

    // UAT-23: Renew extends validity
    const renewed = await renewSubscription(owner.org.id, 30);
    expect(renewed.status).toBe("active");

    // Coupon validation
    const now = new Date();
    await createCoupon({
      code: "SAVE20",
      discountType: "percentage",
      discountValue: 20,
      maxDiscountPaise: 50000,
      startsAt: new Date(now.getTime() - 10000),
      expiresAt: new Date(now.getTime() + 86400000),
    });
    const cRes = await validateCoupon("SAVE20", 199900, "WED");
    expect(cRes.valid).toBe(true);
    expect(cRes.discountPaise).toBe(39980);

    // UAT-34: Idempotent expiry job
    const future = new Date(now.getTime() + 365 * 86400000);
    const firstRun = await runSubscriptionExpiryJob(future);
    expect(firstRun).toBeGreaterThanOrEqual(1);
    const secondRun = await runSubscriptionExpiryJob(future);
    expect(secondRun).toBe(0);

    // Extra credit allocation sanity
    await allocateCredits(owner.org.id, 10, "PROMOTIONAL_ALLOCATION", `promo_${owner.org.id}`);
    expect((await CreditWallet.findOne({ organizationId: owner.org.id }))!.availableBalance).toBe(610);
  });
});
