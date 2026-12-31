import { RSVPStatus } from "./guest";

export interface GuestRequirement {
  dietaryPreference?: "vegetarian" | "non_vegetarian" | "vegan" | "jain" | "other";
  dietaryNotes?: string;
  needsAccommodation?: boolean;
  accommodationNotes?: string;
  needsTransport?: boolean;
  arrivalDetails?: string;
  specialRequests?: string;
}

export interface FunctionRsvpDto {
  sessionId: string;
  sessionName: string;
  status: "pending" | "attending" | "declined" | "maybe" | "cancelled";
  adultsCount: number;
  childrenCount: number;
  source?: string;
  respondedAt?: string;
  history?: Array<{
    previousStatus: string;
    newStatus: string;
    adultsCount?: number;
    childrenCount?: number;
    changedAt: string;
    source?: string;
    reason?: string;
  }>;
}

export interface FunctionRsvpSummary {
  sessionId: string;
  name: string;
  startTime: string;
  status: string;
  invitedCount: number;
  attendingCount: number;
  declinedCount: number;
  maybeCount: number;
  pendingCount: number;
  adultsCount: number;
  childrenCount: number;
  confirmedTodayCount: number;
}

export interface RSVPRecord {
  id: string;
  guestId: string;
  guestName: string;
  guestMobile: string;
  eventId: string;
  status: RSVPStatus;
  invitationDeliveryStatus?: "responded" | "read" | "delivered" | "sent" | "not_sent";
  attendingCount: number;
  companionsCount: number;
  allowedCompanions?: number;
  attendingSessionIds: string[];
  functionRsvps?: FunctionRsvpDto[];
  requirements: GuestRequirement;
  /** Question the guest is on after saying Yes on WhatsApp. */
  questionStep?: "pax" | "functions" | "stay" | "done";
  followUps?: Array<{ daysBefore: number; functionName: string; sentAt?: string; status: "sent" | "failed"; error?: string }>;
  source?:
    | "whatsapp_flow"
    | "whatsapp_button"
    | "whatsapp_quick_reply"
    | "whatsapp_text"
    | "manual_staff_entry"
    | "phone_call"
    | "guest_portal";
  respondedAt?: string;
  updatedBy?: string;
  history?: Array<{
    previousStatus: RSVPStatus;
    newStatus: RSVPStatus;
    changedAt: string;
    changedBy: string;
    source?: string;
    reason?: string;
  }>;
}

export interface RSVPSummary {
  totalInvited: number;
  attending: number;
  declined: number;
  maybe: number;
  noResponse: number;
  incomplete: number;
  checkedIn: number;
  noShow: number;
  expectedFootfall: number;
  totalCompanions: number;
  dietaryCounts: {
    vegetarian: number;
    non_vegetarian: number;
    jain: number;
    vegan: number;
    other: number;
  };
  accommodationRequestedCount: number;
  transportRequestedCount: number;
  stayCounts?: { accommodationOnly: number; transportOnly: number; both: number; none: number; notAnswered: number };
}
