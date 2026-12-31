import { apiClient } from "./client";
import { EventSession } from "@/types/event";

export type FunctionInput = Pick<EventSession, "name" | "startTime" | "endTime"> &
  Partial<Pick<EventSession, "venueName" | "venueAddress" | "googleMapsUrl" | "dressCode" | "status">>;

/** Functions (Haldi, Sangeet...) of an event, and each one's invitation card. */
export const functionsApi = {
  create: (eventId: string, input: FunctionInput) => apiClient.post<EventSession>("/api/v1/sessions", { eventId, ...input }),
  update: (id: string, input: Partial<FunctionInput>) => apiClient.patch<EventSession>(`/api/v1/sessions/${id}`, input),
  remove: (id: string) => apiClient.delete<{ id: string }>(`/api/v1/sessions/${id}`),
  uploadCard: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiClient.upload<EventSession>(`/api/v1/sessions/${id}/card`, form);
  },
  removeCard: (id: string) => apiClient.delete<EventSession>(`/api/v1/sessions/${id}/card`),
  cardImage: (id: string) => apiClient.get<Blob>(`/api/v1/sessions/${id}/card`),
};
