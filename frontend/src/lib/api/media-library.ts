import { apiClient } from "./client";

export interface SubtitleLine {
  start: number;
  end: number;
  text: string;
}

export interface MediaAsset {
  id: string;
  kind: "card" | "video";
  title: string;
  mimeType: string;
  size: number;
  durationSeconds?: number;
  /** Id used for previews and for attaching to a campaign (the subtitled copy when there is one). */
  mediaId: string;
  hasSubtitles: boolean;
  cues: SubtitleLine[];
  /** Functions this card or video is used for. */
  sessionIds: string[];
  createdAt: string;
}

const BASE = "/api/v1/media-library";

/** The event's saved invitation cards and videos. */
export const mediaLibraryApi = {
  list: async (eventId: string) => (await apiClient.get<MediaAsset[]>(BASE, { eventId })).data,
  add: async (eventId: string, title: string, file: File) => {
    const form = new FormData();
    form.append("eventId", eventId);
    if (title.trim()) form.append("title", title.trim());
    form.append("file", file);
    return (await apiClient.upload<MediaAsset>(BASE, form)).data;
  },
  generateSubtitles: async (id: string, language?: "hi" | "en") =>
    (await apiClient.post<MediaAsset>(`${BASE}/${id}/subtitles/generate`, { language })).data,
  saveSubtitles: async (id: string, cues: SubtitleLine[]) => (await apiClient.put<MediaAsset>(`${BASE}/${id}/subtitles`, { cues })).data,
  setFunctions: async (id: string, sessionIds: string[]) => (await apiClient.put<MediaAsset>(`${BASE}/${id}/functions`, { sessionIds })).data,
  remove: (id: string) => apiClient.delete<{ id: string }>(`${BASE}/${id}`),
  file: async (mediaId: string) => (await apiClient.get<Blob>(`/api/v1/campaigns/media/${mediaId}`)).data,
};
