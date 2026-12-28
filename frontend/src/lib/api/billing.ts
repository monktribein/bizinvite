import { apiClient } from "./client";
import type {
  AdminPackage,
  CategoryStatus,
  FeatureDevStatus,
  FeatureMasterItem,
  PackageCategory,
  PublicPackage,
} from "@/types/billing";

export const billingPackageApi = {
  // Public
  listPublicCategories: () => apiClient.get<PackageCategory[]>("/api/v1/public/packages/categories"),
  listPublicPackages: (category?: string) =>
    apiClient.get<PublicPackage[]>(`/api/v1/public/packages${category ? `?category=${encodeURIComponent(category)}` : ""}`),
  getPublicPackage: (id: string) =>
    apiClient.get<PublicPackage>(`/api/v1/public/packages/${encodeURIComponent(id)}`),
  sendSignupOtp: (mobile: string) =>
    apiClient.post<{ expiresIn: number; resendIn: number; devCode?: string }>("/api/v1/public/signup/send-otp", { mobile }),
  publicSignup: (payload: {
    mobile: string;
    otp: string;
    organizationName: string;
    ownerName: string;
    email: string;
    password: string;
    planId?: string;
    packageId?: string;
  }) => apiClient.post<{ user: unknown; organization: unknown; accessToken?: string }>("/api/v1/public/signup", payload),

  // Customer Entitlements
  getEntitlements: (eventId?: string) =>
    apiClient.get<{
      status: string;
      isActive: boolean;
      planName?: string;
      packageCode?: string;
      versionLabel?: string;
      maxGuests: number | null;
      maxEvents: number | null;
      maxFunctions: number | null;
      maxOrganizerLogins: number | null;
      enabledFeatureKeys: string[];
      metrics: {
        guestContactsConsumed: number;
        invitedFamilies: number;
        totalInvitedIndividuals: number;
        confirmedIndividuals: number;
        actualAttendees: number;
      };
    }>(`/api/v1/billing/entitlements${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`),

  // Wallet & Credit Estimation
  getWallet: () =>
    apiClient.get<{
      id: string;
      includedCredits: number;
      purchasedCredits: number;
      promotionalCredits: number;
      reservedCredits: number;
      consumedCredits: number;
      availableBalance: number;
    }>("/api/v1/billing/wallet"),
  getWalletTransactions: () =>
    apiClient.get<
      Array<{
        id: string;
        type: string;
        creditQuantity: number;
        previousBalance: number;
        updatedBalance: number;
        reference?: string;
        reason?: string;
        createdAt: string;
      }>
    >("/api/v1/billing/wallet/transactions"),
  estimateCampaignCredits: (payload: {
    recipientCount: number;
    messageCategory?: "marketing" | "utility" | "authentication" | "other";
  }) =>
    apiClient.post<{
      recipientCount: number;
      creditsPerRecipient: number;
      estimatedTotalCredits: number;
      availableBalance: number;
      remainingBalanceAfter: number;
      shortfallCredits: number;
      canLaunch: boolean;
    }>("/api/v1/billing/campaigns/estimate", payload),

  // Orders & Add-ons
  listAddOns: () =>
    apiClient.get<
      Array<{ id: string; code: string; name: string; addOnType: string; quantityGranted: number; pricePaise: number }>
    >("/api/v1/billing/add-ons"),
  listOrders: () =>
    apiClient.get<
      Array<{
        id: string;
        orderNumber: string;
        orderType: string;
        status: string;
        subtotalPaise?: number;
        gstPaise?: number;
        discountPaise?: number;
        totalPaise: number;
        createdAt: string;
      }>
    >("/api/v1/billing/orders"),
  createOrder: (payload: { packageId?: string; addOnId?: string; quantity?: number; termsAccepted: boolean }) =>
    apiClient.post<{
      id: string;
      orderNumber: string;
      subtotalPaise: number;
      gstPaise: number;
      totalPaise: number;
      status: string;
    }>("/api/v1/billing/orders", payload),
  createRazorpayOrderForOrder: (orderId: string) =>
    apiClient.post<{
      orderId: string;
      amount: number;
      currency: string;
      keyId: string;
      localOrderId: string;
      orderNumber: string;
    }>("/api/v1/billing/razorpay/order", { orderId }),
  verifyRazorpayOrderPayment: (payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    localOrderId: string;
  }) => apiClient.post("/api/v1/billing/razorpay/verify", payload),
  completeTestOrderPayment: (orderId: string) =>
    apiClient.post(`/api/v1/billing/orders/${encodeURIComponent(orderId)}/complete-test-payment`, {}),
  completeTestPlanActivation: () =>
    apiClient.post("/api/v1/billing/subscription/complete-test-activation", {}),

  // Super Admin
  listAdminCategories: () => apiClient.get<PackageCategory[]>("/api/v1/billing/admin/categories"),
  updateCategoryStatus: (code: string, status: CategoryStatus) =>
    apiClient.patch<PackageCategory>(`/api/v1/billing/admin/categories/${encodeURIComponent(code)}`, { status }),
  listAdminPackages: () => apiClient.get<AdminPackage[]>("/api/v1/billing/admin/packages"),
  createAdminPackage: (payload: {
    categoryCode: string;
    code: string;
    name: string;
    shortDescription?: string;
    publicVisibility?: boolean;
    recommended?: boolean;
    standardPricePaise: number;
    sellingPricePaise: number;
    billingType: "free" | "one_time" | "monthly" | "annual";
    validityValue: number;
    limits: {
      maxEvents: number;
      maxFunctions: number;
      maxGuestContacts: number;
      includedWhatsAppCredits: number;
      maxOrganizerLogins: number;
    };
  }) => apiClient.post("/api/v1/billing/admin/packages", payload),
  updateAdminPackage: (id: string, payload: Partial<AdminPackage>) =>
    apiClient.patch(`/api/v1/billing/admin/packages/${id}`, payload),
  createVersion: (packageId: string, payload: { sellingPricePaise: number; standardPricePaise: number }) =>
    apiClient.post(`/api/v1/billing/admin/packages/${packageId}/versions`, payload),
  publishVersion: (versionId: string) =>
    apiClient.post(`/api/v1/billing/admin/package-versions/${versionId}/publish`, {}),
  listFeatureMaster: () => apiClient.get<FeatureMasterItem[]>("/api/v1/billing/admin/features"),
  updateFeatureStatus: (key: string, developmentStatus: FeatureDevStatus) =>
    apiClient.patch<FeatureMasterItem>(`/api/v1/billing/admin/features/${encodeURIComponent(key)}`, { developmentStatus }),
};
