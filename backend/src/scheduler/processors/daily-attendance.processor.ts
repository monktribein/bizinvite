import { planMorningAttendanceChecks, sendMorningAttendanceCheck } from "../../modules/rsvps/daily-attendance.service";
import { completed, rescheduled, type Processor } from "../jobs";
import { requirePayload } from "./payload";

export const processDailyAttendancePlan: Processor = async (_job, ctx) => {
  const result = await planMorningAttendanceChecks(ctx.now);
  return rescheduled(new Date(ctx.now.getTime() + 60_000), result);
};

export const processDailyAttendanceSend: Processor = async (job) => {
  const { organizationId, eventId, sessionId, eventGuestId } = requirePayload(job, ["eventId", "sessionId", "eventGuestId"]);
  const result = await sendMorningAttendanceCheck({
    organizationId,
    eventId,
    sessionId,
    eventGuestId,
    jobId: String(job._id),
  });
  return completed(result);
};
