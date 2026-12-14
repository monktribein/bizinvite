import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

export const ORDER_STATUSES = [
  "DRAFT",
  "PENDING_PAYMENT",
  "PAYMENT_PROCESSING",
  "PAID",
  "PAYMENT_FAILED",
  "CANCELLED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = [
  "razorpay_online",
  "upi",
  "bank_transfer",
  "offline_manual",
  "complimentary",
  "free_activation",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    orderType: {
      type: String,
      enum: ["package_purchase", "addon_purchase", "credit_topup", "upgrade", "renewal"],
      required: true,
    },
    status: { type: String, enum: ORDER_STATUSES, default: "PENDING_PAYMENT" },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    taxPaise: { type: Number, default: 0, min: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "INR" },
    couponCode: { type: String, uppercase: true, trim: true },
    referralCode: { type: String, uppercase: true, trim: true },
    termsAcceptedAt: { type: Date },
    packageId: { type: Schema.Types.ObjectId, ref: "Package" },
    packageVersionId: { type: Schema.Types.ObjectId, ref: "PackageVersion" },
    addOnId: { type: Schema.Types.ObjectId, ref: "AddOn" },
    quantity: { type: Number, default: 1, min: 1 },
    idempotencyKey: { type: String, unique: true, sparse: true },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...baseSchemaOptions(), collection: "orders" }
);
orderSchema.index({ organizationId: 1, createdAt: -1 });
orderSchema.plugin(tenantGuardPlugin);
export type OrderDoc = HydratedDocument<InferSchemaType<typeof orderSchema>>;
export const Order = model("Order", orderSchema);

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    providerOrderId: { type: String, trim: true },
    providerPaymentId: { type: String, trim: true, unique: true, sparse: true },
    amountPaise: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["pending", "paid", "failed", "refunded"], default: "pending" },
    verifiedAt: { type: Date },
    verifiedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  { ...baseSchemaOptions(), collection: "payments" }
);
paymentSchema.index({ organizationId: 1, orderId: 1 });
paymentSchema.plugin(tenantGuardPlugin);
export type PaymentDoc = HydratedDocument<InferSchemaType<typeof paymentSchema>>;
export const Payment = model("Payment", paymentSchema);

const refundSchema = new Schema(
  {
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ["pending", "processed", "rejected"], default: "processed" },
    processedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...baseSchemaOptions(), collection: "refunds" }
);
refundSchema.plugin(tenantGuardPlugin);
export const Refund = model("Refund", refundSchema);

const addOnSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    addOnType: {
      type: String,
      enum: ["guest_contacts", "whatsapp_credits", "wedding_function", "organizer_login", "validity_days"],
      required: true,
    },
    quantityGranted: { type: Number, required: true, min: 1 },
    pricePaise: { type: Number, required: true, min: 0 },
    gstPercent: { type: Number, default: 18, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { ...baseSchemaOptions(), collection: "addOns" }
);
export const AddOn = model("AddOn", addOnSchema);

const addOnPurchaseSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, unique: true },
    addOnId: { type: Schema.Types.ObjectId, ref: "AddOn", required: true },
    addOnCode: { type: String, required: true },
    quantityGranted: { type: Number, required: true },
    appliedAt: { type: Date, default: Date.now },
  },
  { ...baseSchemaOptions(), collection: "addOnPurchases" }
);
addOnPurchaseSchema.plugin(tenantGuardPlugin);
export const AddOnPurchase = model("AddOnPurchase", addOnPurchaseSchema);
