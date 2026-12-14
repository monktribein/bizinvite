import { Errors } from "../../common/errors/app-error";
import { CROSS_TENANT, isDuplicateKeyError } from "../../common/utils/model";
import { allocateCredits } from "./credit.service";
import { createEntitlementSnapshot } from "./entitlements.service";
import { Invoice, Subscription } from "./model";
import { AddOn, AddOnPurchase, Order, Payment, PaymentMethod, Refund } from "./order.model";
import { Package, PackageVersion, SubscriptionEntitlementSnapshot } from "./package.model";

const ADDONS_SEED = [
  { code: "ADD-01", name: "Additional 100 guest contacts", addOnType: "guest_contacts", quantityGranted: 100, pricePaise: 14900 },
  { code: "ADD-02", name: "Additional 100 WhatsApp credits", addOnType: "whatsapp_credits", quantityGranted: 100, pricePaise: 14900 },
  { code: "ADD-03", name: "Additional 500 WhatsApp credits", addOnType: "whatsapp_credits", quantityGranted: 500, pricePaise: 69900 },
  { code: "ADD-04", name: "Additional 1,000 WhatsApp credits", addOnType: "whatsapp_credits", quantityGranted: 1000, pricePaise: 129900 },
  { code: "ADD-05", name: "Additional wedding function", addOnType: "wedding_function", quantityGranted: 1, pricePaise: 9900 },
  { code: "ADD-06", name: "Additional organizer login", addOnType: "organizer_login", quantityGranted: 1, pricePaise: 19900 },
  { code: "ADD-07", name: "Additional 30 days validity", addOnType: "validity_days", quantityGranted: 30, pricePaise: 29900 },
] as const;

let addOnsSeeded = false;
export async function ensureAddOnsSeeded() {
  if (addOnsSeeded) return;
  for (const item of ADDONS_SEED) {
    await AddOn.updateOne({ code: item.code }, { $setOnInsert: item }, { upsert: true });
  }
  addOnsSeeded = true;
}

export async function listAddOns() {
  await ensureAddOnsSeeded();
  const items = await AddOn.find({ isActive: true }).sort({ code: 1 });
  return items.map((a) => a.toJSON());
}

function calcGstPaise(subtotalPaise: number, gstPercent: number): number {
  return Math.round((subtotalPaise * gstPercent) / 100);
}

export async function createPackageOrder(
  organizationId: string,
  userId: string,
  input: { packageId: string; termsAccepted: boolean; idempotencyKey?: string; couponCode?: string }
) {
  if (!input.termsAccepted) throw Errors.validation("You must accept package terms and conditions.");

  const pkg = await Package.findOne({ _id: input.packageId, status: "active", publicVisibility: true });
  if (!pkg || !pkg.currentPublishedVersionId) {
    throw Errors.forbidden("Selected package is not available for purchase.");
  }

  const ver = await PackageVersion.findOne({ _id: pkg.currentPublishedVersionId, status: "published" });
  if (!ver) throw Errors.notFound("PackageVersion");

  if (input.idempotencyKey) {
    const existing = await Order.findOne({ organizationId, idempotencyKey: input.idempotencyKey });
    if (existing) return existing.toJSON();
  }

  const subtotalPaise = ver.sellingPricePaise;
  const taxPaise = calcGstPaise(subtotalPaise, ver.gstPercent ?? 18);
  const totalPaise = subtotalPaise + taxPaise;

  const order = await Order.create({
    orderNumber: `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    organizationId,
    orderType: "package_purchase",
    status: totalPaise === 0 ? "PAID" : "PENDING_PAYMENT",
    subtotalPaise,
    discountPaise: 0,
    taxPaise,
    totalPaise,
    currency: ver.currency,
    couponCode: input.couponCode,
    termsAcceptedAt: new Date(),
    packageId: pkg._id,
    packageVersionId: ver._id,
    idempotencyKey: input.idempotencyKey,
    createdByUserId: userId,
  });

  if (totalPaise === 0) {
    await fulfillPaidOrder(organizationId, order.id as string, {
      method: "free_activation",
      amountPaise: 0,
      verifiedByUserId: userId,
    });
  }

  return order.toJSON();
}

export async function createAddOnOrder(
  organizationId: string,
  userId: string,
  input: { addOnId: string; quantity?: number; termsAccepted: boolean; idempotencyKey?: string }
) {
  if (!input.termsAccepted) throw Errors.validation("You must accept terms and conditions.");
  await ensureAddOnsSeeded();

  const addOn = await AddOn.findOne({ _id: input.addOnId, isActive: true });
  if (!addOn) throw Errors.notFound("AddOn");

  const qty = Math.max(1, input.quantity ?? 1);
  const subtotalPaise = addOn.pricePaise * qty;
  const taxPaise = calcGstPaise(subtotalPaise, addOn.gstPercent ?? 18);
  const totalPaise = subtotalPaise + taxPaise;

  const order = await Order.create({
    orderNumber: `ADD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    organizationId,
    orderType: addOn.addOnType === "whatsapp_credits" ? "credit_topup" : "addon_purchase",
    status: "PENDING_PAYMENT",
    subtotalPaise,
    taxPaise,
    totalPaise,
    currency: "INR",
    termsAcceptedAt: new Date(),
    addOnId: addOn._id,
    quantity: qty,
    idempotencyKey: input.idempotencyKey,
    createdByUserId: userId,
  });

  return order.toJSON();
}

