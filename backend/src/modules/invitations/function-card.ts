import { functionPlace } from "../../common/utils/maps";
import { getCampaignMedia, readCampaignMediaBuffer } from "../campaigns/media";
import type { EventDoc } from "../events/model";
import type { EventSessionDoc } from "../sessions/model";
import { buildDefaultRoyalCardPng } from "./default-card-png";
import { SystemCardTemplate } from "./model";
import { getDefaultSystemTemplateForCategory, normalizeTemplateCategory } from "./system-templates";

export interface FunctionCardImage {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

/**
 * The invitation card for one function: the host's uploaded artwork when there is one,
 * otherwise a card generated from that function's date and venue.
 */
export async function renderFunctionCard(input: {
  event: EventDoc;
  session: EventSessionDoc;
  guestName?: string;
}): Promise<FunctionCardImage> {
  const { event, session } = input;

  if (session.cardMediaId) {
    const media = await getCampaignMedia(String(event.organizationId), String(session.cardMediaId));
    return {
      buffer: await readCampaignMediaBuffer(session.cardMediaId),
      mimeType: media.mimeType,
      filename: media.filename,
    };
  }

  const saved = event.invitationCard;
  const template =
    (saved?.templateId ? await SystemCardTemplate.findById(saved.templateId) : null) ??
    (await getDefaultSystemTemplateForCategory(event.category));
  const timeZone = session.timezone || event.timezone || "Asia/Kolkata";
  const place = functionPlace(session, event.venue);

  return {
    buffer: buildDefaultRoyalCardPng({
      eventName: session.name,
      hostNames: saved?.fieldValues?.hostNames || (event.hosts ?? []).map((h) => h.name).filter(Boolean).join(" & ") || undefined,
      eventDate: new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone }).format(session.startTime),
      eventTime: new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone }).format(session.startTime),
      venue: [place.name, place.address].filter(Boolean).join(", "),
      sessionsSummary: event.name,
      guestName: input.guestName,
      dressCode: session.dressCode || undefined,
      language: (saved?.language as "en" | "hi" | "bilingual") || "bilingual",
      category: normalizeTemplateCategory(event.category),
      theme: template.theme ?? undefined,
    }),
    mimeType: "image/png",
    filename: `invite-${session.id as string}.png`,
  };
}
