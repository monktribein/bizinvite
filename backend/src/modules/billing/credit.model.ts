import { HydratedDocument, InferSchemaType, model, Schema } from "mongoose";
import { baseSchemaOptions, tenantGuardPlugin } from "../../common/utils/model";

export const CREDIT_TX_TYPES = [
  "PACKAGE_ALLOCATION",
  "SUBSCRIPTION_RESET",
  "TOPUP_PURCHASE",
  "PROMOTIONAL_ALLOCATION",
  "MESSAGE_RESERVATION",
  "MESSAGE_CONSUMPTION",
  "RESERVATION_RELEASE",
  "CREDIT_REVERSAL",
  "CREDIT_EXPIRY",
  "ADMIN_ADJUSTMENT",
] as const;
export type CreditTxType = (typeof CREDIT_TX_TYPES)[number];

export const MESSAGE_CATEGORIES = ["marketing", "utility", "authentication", "other"] as const;
export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];

const creditWalletSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, unique: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription" },
    includedCredits: { type: Number, default: 0, min: 0 },
    purchasedCredits: { type: Number, default: 0, min: 0 },
    promotionalCredits: { type: Number, default: 0, min: 0 },
    reservedCredits: { type: Number, default: 0, min: 0 },
    consumedCredits: { type: Number, default: 0, min: 0 },
    reversedCredits: { type: Number, default: 0, min: 0 },
    expiredCredits: { type: Number, default: 0, min: 0 },
    availableBalance: { type: Number, default: 0, min: 0 },
  },
  { ...baseSchemaOptions(), collection: "creditWallets" }
);
creditWalletSchema.plugin(tenantGuardPlugin);
export type CreditWalletDoc = HydratedDocument<InferSchemaType<typeof creditWalletSchema>>;
export const CreditWallet = model("CreditWallet", creditWalletSchema);

const creditTransactionSchema = new Schema(
  {
    walletId: { type: Schema.Types.ObjectId, ref: "CreditWallet", required: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription" },
    eventId: { type: Schema.Types.ObjectId, ref: "Event" },
    campaignId: { type: Schema.Types.ObjectId, ref: "Campaign" },
    messageId: { type: Schema.Types.ObjectId, ref: "Message" },
    type: { type: String, enum: CREDIT_TX_TYPES, required: true },
    creditQuantity: { type: Number, required: true },
    previousBalance: { type: Number, required: true, min: 0 },
    updatedBalance: { type: Number, required: true, min: 0 },
    reference: { type: String, trim: true, maxlength: 200 },
    reason: { type: String, trim: true, maxlength: 500 },
    idempotencyKey: { type: String, required: true, unique: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...baseSchemaOptions(), collection: "creditTransactions" }
);
creditTransactionSchema.index({ organizationId: 1, createdAt: -1 });
creditTransactionSchema.index({ walletId: 1, createdAt: -1 });
creditTransactionSchema.plugin(tenantGuardPlugin);
export type CreditTransactionDoc = HydratedDocument<InferSchemaType<typeof creditTransactionSchema>>;
export const CreditTransaction = model("CreditTransaction", creditTransactionSchema);

const creditReservationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    walletId: { type: Schema.Types.ObjectId, ref: "CreditWallet", required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: "Campaign", required: true, unique: true },
    reservedCredits: { type: Number, required: true, min: 0 },
    consumedCredits: { type: Number, default: 0, min: 0 },
    releasedCredits: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ["active", "settled", "released"], default: "active" },
  },
  { ...baseSchemaOptions(), collection: "creditReservations" }
);
creditReservationSchema.plugin(tenantGuardPlugin);
export type CreditReservationDoc = HydratedDocument<InferSchemaType<typeof creditReservationSchema>>;
export const CreditReservation = model("CreditReservation", creditReservationSchema);

const messageCreditRateSchema = new Schema(
  {
    messageCategory: { type: String, enum: MESSAGE_CATEGORIES, required: true },
    recipientCountry: { type: String, default: "IN", uppercase: true, trim: true, maxlength: 8 },
    providerCostPaise: { type: Number, required: true, min: 0 },
    creditsRequired: { type: Number, required: true, min: 0 },
    effectiveDate: { type: Date, required: true },
    rateVersion: { type: String, required: true, trim: true, maxlength: 32 },
    provider: { type: String, default: "meta_cloud", trim: true, maxlength: 40 },
    isActive: { type: Boolean, default: true },
  },
  { ...baseSchemaOptions(), collection: "messageCreditRates" }
);
messageCreditRateSchema.index({ messageCategory: 1, recipientCountry: 1, isActive: 1, effectiveDate: -1 });
export type MessageCreditRateDoc = HydratedDocument<InferSchemaType<typeof messageCreditRateSchema>>;
export const MessageCreditRate = model("MessageCreditRate", messageCreditRateSchema);
