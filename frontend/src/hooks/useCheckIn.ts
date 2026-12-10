import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { checkInService } from "@/services/checkin.service";
import { ManualCheckInRequest } from "@/types/checkin";

export function useCheckIn(eventId?: string) {
  const queryClient = useQueryClient();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["checkin_summary"] });
    queryClient.invalidateQueries({ queryKey: ["guests"] });
    queryClient.invalidateQueries({ queryKey: ["passes"] });
  };

  const summaryQuery = useQuery({
    queryKey: ["checkin_summary", eventId],
    queryFn: () => checkInService.getLiveSummary(eventId),
    enabled: !!eventId,
    refetchInterval: 5000,
  });

  const scanMutation = useMutation({
    mutationFn: ({
      qrData,
      gateId,
      paxCount,
      functionId,
      deviceLabel,
    }: {
      qrData: string;
      gateId: string;
      paxCount?: number;
      functionId?: string;
      deviceLabel?: string;
    }) => checkInService.scanQRCode(qrData, gateId, paxCount, eventId, functionId, deviceLabel),
    onSuccess: invalidate,
  });

  const sendOtpMutation = useMutation({
    mutationFn: (input: { eventId: string; guestId: string; functionId?: string; deviceLabel?: string }) =>
      checkInService.sendOtp(input),
  });

  const verifyOtpMutation = useMutation({
    mutationFn: (input: {
      eventId: string;
      guestId: string;
      code: string;
      gateId: string;
      paxCount: number;
      functionId?: string;
      deviceLabel?: string;
    }) => checkInService.verifyOtp(input),
    onSuccess: invalidate,
  });

  const manualCheckInMutation = useMutation({
    mutationFn: (input: ManualCheckInRequest) => checkInService.manualCheckIn(input),
    onSuccess: invalidate,
  });

  return {
    summary: summaryQuery.data,
    isLoadingSummary: summaryQuery.isLoading,
    scanQR: scanMutation.mutateAsync,
    isScanning: scanMutation.isPending,
    sendOtp: sendOtpMutation.mutateAsync,
    isSendingOtp: sendOtpMutation.isPending,
    verifyOtp: verifyOtpMutation.mutateAsync,
    isVerifyingOtp: verifyOtpMutation.isPending,
    manualCheckIn: manualCheckInMutation.mutateAsync,
    isManualCheckingIn: manualCheckInMutation.isPending,
  };
}
