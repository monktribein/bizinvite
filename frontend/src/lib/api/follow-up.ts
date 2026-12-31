import { apiClient } from "./client";

export interface FollowUpSettings {
  enabled: boolean;
  templateId: string | null;
  problem: string | null;
  /** Asks for people and functions again when a guest stops answering. */
  detailsTemplateId: string | null;
  detailsProblem: string | null;
  /** Asks for accommodation / transportation again, with a form button. */
  stayTemplateId: string | null;
  stayProblem: string | null;
  waitingGuests: number;
  schedule: Array<{ functionName: string; startTime: string; reminders: Array<{ daysBefore: number; at: string }>; callAt: string }>;
}

export type FollowUpInput = { enabled?: boolean; templateId?: string | null; detailsTemplateId?: string | null; stayTemplateId?: string | null };

export type StayChoice = "accommodation" | "transport" | "both" | "none";

export interface RsvpCall {
  id: string;
  guestId: string;
  guestName: string;
  mobile: string;
  functionName: string;
  functionAt: string;
  status: "pending" | "done" | "replied";
  rsvpStatus: string;
  maxPeople: number;
  functions: Array<{ id: string; name: string }>;
  outcome?: CallOutcome["outcome"];
  callCount: number;
  lastCalledAt?: string;
  calledBy?: string;
  notes?: string;
}

export interface CallOutcome {
  outcome: "attending" | "declined" | "maybe" | "no_answer";
  count?: number;
  sessionIds?: string[];
  stay?: StayChoice;
  notes?: string;
}

/** Automatic RSVP reminders, and the guests to call the day before. */
export const followUpApi = {
  settings: async (eventId: string) => (await apiClient.get<FollowUpSettings>("/api/v1/rsvps/follow-up", { eventId })).data,
  update: async (eventId: string, input: FollowUpInput) =>
    (await apiClient.patch<FollowUpSettings>(`/api/v1/rsvps/follow-up/${eventId}`, input)).data,
  calls: async (eventId: string) => (await apiClient.get<RsvpCall[]>("/api/v1/rsvps/calls", { eventId })).data,
  saveOutcome: async (callId: string, input: CallOutcome) => (await apiClient.post<RsvpCall>(`/api/v1/rsvps/calls/${callId}/outcome`, input)).data,
};
