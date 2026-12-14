import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

const subscriptionUpgradeSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription", required: true },
    fromPackageId: { type: Schema.Types.ObjectId, ref: "Package", required: true },
    toPackageId: { type: Schema.Types.ObjectId, ref: "Package", required: true },
    fromVersionId: { type: Schema.Types.ObjectId, ref: "PackageVersion", required: true },
    toVersionId: { type: Schema.Types.ObjectId, ref: "PackageVersion", required: true },
    upgradeAmountPaise: { type: Number, required: true, min: 0 },
    creditsDeltaGranted: { type: Number, required: true, min: 0 },
    previousExpiryAt: { type: Date },
    newExpiryAt: { type: Date },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
  },
  { ...baseSchemaOptions(), collection: "subscriptionUpgrades" }
);
subscriptionUpgradeSchema.plugin(tenantGuardPlugin);
export const SubscriptionUpgrade = model("SubscriptionUpgrade", subscriptionUpgradeSchema);

const couponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 32 },
    discountType: { type: String, enum: ["fixed_paise", "percentage"], required: true },
    discountValue: { type: Number, required: true, min: 1 },
    maxDiscountPaise: { type: Number, min: 0 },
    minOrderPaise: { type: Number, default: 0, min: 0 },
    eligibleCategoryCodes: { type: [String], default: [] },
    maxTotalRedemptions: { type: Number, min: 1 },
    redemptionsCount: { type: Number, default: 0, min: 0 },
    startsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    isActive: { type: Boolean, default: true },
  },
  { ...baseSchemaOptions(), collection: "coupons" }
);
export type CouponDoc = HydratedDocument<InferSchemaType<typeof couponSchema>>;
export const Coupon = model("Coupon", couponSchema);

const couponRedemptionSchema = new Schema(
  {
    couponId: { type: Schema.Types.ObjectId, ref: "Coupon", required: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
    discountAppliedPaise: { type: Number, required: true, min: 0 },
  },
  { ...baseSchemaOptions(), collection: "couponRedemptions" }
);
couponRedemptionSchema.plugin(tenantGuardPlugin);
export const CouponRedemption = model("CouponRedemption", couponRedemptionSchema);

const commissionRecordSchema = new Schema(
  {
    partnerCode: { type: String, required: true, uppercase: true, trim: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, unique: true },
    eligibleRevenuePaise: { type: Number, required: true, min: 0 },
    commissionPercent: { type: Number, required: true, min: 0, max: 100 },
    commissionAmountPaise: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["PENDING", "ELIGIBLE", "APPROVED", "PAYABLE", "PAID", "REVERSED"],
      default: "PENDING",
    },
  },
  { ...baseSchemaOptions(), collection: "commissionRecords" }
);
commissionRecordSchema.plugin(tenantGuardPlugin);
export const CommissionRecord = model("CommissionRecord", commissionRecordSchema);

const serviceRequestSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    serviceCode: { type: String, required: true, uppercase: true, trim: true },
    serviceName: { type: String, required: true, trim: true },
    notes: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["pending", "assigned", "in_progress", "completed", "cancelled"],
      default: "pending",
    },
    assignedToUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...baseSchemaOptions(), collection: "serviceRequests" }
);
serviceRequestSchema.plugin(tenantGuardPlugin);
export const ServiceRequest = model("ServiceRequest", serviceRequestSchema);
