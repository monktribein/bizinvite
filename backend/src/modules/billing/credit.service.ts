import { Errors } from "../../common/errors/app-error";
import { CROSS_TENANT, isDuplicateKeyError } from "../../common/utils/model";
import {
  CreditReservation,
  CreditTransaction,
  CreditTxType,
  CreditWallet,
  MessageCategory,
  MessageCreditRate,
} from "./credit.model";

export async function ensureCreditWallet(organizationId: string, subscriptionId?: string) {
  let wallet = await CreditWallet.findOne({ organizationId });
  if (!wallet) {
    wallet = await CreditWallet.create({
      organizationId,
      ...(subscriptionId ? { subscriptionId } : {}),
    });
  }
  return wallet;
}

export async function getCreditRate(messageCategory: MessageCategory = "marketing", recipientCountry = "IN") {
  const now = new Date();
  const rate = await MessageCreditRate.findOne({
    messageCategory,
    recipientCountry: recipientCountry.toUpperCase(),
    isActive: true,
    effectiveDate: { $lte: now },
  }).sort({ effectiveDate: -1 });

  return rate?.creditsRequired ?? 1;
}

export async function estimateCampaignCredits(
  organizationId: string,
  recipientCount: number,
  messageCategory: MessageCategory = "marketing",
  recipientCountry = "IN"
) {
  const [wallet, creditsPerRecipient] = await Promise.all([
    ensureCreditWallet(organizationId),
    getCreditRate(messageCategory, recipientCountry),
  ]);
  const estimatedTotalCredits = Math.max(0, recipientCount) * creditsPerRecipient;
  const availableBalance = wallet.availableBalance;
  const remainingBalanceAfter = Math.max(0, availableBalance - estimatedTotalCredits);
  const shortfallCredits = Math.max(0, estimatedTotalCredits - availableBalance);

  return {
    recipientCount,
    messageCategory,
    creditsPerRecipient,
    estimatedTotalCredits,
    availableBalance,
    remainingBalanceAfter,
    shortfallCredits,
    canLaunch: shortfallCredits === 0,
  };
}

export async function allocateCredits(
  organizationId: string,
  amount: number,
  type: Extract<CreditTxType, "PACKAGE_ALLOCATION" | "TOPUP_PURCHASE" | "PROMOTIONAL_ALLOCATION" | "SUBSCRIPTION_RESET">,
  idempotencyKey: string,
  meta?: { subscriptionId?: string; reference?: string; actorUserId?: string }
) {
  if (amount <= 0) return ensureCreditWallet(organizationId, meta?.subscriptionId);

  const existingTx = await CreditTransaction.findOne({ organizationId, idempotencyKey });
  if (existingTx) {
    return ensureCreditWallet(organizationId, meta?.subscriptionId);
  }

  const wallet = await ensureCreditWallet(organizationId, meta?.subscriptionId);
  const bucketField =
    type === "TOPUP_PURCHASE"
      ? "purchasedCredits"
      : type === "PROMOTIONAL_ALLOCATION"
        ? "promotionalCredits"
        : "includedCredits";

  const updated = await CreditWallet.findOneAndUpdate(
    { _id: wallet._id, organizationId },
    {
      $inc: {
        [bucketField]: amount,
        availableBalance: amount,
      },
      ...(meta?.subscriptionId ? { $set: { subscriptionId: meta.subscriptionId } } : {}),
    },
    { new: true }
  );

  try {
    await CreditTransaction.create({
      walletId: wallet._id,
      organizationId,
      subscriptionId: meta?.subscriptionId,
      type,
      creditQuantity: amount,
      previousBalance: updated!.availableBalance - amount,
      updatedBalance: updated!.availableBalance,
      reference: meta?.reference,
      idempotencyKey,
      actorUserId: meta?.actorUserId,
    });
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
  }

  return updated!;
}

/** Atomically reserves credits for a campaign; prevents negative balance under concurrency. */
export async function reserveCredits(
  organizationId: string,
  campaignId: string,
  amount: number,
  idempotencyKey: string
) {
  const existingTx = await CreditTransaction.findOne({ organizationId, idempotencyKey });
  if (existingTx) {
    return CreditReservation.findOne({ campaignId });
  }

  const wallet = await ensureCreditWallet(organizationId);
  if (amount <= 0) {
    return CreditReservation.findOneAndUpdate(
      { campaignId },
      { $setOnInsert: { organizationId, walletId: wallet._id, campaignId, reservedCredits: 0, status: "active" } },
      { upsert: true, new: true }
    );
  }

  const updatedWallet = await CreditWallet.findOneAndUpdate(
    { _id: wallet._id, organizationId, availableBalance: { $gte: amount } },
    { $inc: { availableBalance: -amount, reservedCredits: amount } },
    { new: true }
  );

  if (!updatedWallet) {
    throw Errors.forbidden("INSUFFICIENT_CREDITS: Not enough WhatsApp credits to launch this campaign.");
  }

  const reservation = await CreditReservation.findOneAndUpdate(
    { organizationId, campaignId },
    {
      $setOnInsert: { organizationId, walletId: wallet._id, campaignId, status: "active" },
      $inc: { reservedCredits: amount },
    },
    { upsert: true, new: true }
  );

  await CreditTransaction.create({
    walletId: wallet._id,
    organizationId,
    campaignId,
    type: "MESSAGE_RESERVATION",
    creditQuantity: -amount,
    previousBalance: updatedWallet.availableBalance + amount,
    updatedBalance: updatedWallet.availableBalance,
    idempotencyKey,
  });

  return reservation;
}

