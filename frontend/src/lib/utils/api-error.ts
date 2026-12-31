import { ApiError } from "@/lib/api/client";

/** The most specific message in an API error. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.fields) return Object.values(err.fields).flat().join(" ") || err.message;
  return err instanceof Error ? err.message : fallback;
}
