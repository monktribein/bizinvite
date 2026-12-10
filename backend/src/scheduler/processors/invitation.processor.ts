import { processRenderCardJob } from "../../modules/invitations/service";
import { completed, type Processor } from "../jobs";
import { requirePayload } from "./payload";

export const processRenderCard: Processor = async (job) => {
  const { organizationId, templateId, eventId, campaignKey, eventGuestId } = requirePayload(job, [
    "templateId",
    "eventId",
    "campaignKey",
    "eventGuestId",
  ]);
  const result = await processRenderCardJob({ organizationId, templateId, eventId, campaignKey, eventGuestId });
  return completed(result);
};
