export type CheckInMethod = "qr" | "otp" | "pass_code" | "manual" | "group";
export type ManualOverrideReason = "qr_missing" | "no_phone_access" | "wrong_number" | "other";

export interface Gate {
  id: string;
  name: string;
  location?: string;
}

export interface ScanRequest {
  qrData: string;
  gateId: string;
  paxCount?: number;
  functionId?: string;
  deviceLabel?: string;
  executiveUserId?: string;
}

export interface SendOtpResponse {
  sent: boolean;
  fallbackToManual: boolean;
  reason?: string;
  message: string;
  otpId?: string;
  expiresAt?: string;
  maskedMobile?: string;
}

export interface ManualCheckInRequest {
  guestId: string;
  gateId: string;
  paxCount: number;
  reason: ManualOverrideReason;
  reasonDetails?: string;
  functionId?: string;
  deviceLabel?: string;
  allowDuplicateOverride?: boolean;
  approverEmail?: string;
  approverPassword?: string;
  executiveUserId?: string;
  notes?: string;
}

export interface CheckInRecord {
  id: string;
  guestId: string;
  guestName: string;
  guestMobile: string;
  isVip: boolean;
  category: string;
  eventId: string;
  gateId: string;
  gateName: string;
  deviceLabel?: string;
  functionId?: string;
  functionName?: string;
  paxAdmitted: number;
  totalAllowedPax: number;
  scannedAt: string;
  executiveUserId?: string;
  executiveName: string;
  status: "admitted" | "duplicate_warning" | "rejected";
  method?: CheckInMethod;
  reason?: string;
  overrideReason?: ManualOverrideReason;
  overrideDetails?: string;
  approverName?: string;
  approverRole?: string;
}

export interface CheckInResponse {
  success: boolean;
  isDuplicate: boolean;
  message: string;
  reason?: string;
  guest?: {
    id: string;
    name: string;
    mobile: string;
    isVip: boolean;
    category: string;
    city?: string;
    allowedPax: number;
    alreadyCheckedInPax: number;
    previousCheckInAt?: string;
    previousGate?: string;
    previousMethod?: string;
    previousFunction?: string;
  };
  record?: CheckInRecord;
}

export interface CheckInLookupGuest {
  id: string;
  name: string;
  mobile: string;
  isVip: boolean;
  category: string;
  city?: string;
  allowedPax: number;
  alreadyCheckedInPax: number;
  previousCheckInAt?: string;
  previousGate?: string;
  rsvpStatus: string;
  checkInStatus: string;
  invitedSessionIds?: string[];
  optedOut?: boolean;
  communicationSuppressed?: boolean;
  mobileValid?: boolean;
}

export interface CheckInLiveSummary {
  totalExpectedPax: number;
  checkedInPax: number;
  pendingPax: number;
  recentScans: CheckInRecord[];
  gateBreakdown: Array<{
    gateId: string;
    gateName: string;
    count: number;
  }>;
  methodBreakdown?: Array<{ method: string; pax: number; count: number }>;
  functionBreakdown?: Array<{ functionId: string; functionName: string; pax: number; count: number }>;
  staffBreakdown?: Array<{ staffUserId: string; staffName: string; pax: number; count: number }>;
  manualOverrides?: CheckInRecord[];
}
