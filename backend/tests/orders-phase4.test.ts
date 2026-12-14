import { beforeEach, describe, expect, it } from "vitest";
import { CreditWallet } from "../src/modules/billing/credit.model";
import { getEntitlements } from "../src/modules/billing/entitlements.service";
import { AddOn } from "../src/modules/billing/order.model";
import {
  createAddOnOrder,
  createPackageOrder,
  ensureAddOnsSeeded,
  fulfillPaidOrder,
  refundOrder,
  verifyOfflineOrder,
} from "../src/modules/billing/order.service";
import { Package } from "../src/modules/billing/package.model";
import { ensurePackageCatalogSeeded, resetPackageSeedCache } from "../src/modules/billing/package.seed";
import { setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("Orders, Payments, Refunds & Digital Add-ons (Phase 4)", () => {
  beforeEach(() => {
    resetPackageSeedCache();
  });

  it("activates free package, fulfills paid package idempotently, rejects inactive Platinum, applies add-ons, and refunds", async () => {
    await ensurePackageCatalogSeeded();
    await ensureAddOnsSeeded();
    const owner = await setupTenant("ORGANIZATION_OWNER");

    // UAT-29: Inactive/draft Platinum rejected
    const platinum = await Package.findOne({ code: "WED-06" });
    await expect(
      createPackageOrder(owner.org.id, owner.user.id, { packageId: platinum!.id as string, termsAccepted: true })
    ).rejects.toThrow(/not available/);

    // UAT-01: Free package activates immediately
    const freePkg = await Package.findOne({ code: "WED-01" });
    const freeOrder = await createPackageOrder(owner.org.id, owner.user.id, {
      packageId: freePkg!.id as string,
      termsAccepted: true,
    });
    expect(freeOrder.status).toBe("PAID");
    expect((await getEntitlements(owner.org.id)).packageCode).toBe("WED-01");

    // UAT-02 & UAT-24: Paid package (WED-02: 100 guests, 200 credits) + duplicate fulfillment idempotency
    const essPkg = await Package.findOne({ code: "WED-02" });
    const essOrder = await createPackageOrder(owner.org.id, owner.user.id, {
      packageId: essPkg!.id as string,
      termsAccepted: true,
    });
    expect(essOrder.status).toBe("PENDING_PAYMENT");

    const essOrderId = (essOrder as unknown as { id: string }).id;
    const f1 = await verifyOfflineOrder(essOrderId, owner.user.id, "Bank ref 123");
    expect(f1.alreadyFulfilled).toBe(false);
    const f2 = await fulfillPaidOrder(owner.org.id, essOrderId, {
      method: "offline_manual",
      amountPaise: essOrder.totalPaise,
    });
    expect(f2.alreadyFulfilled).toBe(true);

    const walletAfterEss = await CreditWallet.findOne({ organizationId: owner.org.id });
    expect(walletAfterEss!.availableBalance).toBe(200);

    // UAT-17: Add-on ADD-01 (+100 guest contacts)
    const addGuest = await AddOn.findOne({ code: "ADD-01" });
    const addOrder = await createAddOnOrder(owner.org.id, owner.user.id, {
      addOnId: addGuest!.id as string,
      quantity: 1,
      termsAccepted: true,
    });
    await verifyOfflineOrder((addOrder as unknown as { id: string }).id, owner.user.id);
    expect((await getEntitlements(owner.org.id)).maxGuests).toBe(200);

    // UAT-16: Add-on ADD-02 (+100 WhatsApp credits)
    const addCredits = await AddOn.findOne({ code: "ADD-02" });
    const creditOrder = await createAddOnOrder(owner.org.id, owner.user.id, {
      addOnId: addCredits!.id as string,
      quantity: 1,
      termsAccepted: true,
    });
    await verifyOfflineOrder((creditOrder as unknown as { id: string }).id, owner.user.id);
    const walletAfterAdd = await CreditWallet.findOne({ organizationId: owner.org.id });
    expect(walletAfterAdd!.availableBalance).toBe(300);

    // UAT-33: Refund package order
    const refund = await refundOrder(essOrderId, owner.user.id, "Customer requested cancellation");
    expect(refund.status).toBe("processed");
    expect((await getEntitlements(owner.org.id)).status).toBe("cancelled");
  });
});
