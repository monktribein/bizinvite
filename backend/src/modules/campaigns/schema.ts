import { z } from "zod";
import { CAMPAIGN_STATUSES, GUEST_CATEGORIES, RECIPIENT_STATUSES, RSVP_STATUSES } from "../../common/constants/enums";
import { isoDateSchema, objectIdSchema } from "../../common/validators/common";

/** Upper bound for an explicit guest selection in one campaign. */
export const MAX_SELECTED_GUESTS = 5000;

export const targetSegmentSchema = z
  .object({
    category: z.enum(GUEST_CATEGORIES).optional(),
    rsvpStatus: z.enum(RSVP_STATUSES).optional(),
    onlyVip: z.boolean().optional(),
    sessionIds: z.array(objectIdSchema).max(30).optional(),
    groupIds: z.array(objectIdSchema).max(100).optional(),
    onlyUninvited: z.boolean().optional(),
    onlyInvited: z.boolean().optional(),
    /**
     * Explicitly selected invitations (the frontend "guest id"). Narrows the segment above:
     * only selected guests that also match every other filter and eligibility rule receive it.
     */
    eventGuestIds: z
      .array(objectIdSchema)
      .min(1, "Select at least one guest")
      .max(MAX_SELECTED_GUESTS, `At most ${MAX_SELECTED_GUESTS} guests can be selected for one campaign`)
      .transform((ids) => [...new Set(ids)])
      .optional(),
  })
  .default({});

export const createCampaignSchema = z.object({
  eventId: objectIdSchema,
  name: z.string().trim().min(1, "Campaign name is required").max(200),
  templateId: objectIdSchema,
  scheduledFor: isoDateSchema.optional(),
  targetSegment: targetSegmentSchema,
  /** Image or video uploaded via POST /campaigns/media, sent as the template header. */
  mediaId: objectIdSchema.optional(),
  /** Issue each guest's QR entry pass and send it with the invitation. */
  includePass: z.boolean().default(false),
  /** Attach the built-in Aamantra Royal Invitation Card PNG automatically when no media is uploaded. */
  useBuiltInCard: z.boolean().default(false),
  /** One message per invited function, each carrying that function's card. */
  perFunctionCards: z.boolean().default(false),
  /** Add a spoken greeting with the guest's name to the attached video. */
  personalizedVideo: z
    .object({
      voiceId: z.string().trim().max(100).optional(),
      language: z.enum(["en", "hi"]).default("hi"),
      script: z.string().trim().max(600).optional(),
      subtitles: z.boolean().default(true),
    })
    .optional(),
  /** Functions the selected guests are invited to, saved on each guest before sending. [] = all functions. */
  inviteSessionIds: z.array(objectIdSchema).max(30).optional(),
  /** Deliberate resend to already-invited guests; requires resendReason. */
  isResend: z.boolean().default(false),
  resendReason: z.string().trim().max(500).optional(),
  /**
   * The frontend "launch" flow creates and sends in one call: without scheduledFor the
   * campaign starts immediately. Pass draft=true to only save it.
   */
  draft: z.boolean().optional(),
}).refine((d) => !d.isResend || Boolean(d.resendReason?.trim()), {
  message: "A reason is required when resending an invitation",
  path: ["resendReason"],
}).refine((d) => !d.inviteSessionIds || Boolean(d.targetSegment.eventGuestIds?.length), {
  message: "Select the guests to invite to these functions",
  path: ["inviteSessionIds"],
});

export const updateCampaignSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    templateId: objectIdSchema,
    scheduledFor: isoDateSchema.nullable(),
    targetSegment: targetSegmentSchema,
    /** null removes the attachment. */
    mediaId: objectIdSchema.nullable(),
    includePass: z.boolean(),
  })
  .partial();

export const listCampaignsQuerySchema = z.object({
  eventId: objectIdSchema.optional(),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
});

export const audiencePreviewSchema = z.object({
  eventId: objectIdSchema,
  targetSegment: targetSegmentSchema,
  isResend: z.boolean().optional(),
});

export const recipientsQuerySchema = z.object({ status: z.enum(RECIPIENT_STATUSES).optional() });

export const testSendSchema = z.object({ mobile: z.string().trim().min(8).max(32) });

/** Test send from the campaign form, before the campaign is created. */
export const draftTestSendSchema = testSendSchema.extend({
  eventId: objectIdSchema,
  templateId: objectIdSchema,
  mediaId: objectIdSchema.optional(),
  includePass: z.boolean().default(false),
  perFunctionCards: z.boolean().default(false),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;
export type TargetSegmentInput = z.infer<typeof targetSegmentSchema>;
