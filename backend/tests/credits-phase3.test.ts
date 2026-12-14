import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  allocateCredits,
  consumeReservedCredit,
  ensureCreditWallet,
  estimateCampaignCredits,
  releaseUnusedReservation,
  reserveCredits,
} from "../src/modules/billing/credit.service";
import { CreditWallet } from "../src/modules/billing/credit.model";
import { setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("WhatsApp Credit Wallet, Ledger & Reservation Engine (Phase 3)", () => {
  it("estimates, reserves atomically under concurrency, deduplicates consumption, and releases unused credits", async () => {
    const owner = await setupTenant("ORGANIZATION_OWNER");
    await allocateCredits(owner.org.id, 100, "PACKAGE_ALLOCATION", `alloc_${owner.org.id}`);

    // UAT-11: Estimate
    const est = await estimateCampaignCredits(owner.org.id, 60, "marketing");
    expect(est.estimatedTotalCredits).toBe(60);
    expect(est.availableBalance).toBe(100);
    expect(est.canLaunch).toBe(true);

    // UAT-12: Insufficient credits blocks launch
    await expect(
      reserveCredits(owner.org.id, new Types.ObjectId().toString(), 150, "res_over")
    ).rejects.toThrow(/INSUFFICIENT_CREDITS/);

    // UAT-13: Two simultaneous 60-credit campaigns -> only 1 succeeds, balance never negative
    const c1 = new Types.ObjectId().toString();
    const c2 = new Types.ObjectId().toString();
    const results = await Promise.allSettled([
      reserveCredits(owner.org.id, c1, 60, `res_${c1}`),
      reserveCredits(owner.org.id, c2, 60, `res_${c2}`),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const walletAfterRes = await CreditWallet.findOne({ organizationId: owner.org.id });
    expect(walletAfterRes!.availableBalance).toBe(40);
    expect(walletAfterRes!.reservedCredits).toBe(60);

    // UAT-14: Duplicate consumption idempotency
    const activeCampaignId = fulfilled[0] === results[0] ? c1 : c2;
    const msgId = new Types.ObjectId().toString();
    await consumeReservedCredit(owner.org.id, activeCampaignId, msgId, 1, `msg_${msgId}`);
    await consumeReservedCredit(owner.org.id, activeCampaignId, msgId, 1, `msg_${msgId}`);

    const walletAfterConsume = await CreditWallet.findOne({ organizationId: owner.org.id });
    expect(walletAfterConsume!.consumedCredits).toBe(1);
    expect(walletAfterConsume!.reservedCredits).toBe(59);

    // UAT-15: Release unused reservation
    await releaseUnusedReservation(owner.org.id, activeCampaignId, `rel_${activeCampaignId}`);
    const walletAfterRel = await CreditWallet.findOne({ organizationId: owner.org.id });
    expect(walletAfterRel!.reservedCredits).toBe(0);
    expect(walletAfterRel!.availableBalance).toBe(99);
  });

  it("blocks non-Super-Admin from manual wallet credit adjustments (UAT-25)", async () => {
    const owner = await setupTenant("ORGANIZATION_OWNER");
    const wallet = await ensureCreditWallet(owner.org.id);
    const res = await owner.api.post(`/api/v1/billing/admin/wallets/${wallet.id}/adjust`, {
      delta: 500,
      reason: "Unauthorized self-topup",
    });
    expect(res.status).toBe(403);
  });
});
