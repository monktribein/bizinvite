import { processVoiceCallJob } from "../../modules/voice-calls/service";
import { completed, rescheduled, type Processor } from "../jobs";
import { requirePayload } from "./payload";

export const processVoiceCall: Processor = async (job, ctx) => {
  const { organizationId, voiceCallId } = requirePayload(job, ["voiceCallId"]);
  const payload = (job.payload ?? {}) as {
    mockOutcome?: "attending" | "declined" | "unclear" | "no_answer";
    mockHeadcount?: number;
  };
  const result = await processVoiceCallJob(
    {
      organizationId,
      voiceCallId,
      mockOutcome: payload.mockOutcome,
      mockHeadcount: payload.mockHeadcount,
    },
    ctx.now
  );
  if (result.deferredUntil) return rescheduled(result.deferredUntil, { deferred: true });
  return completed(result);
};