/** Idempotently marks an order PAID and provisions package entitlements, credits, or add-ons. */
export async function fulfillPaidOrder(
  organizationId: string,
  orderId: string,
  paymentInfo: {
    method: PaymentMethod;
    providerOrderId?: string;
    providerPaymentId?: string;
    amountPaise: number;
    verifiedByUserId?: string;
    notes?: string;
  }
) {
  const order = await Order.findOne({ _id: orderId, organizationId });
  if (!order) throw Errors.notFound("Order");

  // Idempotent guard: if already fulfilled with an invoice/payment, return cleanly
  const existingPaid = await Payment.findOne({ organizationId, orderId: order._id, status: "paid" });
  if (existingPaid && order.status === "PAID") {
    return { order: order.toJSON(), payment: existingPaid.toJSON(), alreadyFulfilled: true };
  }

  order.status = "PAID";
  await order.save();

  const payment = await Payment.create({
    orderId: order._id,
    organizationId,
    method: paymentInfo.method,
    providerOrderId: paymentInfo.providerOrderId,
    providerPaymentId: paymentInfo.providerPaymentId,
    amountPaise: paymentInfo.amountPaise,
    status: "paid",
    verifiedAt: new Date(),
    verifiedByUserId: paymentInfo.verifiedByUserId,
    notes: paymentInfo.notes,
  });

  const now = new Date();
  if (order.orderType === "package_purchase" && order.packageVersionId) {
    const ver = await PackageVersion.findById(order.packageVersionId);
    if (ver) {
      const days =
        ver.validityUnit === "years"
          ? ver.validityValue * 365
          : ver.validityUnit === "months"
            ? ver.validityValue * 30
            : ver.validityValue;
      const periodEnd = new Date(now.getTime() + days * 86400000);

      const sub = await Subscription.findOneAndUpdate(
        { organizationId },
        {
          $set: {
            planId: order.packageId,
            status: "active",
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
          $setOnInsert: { organizationId, plan: "starter" },
        },
        { upsert: true, new: true }
      );

      await createEntitlementSnapshot(organizationId, sub.id as string, ver.id as string, {
        purchasePricePaise: order.subtotalPaise,
        discountPaise: order.discountPaise,
        taxPaise: order.taxPaise,
      });

      const includedCredits = ver.limits?.includedWhatsAppCredits ?? 0;
      if (includedCredits > 0) {
        await allocateCredits(
          organizationId,
          includedCredits,
          "PACKAGE_ALLOCATION",
          `order_pkg_${order.id}`,
          { subscriptionId: sub.id as string, reference: order.orderNumber }
        );
      }
    }
  } else if ((order.orderType === "addon_purchase" || order.orderType === "credit_topup") && order.addOnId) {
    const addOn = await AddOn.findById(order.addOnId);
    if (addOn) {
      const totalGranted = addOn.quantityGranted * (order.quantity ?? 1);
      try {
        await AddOnPurchase.create({
          organizationId,
          orderId: order._id,
          addOnId: addOn._id,
          addOnCode: addOn.code,
          quantityGranted: totalGranted,
        });
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
      }

      if (addOn.addOnType === "whatsapp_credits") {
        await allocateCredits(organizationId, totalGranted, "TOPUP_PURCHASE", `order_addon_${order.id}`, {
          reference: order.orderNumber,
        });
      } else if (addOn.addOnType === "guest_contacts") {
        await SubscriptionEntitlementSnapshot.updateOne(
          { organizationId },
          { $inc: { "limits.maxGuestContacts": totalGranted } }
        );
      } else if (addOn.addOnType === "wedding_function") {
        await SubscriptionEntitlementSnapshot.updateOne(
          { organizationId },
          { $inc: { "limits.maxFunctions": totalGranted } }
        );
      } else if (addOn.addOnType === "organizer_login") {
        await SubscriptionEntitlementSnapshot.updateOne(
          { organizationId },
          { $inc: { "limits.maxOrganizerLogins": totalGranted } }
        );
      } else if (addOn.addOnType === "validity_days") {
        const sub = await Subscription.findOne({ organizationId });
        if (sub) {
          const base = sub.currentPeriodEnd && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
          sub.currentPeriodEnd = new Date(base.getTime() + totalGranted * 86400000);
          sub.status = "active";
          await sub.save();
        }
      }
    }
  }

  await Invoice.create({
    organizationId,
    number: `INV-${order.orderNumber}`,
    periodStart: now,
    periodEnd: now,
    amountInr: Math.round(order.totalPaise / 100),
    status: "paid",
    issuedAt: now,
  }).catch(() => undefined);

  return { order: order.toJSON(), payment: payment.toJSON(), alreadyFulfilled: false };
}

export async function verifyOfflineOrder(orderId: string, adminUserId: string, notes?: string) {
  const order = await Order.findById(orderId).setOptions(CROSS_TENANT);
  if (!order) throw Errors.notFound("Order");
  return fulfillPaidOrder(String(order.organizationId), order.id as string, {
    method: "offline_manual",
    amountPaise: order.totalPaise,
    verifiedByUserId: adminUserId,
    notes,
  });
}

export async function refundOrder(orderId: string, adminUserId: string, reason: string) {
  const order = await Order.findById(orderId).setOptions(CROSS_TENANT);
  if (!order) throw Errors.notFound("Order");
  const payment = await Payment.findOne({ organizationId: order.organizationId, orderId: order._id, status: "paid" });
  if (!payment) throw Errors.validation("No paid payment found for this order");

  const refund = await Refund.create({
    paymentId: payment._id,
    orderId: order._id,
    organizationId: order.organizationId,
    amountPaise: payment.amountPaise,
    reason,
    processedByUserId: adminUserId,
  });

  payment.status = "refunded";
  await payment.save();
  order.status = "REFUNDED";
  await order.save();

  if (order.orderType === "package_purchase") {
    await Subscription.updateOne({ organizationId: order.organizationId }, { $set: { status: "cancelled" } });
  }

  return refund.toJSON();
}

export async function listOrders(organizationId: string) {
  const orders = await Order.find({ organizationId }).sort({ createdAt: -1 }).limit(50);
  return orders.map((o) => o.toJSON());
}

export async function listAdminOrders() {
  const orders = await Order.find().setOptions(CROSS_TENANT).sort({ createdAt: -1 }).limit(100);
  return orders.map((o) => o.toJSON());
}
