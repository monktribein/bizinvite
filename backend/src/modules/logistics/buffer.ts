export const LOGISTICS_BUFFER_MINUTES = 30;
export const DEFAULT_TRIP_DURATION_MINUTES = 45;

export interface TripTimeWindows {
  dispatchAt: Date;
  estimatedDropAt: Date;
  bufferStartAt: Date;
  bufferEndAt: Date;
}

/**
 * Computes the driver dispatch time (30 min before landing/scheduled pickup)
 * and the busy buffer window (30 min before pickup through 30 min after drop).
 */
export function computeTripWindows(
  landingOrScheduledAt: Date,
  estimatedDurationMinutes: number = DEFAULT_TRIP_DURATION_MINUTES
): TripTimeWindows {
  const bufferMs = LOGISTICS_BUFFER_MINUTES * 60 * 1000;
  const durationMs = Math.max(15, estimatedDurationMinutes) * 60 * 1000;
  const dispatchAt = new Date(landingOrScheduledAt.getTime() - bufferMs);
  const estimatedDropAt = new Date(landingOrScheduledAt.getTime() + durationMs);
  const bufferStartAt = dispatchAt;
  const bufferEndAt = new Date(estimatedDropAt.getTime() + bufferMs);
  return { dispatchAt, estimatedDropAt, bufferStartAt, bufferEndAt };
}

export function windowsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}