/** Idempotently converts 1 message's reserved credit into consumed credit. */
export async function consumeReservedCredit(
  organizationId: string,
  campaignId: string,
  messageId: string,
  credits: number,
  idempotencyKey: string
) {
  if (credits <= 0) return;
  const existingTx = await CreditTransaction.findOne({ organizationId, idempotencyKey });
  if (existingTx) return;

  const wallet = await ensureCreditWallet(organizationId);
  const updatedWallet = await CreditWallet.findOneAndUpdate(
    { _id: wallet._id, organizationId, reservedCredits: { $gte: credits } },
    { $inc: { reservedCredits: -credits, consumedCredits: credits } },
    { new: true }
  );
  if (!updatedWallet) return;

  await CreditReservation.updateOne(
    { organizationId, campaignId },
    { $inc: { consumedCredits: credits } }
  );

  try {
    await CreditTransaction.create({
      walletId: wallet._id,
      organizationId,
      campaignId,
      messageId,
      type: "MESSAGE_CONSUMPTION",
      creditQuantity: -credits,
      previousBalance: updatedWallet.availableBalance,
      updatedBalance: updatedWallet.availableBalance,
      idempotencyKey,
    });
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
  }
}

/** Releases any remaining reserved credits back to availableBalance. */
export async function releaseUnusedReservation(
  organizationId: string,
  campaignId: string,
  idempotencyKey: string
) {
  const existingTx = await CreditTransaction.findOne({ organizationId, idempotencyKey });
  if (existingTx) return;

  const reservation = await CreditReservation.findOne({ organizationId, campaignId, status: "active" });
  if (!reservation) return;

  const unconsumed = Math.max(0, reservation.reservedCredits - reservation.consumedCredits - reservation.releasedCredits);
  if (unconsumed <= 0) {
    reservation.status = "settled";
    await reservation.save();
    return;
  }

  const updatedWallet = await CreditWallet.findOneAndUpdate(
    { _id: reservation.walletId, organizationId, reservedCredits: { $gte: unconsumed } },
    { $inc: { reservedCredits: -unconsumed, availableBalance: unconsumed } },
    { new: true }
  );
  if (!updatedWallet) return;

  reservation.releasedCredits += unconsumed;
  reservation.status = "released";
  await reservation.save();

  await CreditTransaction.create({
    walletId: reservation.walletId,
    organizationId,
    campaignId,
    type: "RESERVATION_RELEASE",
    creditQuantity: unconsumed,
    previousBalance: updatedWallet.availableBalance - unconsumed,
    updatedBalance: updatedWallet.availableBalance,
    idempotencyKey,
  });
}

export async function adjustWalletCredits(
  walletId: string,
  delta: number,
  reason: string,
  actorUserId: string,
  idempotencyKey: string
) {
  if (!reason.trim()) throw Errors.validation("Adjustment reason is required");
  const existing = await CreditTransaction.findOne({ idempotencyKey }).setOptions(CROSS_TENANT);
  if (existing) return CreditWallet.findById(walletId).setOptions(CROSS_TENANT);

  const filter: Record<string, unknown> = { _id: walletId };
  if (delta < 0) filter.availableBalance = { $gte: Math.abs(delta) };

  const updated = await CreditWallet.findOneAndUpdate(
    filter,
    {
      $inc: {
        availableBalance: delta,
        ...(delta > 0 ? { promotionalCredits: delta } : {}),
      },
    },
    { new: true, ...CROSS_TENANT }
  );
  if (!updated) throw Errors.validation("Wallet not found or insufficient balance for negative adjustment");

  await CreditTransaction.create({
    walletId: updated._id,
    organizationId: updated.organizationId,
    type: "ADMIN_ADJUSTMENT",
    creditQuantity: delta,
    previousBalance: updated.availableBalance - delta,
    updatedBalance: updated.availableBalance,
    reason,
    actorUserId,
    idempotencyKey,
  });

  return updated;
}

export async function listWalletTransactions(organizationId: string, limit = 50) {
  const txs = await CreditTransaction.find({ organizationId }).sort({ createdAt: -1 }).limit(limit);
  return txs.map((t) => t.toJSON());
}

export async function listCreditRates() {
  const rates = await MessageCreditRate.find().sort({ messageCategory: 1, effectiveDate: -1 });
  return rates.map((r) => r.toJSON());
}

export async function upsertCreditRate(input: {
  messageCategory: MessageCategory;
  recipientCountry?: string;
  providerCostPaise: number;
  creditsRequired: number;
  effectiveDate: Date;
  rateVersion: string;
  provider?: string;
  isActive?: boolean;
}) {
  const rate = await MessageCreditRate.create({
    ...input,
    recipientCountry: (input.recipientCountry ?? "IN").toUpperCase(),
  });
  return rate.toJSON();
}
