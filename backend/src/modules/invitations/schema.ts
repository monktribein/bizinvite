import { z } from "zod";
import { objectIdSchema } from "../../common/validators/common";
import { CARD_LANGUAGES } from "./model";

export const createCardTemplateSchema = z.object({
  eventId: objectIdSchema,
  name: z.string().trim().min(1).max(200),
  language: z.enum(CARD_LANGUAGES).default("bilingual"),
  artworkFileId: objectIdSchema.optional(),
  accentColor: z.string().trim().max(30).optional(),
  textColor: z.string().trim().max(30).optional(),
  greetingText: z.string().trim().max(500).optional(),
  footerText: z.string().trim().max(500).optional(),
});

export const previewCardSchema = z.object({
  templateId: objectIdSchema,
  eventGuestId: objectIdSchema.optional(),
  sampleGuestName: z.string().trim().max(200).optional(),
});

export const generateCardsSchema = z.object({
  templateId: objectIdSchema,
  campaignId: objectIdSchema.optional(),
  eventGuestIds: z.array(objectIdSchema).min(1).max(2000).optional(),
});

export const cardFieldValuesSchema = z.object({
  hostNames: z.string().trim().max(200).optional(),
  eventTitle: z.string().trim().min(1, "Event title is required").max(200).optional(),
  dateText: z.string().trim().max(120).optional(),
  timeText: z.string().trim().max(120).optional(),
  venueText: z.string().trim().max(250).optional(),
  mapUrl: z.string().trim().url("Enter a valid map URL").max(500).optional().or(z.literal("").transform(() => undefined)),
  functionsText: z.string().trim().max(400).optional(),
  customMessage: z.string().trim().max(500).optional(),
  speakerLine: z.string().trim().max(200).optional(),
  dressCode: z.string().trim().max(120).optional(),
  sevadarContact: z.string().trim().max(200).optional(),
});

export const previewSystemCardSchema = z.object({
  templateId: objectIdSchema,
  eventId: objectIdSchema.optional(),
  language: z.enum(CARD_LANGUAGES).default("bilingual"),
  personalizeName: z.boolean().default(true),
  sampleGuestName: z.string().trim().max(120).default("Rajeev Sharma"),
  fieldValues: cardFieldValuesSchema.default({}),
});

export const saveEventCardSchema = z.object({
  templateId: objectIdSchema,
  language: z.enum(CARD_LANGUAGES).default("bilingual"),
  personalizeName: z.boolean().default(true),
  fieldValues: cardFieldValuesSchema,
  allowUpdateAfterSend: z.boolean().optional(),
});
