export type EventStatus = "draft" | "upcoming" | "active" | "completed" | "cancelled";

export interface Venue {
  name: string;
  address: string;
  city: string;
  googleMapsUrl?: string;
  gateNotes?: string;
}

export interface HostInfo {
  name: string;
  relationship: string;
  phone?: string;
}

export interface ContactPerson {
  name: string;
  role: string;
  phone: string;
}

export interface EventFAQ {
  question: string;
  answer: string;
}

export interface EventSession {
  id: string;
  eventId: string;
  name: string; // e.g. "Mehendi", "Sangeet", "Wedding", "Reception"
  description?: string;
  startTime: string;
  endTime: string;
  venueName?: string;
  venueAddress?: string;
  googleMapsUrl?: string;
  status?: "scheduled" | "cancelled" | "completed";
  dressCode?: string;
  capacity?: number;
  /** The host uploaded artwork for this function's invitation card. */
  hasCustomCard?: boolean;
  cardMediaId?: string;
  /** Video used for this function when invitations go out as one video per function. */
  videoMediaId?: string;
}

export interface EventCheckInConfig {
  allowMultipleEntries: boolean;
  requirePassVerification: boolean;
  requireConfirmedRsvpForEntry?: boolean;
  passValidFromHoursBefore?: number;
  passValidUntilHoursAfter?: number;
  activeGates: string[];
  manualApprovalEnabled?: boolean;
  manualApprovalPartyThreshold?: number;
}

export type EventCategory =
  | "wedding"
  | "corporate"
  | "conference"
  | "social"
  | "birthday"
  | "anniversary"
  | "engagement"
  | "exhibition"
  | "cultural"
  | "concert"
  | "sports"
  | "launch"
  | "workshop"
  | "reunion"
  | "charity"
  | "babyshower"
  | "housewarming"
  | "other"
  | (string & {});

export interface Event {
  id: string;
  organizationId: string;
  name: string;
  category: EventCategory;
  status: EventStatus;
  description?: string;
  startDate: string;
  endDate: string;
  rsvpDeadline: string;
  venue: Venue;
  hosts: HostInfo[];
  contactPersons: ContactPerson[];
  languages: string[];
  dressCode?: string;
  accommodationInfo?: string;
  transportInfo?: string;
  faqs?: EventFAQ[];
  sessions: EventSession[];
  checkInConfig: EventCheckInConfig;
  /** WhatsApp template used by "Send pass" / "Send all passes". */
  communication?: { passTemplateId?: string | null; driverTemplateId?: string | null; roomTemplateId?: string | null };
  totalGuestsCount: number;
  confirmedGuestsCount: number;
  createdAt: string;
  updatedAt: string;
}
