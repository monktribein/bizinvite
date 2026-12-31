import { RESPONDED_RSVP_STATUSES } from "../../common/constants/enums";
import { Errors } from "../../common/errors/app-error";
import type { ActorContext } from "../../common/utils/context";
import { systemActor } from "../../common/utils/context";
import { recordAudit } from "../audit";
import { CampaignRecipient } from "../campaigns/model";
import type { EventDoc } from "../events/model";
import type { EventGuestDoc } from "../guests/model";
import { cancelPendingRemindersForGuests } from "../reminder-rules/service";
import type { EventSessionDoc } from "../sessions/model";
import { FunctionRsvp, GuestRequirement, Rsvp, RsvpSource } from "./model";

export interface FunctionRsvpItem {
  sessionId: string;
  status: "attending" | "declined" | "maybe";
  adultsCount: number;
  childrenCount: number;
}

/**
 * Shared server-side persistence for per-function RSVP selections.
 * Used identically by WhatsApp Flows (whatsapp_flow), WhatsApp buttons (whatsapp_button),
 * the fallback guest portal (guest_portal), and organizer manual edits (manual_staff_entry).
 */
export async function saveFunctionRsvpSelection(input: {
  organizationId: string;
  event: EventDoc;
  invitation: EventGuestDoc;
  assignedSessions: EventSessionDoc[];
  functions: FunctionRsvpItem[];
  source: RsvpSource;
  changedBy: string;
  actor?: ActorContext;
  reason?: string;
  needsAccommodation?: boolean;
  needsTransport?: boolean;
  now?: Date;
}) {
  const { organizationId, event, invitation, assignedSessions, source } = input;
  const now = input.now ?? new Date();

  const maxAllowedPax = 1 + invitation.allowedCompanions;
  const validSessionIds = new Set(assignedSessions.map((s) => s.id as string));

  for (const fn of input.functions) {
    if (!validSessionIds.has(fn.sessionId)) {
      throw Errors.validation("One or more functions are not assigned to this invitation", {
        functions: [`Invalid function ${fn.sessionId}`],
      });
    }
    const total = fn.status === "declined" ? 0 : fn.adultsCount + fn.childrenCount;
    if (total > maxAllowedPax) {
      throw Errors.validation(`Party size (${total}) exceeds allowed limit (${maxAllowedPax})`, {
        functions: [`Maximum allowed party size is ${maxAllowedPax}`],
      });
    }
  }

  // Guests can answer for each function until it starts; functions already under way keep their answer.
  const startOf = new Map(assignedSessions.map((s) => [s.id as string, s.startTime.getTime()]));
  const staffEntry = source === "manual_staff_entry" || source === "phone_call";
  const editable = staffEntry ? input.functions : input.functions.filter((fn) => startOf.get(fn.sessionId)! > now.getTime());
  if (input.functions.length > 0 && editable.length === 0) {
    throw Errors.validation("This function has already started; please contact the event organizer", {
      functions: ["RSVP is closed for functions that have started"],
    });
  }

  for (const fn of editable) {
    const existing = await FunctionRsvp.findOne({
      organizationId,
      eventGuestId: invitation._id,
      sessionId: fn.sessionId,
    });
    const prevStatus = existing?.status ?? "pending";
    const adults = fn.status === "declined" ? 0 : fn.adultsCount;
    const children = fn.status === "declined" ? 0 : fn.childrenCount;

    await FunctionRsvp.findOneAndUpdate(
      { organizationId, eventGuestId: invitation._id, sessionId: fn.sessionId },
      {
        $set: {
          eventId: event._id,
          guestId: invitation.guestId,
          status: fn.status,
          adultsCount: adults,
          childrenCount: children,
          source,
          respondedAt: now,
        },
        $push: {
          history: {
            $each: [
              {
                previousStatus: prevStatus,
                newStatus: fn.status,
                adultsCount: adults,
                childrenCount: children,
                changedAt: now,
                source,
                ...(input.reason ? { reason: input.reason } : {}),
              },
            ],
            $slice: -25,
          },
        },
        $setOnInsert: {
          organizationId,
          eventGuestId: invitation._id,
          sessionId: fn.sessionId,
        },
      },
      { upsert: true, new: true }
    );
  }

  // Derive overall event RSVP from all saved FunctionRsvps for this invitation.
  const allFnRsvps = await FunctionRsvp.find({ organizationId, eventGuestId: invitation._id });
  const attendingSessions = allFnRsvps.filter((r) => r.status === "attending");
  const hasMaybe = allFnRsvps.some((r) => r.status === "maybe");
  // A "No" to one function is not a "No" to the others the guest has yet to answer.
  const answered = new Set(allFnRsvps.filter((r) => r.status !== "pending").map((r) => String(r.sessionId)));
  const hasUnanswered = assignedSessions.some((s) => s.startTime > now && !answered.has(s.id as string));
  const overallStatus = attendingSessions.length > 0 ? "attending" : hasMaybe ? "maybe" : hasUnanswered ? "incomplete" : "declined";

  const maxTotalPax = attendingSessions.reduce((max, r) => Math.max(max, (r.adultsCount ?? 1) + (r.childrenCount ?? 0)), 0);
  const companions = overallStatus === "attending" ? Math.min(Math.max(0, maxTotalPax - 1), invitation.allowedCompanions) : 0;

  const prevOverall = invitation.rsvpStatus;
  const prevCount = prevOverall === "attending" ? 1 + invitation.confirmedCompanions : 0;
  invitation.rsvpStatus = overallStatus;
  invitation.confirmedCompanions = companions;
  invitation.rsvpResponseTime = now;
  await invitation.save();

  await Rsvp.findOneAndUpdate(
    { organizationId, eventGuestId: invitation._id },
    {
      $set: {
        eventId: event._id,
        guestId: invitation.guestId,
        status: overallStatus,
        attendingCount: overallStatus === "attending" ? 1 + companions : 0,
        companionsCount: companions,
        attendingSessionIds: attendingSessions.map((r) => r.sessionId),
        source,
        respondedAt: now,
        updatedBy: input.changedBy,
      },
      $push: {
        history: {
          $each: [
            {
              previousStatus: prevOverall,
              newStatus: overallStatus,
              previousCount: prevCount,
              newCount: overallStatus === "attending" ? 1 + companions : 0,
              changedAt: now,
              changedBy: input.changedBy,
              source,
              ...(input.reason ? { reason: input.reason } : {}),
            },
          ],
          $slice: -50,
        },
      },
      $setOnInsert: { organizationId, eventGuestId: invitation._id },
    },
    { upsert: true, new: true }
  );

  // Store accommodation / transport requests as "requested" only (never confirmed automatically).
  const reqPatch: Record<string, unknown> = {};
  if (input.needsAccommodation && event.rsvpConfig?.collectAccommodation) {
    reqPatch.needsAccommodation = true;
    reqPatch.accommodationStatus = "requested";
  }
  if (input.needsTransport && event.rsvpConfig?.collectTransport) {
    reqPatch.needsTransport = true;
    reqPatch.transportStatus = "requested";
  }
  if (Object.keys(reqPatch).length) {
    await GuestRequirement.findOneAndUpdate(
      { organizationId, eventGuestId: invitation._id },
      { $set: { ...reqPatch, eventId: event._id }, $setOnInsert: { organizationId, eventGuestId: invitation._id } },
      { upsert: true, new: true }
    );
  }

  await CampaignRecipient.updateMany(
    { organizationId, eventGuestId: invitation._id, status: { $in: ["sent", "delivered"] } },
    { $set: { status: "read", readAt: now } }
  );

  // Stops pending-RSVP reminders; event-day / session-specific attendance reminders stay active for attending functions.
  if (RESPONDED_RSVP_STATUSES.includes(overallStatus)) {
    await cancelPendingRemindersForGuests(organizationId, [invitation.id as string], "rsvp_received");
  }

  await recordAudit(input.actor ?? systemActor(organizationId, source), {
    action: source === "manual_staff_entry" ? "rsvp.manual_update" : "rsvp.guest_response",
    resourceType: "rsvp",
    resourceId: invitation.id,
    details: `${invitation.name}: ${prevOverall} → ${overallStatus} (${attendingSessions.length} function(s) attending, via ${source})`,
    metadata: { source, overallStatus, attendingCount: attendingSessions.length, reason: input.reason },
  });

  return {
    overallStatus,
    companions,
    attendingSessionIds: attendingSessions.map((r) => String(r.sessionId)),
    respondedAt: now.toISOString(),
  };
}
