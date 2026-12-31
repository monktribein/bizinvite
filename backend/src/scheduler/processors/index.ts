import type { Processor } from "../jobs";
import type { JobType } from "../model";
import { processCampaignDispatch } from "./campaign.processor";
import { processDailyAttendancePlan, processDailyAttendanceSend } from "./daily-attendance.processor";
import { processImport } from "./import.processor";
import { processRenderCard } from "./invitation.processor";
import { processReminder, processReminderPlan } from "./reminder.processor";
import { processReportExport } from "./report.processor";
import { processRsvpFollowUpPlan, processRsvpFollowUpSend, processRsvpDetailsSend, processRsvpQuestion } from "./rsvp.processor";
import { processVoiceCall } from "./voice.processor";
import { processRsvpReply, processSendPass, processWebhook } from "./whatsapp.processor";

/** Job type → processor. Every JobType must have one. */
export const PROCESSORS: Record<JobType, Processor> = {
  "campaign.dispatch": processCampaignDispatch,
  "reminder.plan": processReminderPlan,
  "reminder.send": processReminder,
  "whatsapp.send-pass": processSendPass,
  "whatsapp.rsvp-reply": processRsvpReply,
  "whatsapp.process-webhook": processWebhook,
  "import.commit": processImport,
  "report.export": processReportExport,
  "invitation.render-card": processRenderCard,
  "daily.attendance-plan": processDailyAttendancePlan,
  "daily.attendance-send": processDailyAttendanceSend,
  "voice.call-dispatch": processVoiceCall,
  "rsvp.followup-plan": processRsvpFollowUpPlan,
  "rsvp.followup-send": processRsvpFollowUpSend,
  "rsvp.question": processRsvpQuestion,
  "rsvp.details-send": processRsvpDetailsSend,
};
