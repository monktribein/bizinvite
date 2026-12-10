import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { rsvpService } from "@/services/rsvp.service";
import { RSVPStatus } from "@/types/guest";
import { RSVPRecord } from "@/types/rsvp";

export function useRSVP(eventId?: string) {
  const queryClient = useQueryClient();

  const rsvpListQuery = useQuery({
    queryKey: ["rsvps", eventId],
    queryFn: () => rsvpService.getRSVPs(eventId),
    enabled: !!eventId,
  });

  const rsvpSummaryQuery = useQuery({
    queryKey: ["rsvp_summary", eventId],
    queryFn: () => rsvpService.getRSVPSummary(eventId),
    enabled: !!eventId,
  });

  const functionSummaryQuery = useQuery({
    queryKey: ["rsvp_function_summary", eventId],
    queryFn: () => rsvpService.getFunctionSummary(eventId!),
    enabled: !!eventId,
  });

  const updateRSVPMutation = useMutation({
    mutationFn: ({
      guestId,
      status,
      count,
      requirements,
      reason,
      functions,
    }: {
      guestId: string;
      status: RSVPStatus;
      count?: number;
      requirements?: RSVPRecord["requirements"];
      reason?: string;
      functions?: Array<{ sessionId: string; status: "attending" | "declined" | "maybe"; adultsCount: number; childrenCount: number }>;
    }) => rsvpService.updateRSVP(guestId, status, count, requirements, { reason, functions }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rsvps"] });
      queryClient.invalidateQueries({ queryKey: ["rsvp_summary"] });
      queryClient.invalidateQueries({ queryKey: ["rsvp_function_summary"] });
      queryClient.invalidateQueries({ queryKey: ["guests"] });
    },
  });

  return {
    rsvps: rsvpListQuery.data || [],
    isLoadingRSVPs: rsvpListQuery.isLoading,
    summary: rsvpSummaryQuery.data,
    isLoadingSummary: rsvpSummaryQuery.isLoading,
    functionSummary: Array.isArray(functionSummaryQuery.data) ? functionSummaryQuery.data : [],
    updateRSVP: updateRSVPMutation.mutateAsync,
    isUpdating: updateRSVPMutation.isPending,
  };
}
