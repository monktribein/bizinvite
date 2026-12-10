import { randomUUID } from "crypto";

export interface VoiceCallRequest {
  mobile: string;
  guestName: string;
  eventName: string;
  language: "hi" | "en";
  /** Optional simulated outcome for MockVoiceCallProvider in tests. */
  mockOutcome?: "attending" | "declined" | "unclear" | "no_answer";
  mockHeadcount?: number;
}

export interface VoiceCallResult {
  provider: string;
  providerCallId: string;
  outcome: "attending" | "declined" | "unclear" | "no_answer";
  reportedHeadcount?: number;
  transcript: string;
}

export interface VoiceCallProvider {
  placeConfirmationCall(req: VoiceCallRequest): Promise<VoiceCallResult>;
}

/**
 * Safe Mock Telephony Adapter (no real phone calls placed).
 * Always opens with truthful Aamantra automated-assistant identification.
 */
export class MockVoiceCallProvider implements VoiceCallProvider {
  async placeConfirmationCall(req: VoiceCallRequest): Promise<VoiceCallResult> {
    const intro =
      req.language === "hi"
        ? `Namaste ${req.guestName} ji. Main Aamantra ki automated assistant hoon. Main aapko ${req.eventName} ke sambandh mein call kar rahi hoon.`
        : `Hello ${req.guestName}. I am Aamantra's automated assistant calling regarding ${req.eventName}.`;

    const outcome = req.mockOutcome ?? "unclear";
    const headcount = outcome === "attending" ? (req.mockHeadcount ?? 1) : undefined;
    const guestReply =
      outcome === "attending"
        ? `Guest: Yes, ${headcount} people will attend.`
        : outcome === "declined"
          ? "Guest: Sorry, we cannot attend."
          : outcome === "no_answer"
            ? "[No answer]"
            : "Guest: [Ambiguous / unclear response]";

    return {
      provider: "mock",
      providerCallId: `mock_call_${randomUUID()}`,
      outcome,
      reportedHeadcount: headcount,
      transcript: `${intro}\n${guestReply}`,
    };
  }
}

export const defaultVoiceProvider: VoiceCallProvider = new MockVoiceCallProvider();
