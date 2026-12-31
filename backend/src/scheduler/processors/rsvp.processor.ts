import { logger } from "../../common/utils/logger";
import { planRsvpFollowUps, sendRsvpDetailsTemplate, sendRsvpFollowUp } from "../../modules/rsvps/follow-up.service";
import { sendRsvpQuestion } from "../../modules/rsvps/questions";
import { cancelled, completed, failed, Processor, rescheduled } from "../jobs";
import { requirePayload } from "./payload";

const PLAN_EVERY_MS = 10 * 60_000;

/** rsvp.followup-plan: recurring singleton that queues due RSVP reminders and call tasks. */
export const processRsvpFollowUpPlan: Processor = async (_job, { now }) => {
  const next = new Date(now.getTime() + PLAN_EVERY_MS);
  try {
    return rescheduled(next, await planRsvpFollowUps(now));
  } catch (err) {
    // Planning is idempotent: the next run picks up whatever this one missed.
    logger.error({ err: (err as Error).message }, "RSVP follow-up planning failed");
    return rescheduled(next, { error: "planning_failed" });
  }
};

export const processRsvpFollowUpSend: Processor = async (job, { now }) => {
  const { organizationId, eventGuestId, functionKey } = requirePayload(job, ["eventGuestId", "functionKey"]);
  const result = await sendRsvpFollowUp(
    {
      organizationId,
      eventGuestId,
      functionKey,
      daysBefore: Number((job.payload as { daysBefore?: number }).daysBefore),
      jobId: String(job._id),
      attempt: job.attempts,
      lastAttempt: job.attempts >= job.maxAttempts,
    },
    now
  );
  if (result.deferUntil) return rescheduled(result.deferUntil);
  if (result.skipped) return cancelled(result.skipped);
  return result.failed ? failed(result.failed) : completed(result);
};

export const processRsvpQuestion: Processor = async (job) => {
  const { organizationId, eventGuestId } = requirePayload(job, ["eventGuestId"]);
  const result = await sendRsvpQuestion({ organizationId, eventGuestId, jobId: String(job._id) });
  return "failed" in result ? failed(String(result.failed)) : completed(result);
};

export const processRsvpDetailsSend: Processor = async (job, { now }) => {
  const { organizationId, eventGuestId } = requirePayload(job, ["eventGuestId"]);
  const result = await sendRsvpDetailsTemplate(
    { organizationId, eventGuestId, jobId: String(job._id), attempt: job.attempts, lastAttempt: job.attempts >= job.maxAttempts },
    now
  );
  if (result.deferUntil) return rescheduled(result.deferUntil);
  if (result.skipped) return cancelled(result.skipped);
  return result.failed ? failed(result.failed) : completed(result);
};
