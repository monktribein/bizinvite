import Razorpay from "razorpay";
import { env } from "../../config/env";
import { Errors } from "../../common/errors/app-error";
import { hmacSha256, safeEqual } from "../../common/utils/crypto";
import { Invoice, Plan, Subscription } from "./model";
import { Order } from "./order.model";
import { Package } from "./package.model";
import { fulfillPaidOrder } from "./order.service";
import { grantTestPlanToOrg } from "./reports.service";
import { setOrganizationSubscriptionStatus } from "./service";

function getRazorpayClient() {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw Errors.validation("Razorpay is not configured on the server");
  }
  return new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
}

export async function createRazorpayOrder(organizationId: string, planId: string) {
  const plan = await Plan.findOne({ _id: planId, isActive: true });
  if (!plan) throw Errors.notFound("Plan");

  const amountPaise = Math.round(plan.price * 100);
  if (amountPaise <= 0) {
    throw Errors.validation("Selected plan has zero amount and does not require a Razorpay order");
  }

  const client = getRazorpayClient();
  const order = await client.orders.create({
    amount: amountPaise,
    currency: (plan.currency || "INR").toUpperCase(),
    receipt: `org_${organizationId.slice(-8)}_${Date.now()}`,
    notes: {
      organizationId,
      planId: plan.id as string,
      planName: plan.name,
    },
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: env.RAZORPAY_KEY_ID!,
    plan: {
      id: plan.id as string,
      name: plan.name,
      price: plan.price,
      currency: plan.currency,
    },
  };
}

export async function verifyRazorpayPayment(
  organizationId: string,
  input: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    planId: string;
  }
) {
  if (!env.RAZORPAY_KEY_SECRET) {
    throw Errors.validation("Razorpay is not configured on the server");
  }

  const expectedSignature = hmacSha256(
    env.RAZORPAY_KEY_SECRET,
    `${input.razorpay_order_id}|${input.razorpay_payment_id}`
  );
  if (!safeEqual(input.razorpay_signature, expectedSignature)) {
    throw Errors.unauthorized("Invalid Razorpay payment signature");
  }

  const plan = await Plan.findById(input.planId);
  if (!plan) throw Errors.notFound("Plan");

  const subscription = await setOrganizationSubscriptionStatus(organizationId, "active", plan.id as string);

  const invoice = await Invoice.create({
    organizationId,
    invoiceNumber: `RZP-${Date.now()}`,
    amountInr: plan.price,
    status: "paid",
    issuedAt: new Date(),
    paidAt: new Date(),
    description: `Razorpay payment (${input.razorpay_payment_id}) for ${plan.name}`,
  });

  return {
    verified: true,
    paymentId: input.razorpay_payment_id,
    orderId: input.razorpay_order_id,
    subscription,
    invoiceId: invoice.id as string,
  };
}

export async function createRazorpayOrderForCommercialOrder(organizationId: string, localOrderId: string) {
  const localOrder = await Order.findOne({ _id: localOrderId, organizationId });
  if (!localOrder) throw Errors.notFound("Order");
  if (localOrder.status === "PAID") {
    throw Errors.conflict("Order is already paid");
  }
  if ((localOrder.totalPaise ?? 0) <= 0) {
    throw Errors.validation("Order has zero amount and does not require Razorpay payment");
  }

  const client = getRazorpayClient();
  const rzpOrder = await client.orders.create({
    amount: localOrder.totalPaise,
    currency: (localOrder.currency || "INR").toUpperCase(),
    receipt: localOrder.orderNumber || `ord_${localOrderId.slice(-8)}_${Date.now()}`,
    notes: {
      organizationId,
      localOrderId: localOrder.id as string,
      orderNumber: localOrder.orderNumber,
    },
  });

  return {
    orderId: rzpOrder.id,
    amount: rzpOrder.amount,
    currency: rzpOrder.currency,
    keyId: env.RAZORPAY_KEY_ID!,
    localOrderId: localOrder.id as string,
    orderNumber: localOrder.orderNumber,
  };
}

export async function verifyRazorpayCommercialOrder(
  organizationId: string,
  input: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    localOrderId: string;
  }
) {
  if (!env.RAZORPAY_KEY_SECRET) {
    throw Errors.validation("Razorpay is not configured on the server");
  }

  const expectedSignature = hmacSha256(
    env.RAZORPAY_KEY_SECRET,
    `${input.razorpay_order_id}|${input.razorpay_payment_id}`
  );
  if (!safeEqual(input.razorpay_signature, expectedSignature)) {
    throw Errors.unauthorized("Invalid Razorpay payment signature");
  }

  const localOrder = await Order.findOne({ _id: input.localOrderId, organizationId });
  if (!localOrder) throw Errors.notFound("Order");

  const result = await fulfillPaidOrder(organizationId, localOrder.id as string, {
    method: "razorpay_online",
    providerOrderId: input.razorpay_order_id,
    providerPaymentId: input.razorpay_payment_id,
    amountPaise: localOrder.totalPaise,
  });

  return {
    verified: true,
    ...result,
  };
}

export async function completeTestOrderPayment(organizationId: string, localOrderId: string) {
  if (env.NODE_ENV === "production" || env.ENABLE_TEST_BILLING_BYPASS !== "true") {
    throw Errors.forbidden("Test payment bypass is disabled");
  }
  const localOrder = await Order.findOne({ _id: localOrderId, organizationId });
  if (!localOrder) throw Errors.notFound("Order");

  const result = await fulfillPaidOrder(organizationId, localOrder.id as string, {
    method: "complimentary",
    providerOrderId: `TEST_ORD_${Date.now()}`,
    providerPaymentId: `TEST_PAY_${Date.now()}`,
    amountPaise: localOrder.totalPaise,
    notes: "Non-production test payment bypass",
  });
  return { verified: true, testBypass: true, ...result };
}

export async function completeTestPlanActivation(organizationId: string, userId: string) {
  if (env.NODE_ENV === "production" || env.ENABLE_TEST_BILLING_BYPASS !== "true") {
    throw Errors.forbidden("Test payment bypass is disabled");
  }
  const sub = await Subscription.findOne({ organizationId }).lean();
  let packageCode: string | undefined;
  if (sub?.selectedPackageId) {
    const pkg = await Package.findById(sub.selectedPackageId).lean();
    if (pkg?.code) packageCode = pkg.code;
  }
  return grantTestPlanToOrg(organizationId, userId, { packageCode, testCredits: 100, validityDays: 30 });
}
