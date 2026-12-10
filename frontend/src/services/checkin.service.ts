import { apiClient } from "@/lib/api/client";
import { mockAdapter } from "@/lib/api/mock-adapter";
import { isMockEnabled } from "./config";
import {
  CheckInLiveSummary,
  CheckInLookupGuest,
  CheckInResponse,
  ManualCheckInRequest,
  SendOtpResponse,
} from "@/types/checkin";

export const checkInService = {
  async scanQRCode(
    qrData: string,
    gateId: string,
    paxCount = 1,
    eventId?: string,
    functionId?: string,
    deviceLabel?: string
  ): Promise<CheckInResponse> {
    if (isMockEnabled()) {
      return mockAdapter.scanQRCode(qrData, gateId, paxCount);
    }
    const response = await apiClient.post<CheckInResponse>("/api/v1/check-ins/scan", {
      qrData,
      gateId,
      paxCount,
      eventId,
      ...(functionId ? { functionId } : {}),
      ...(deviceLabel ? { deviceLabel } : {}),
    });
    return response.data;
  },

  async sendOtp(input: {
    eventId: string;
    guestId: string;
    functionId?: string;
    deviceLabel?: string;
  }): Promise<SendOtpResponse> {
    const response = await apiClient.post<SendOtpResponse>("/api/v1/check-ins/otp/send", input);
    return response.data;
  },

  async verifyOtp(input: {
    eventId: string;
    guestId: string;
    code: string;
    gateId: string;
    paxCount: number;
    functionId?: string;
    deviceLabel?: string;
  }): Promise<CheckInResponse> {
    const response = await apiClient.post<CheckInResponse>("/api/v1/check-ins/otp/verify", input);
    return response.data;
  },

  async manualCheckIn(input: ManualCheckInRequest): Promise<CheckInResponse> {
    if (isMockEnabled()) {
      return mockAdapter.manualCheckIn(input.guestId, input.gateId, input.paxCount);
    }
    const response = await apiClient.post<CheckInResponse>("/api/v1/check-ins/manual", input);
    return response.data;
  },

  async lookupGuests(eventId: string, q: string): Promise<CheckInLookupGuest[]> {
    const response = await apiClient.get<CheckInLookupGuest[]>("/api/v1/check-ins/lookup", { eventId, q });
    return response.data;
  },

  async getLiveSummary(eventId?: string): Promise<CheckInLiveSummary> {
    if (isMockEnabled()) {
      return mockAdapter.getCheckInLiveSummary(eventId);
    }
    const response = await apiClient.get<CheckInLiveSummary>("/api/v1/check-ins/summary", { eventId });
    return response.data;
  },
};
