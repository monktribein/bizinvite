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
  listPublicCategories: () => apiClient.get<PackageCategory[]>("/public/packages/categories"),
  listPublicPackages: (category?: string) =>
    apiClient.get<PublicPackage[]>(`/public/packages${category ? `?category=${encodeURIComponent(category)}` : ""}`),
  publicSignup: (payload: {
    organizationName: string;
    ownerName: string;
    email: string;
    password: string;
    planId?: string;
  }) => apiClient.post<{ user: unknown; organization: unknown; accessToken?: string }>("/public/signup", payload),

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
    }>(`/billing/entitlements${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`),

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
    }>("/billing/wallet"),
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
    >("/billing/wallet/transactions"),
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
    }>("/billing/campaigns/estimate", payload),

  // Orders & Add-ons
  listAddOns: () =>
    apiClient.get<
      Array<{ id: string; code: string; name: string; addOnType: string; quantityGranted: number; pricePaise: number }>
    >("/billing/add-ons"),
  listOrders: () =>
    apiClient.get<
      Array<{ id: string; orderNumber: string; orderType: string; status: string; totalPaise: number; createdAt: string }>
    >("/billing/orders"),
  createOrder: (payload: { packageId?: string; addOnId?: string; quantity?: number; termsAccepted: boolean }) =>
    apiClient.post("/billing/orders", payload),

  // Super Admin
  listAdminCategories: () => apiClient.get<PackageCategory[]>("/billing/admin/categories"),
  updateCategoryStatus: (code: string, status: CategoryStatus) =>
    apiClient.patch<PackageCategory>(`/billing/admin/categories/${encodeURIComponent(code)}`, { status }),
  listAdminPackages: () => apiClient.get<AdminPackage[]>("/billing/admin/packages"),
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
  }) => apiClient.post("/billing/admin/packages", payload),
  updateAdminPackage: (id: string, payload: Partial<AdminPackage>) =>
    apiClient.patch(`/billing/admin/packages/${id}`, payload),
  createVersion: (packageId: string, payload: { sellingPricePaise: number; standardPricePaise: number }) =>
    apiClient.post(`/billing/admin/packages/${packageId}/versions`, payload),
  publishVersion: (versionId: string) =>
    apiClient.post(`/billing/admin/package-versions/${versionId}/publish`, {}),
  listFeatureMaster: () => apiClient.get<FeatureMasterItem[]>("/billing/admin/features"),
  updateFeatureStatus: (key: string, developmentStatus: FeatureDevStatus) =>
    apiClient.patch<FeatureMasterItem>(`/billing/admin/features/${encodeURIComponent(key)}`, { developmentStatus }),
};
