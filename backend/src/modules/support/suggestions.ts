export type SupportPriority = "low" | "medium" | "high" | "urgent";

export interface ProblemSuggestion {
  id: string;
  title: string;
  defaultDescription: string;
  priority: SupportPriority;
}

export interface SupportCategoryCatalog {
  id: string;
  label: string;
  description: string;
  suggestions: ProblemSuggestion[];
}

export const SUPPORT_CHAT_RETENTION_DAYS = 7;

export const SUPPORT_CATEGORIES: SupportCategoryCatalog[] = [
  {
    id: "whatsapp_invitations",
    label: "WhatsApp Invitations & Delivery",
    description: "Issues with sending campaigns, Meta templates, delivery status, or WhatsApp errors.",
    suggestions: [
      {
        id: "wa_send_failed",
        title: "Invitation failed to send (WhatsApp / Meta error)",
        defaultDescription:
          "My WhatsApp invitation campaign failed to deliver to one or more guests. Please check the campaign error and recipient phone number status.",
        priority: "high",
      },
      {
        id: "wa_template_sync",
        title: "Approved WhatsApp templates not syncing",
        defaultDescription:
          "Templates approved in Meta WhatsApp Manager are not appearing or syncing properly in my Campaigns tab.",
        priority: "medium",
      },
      {
        id: "wa_status_not_updating",
        title: "Delivered / Read status not updating",
        defaultDescription:
          "Guests have received or read the WhatsApp message, but the campaign delivery/read counters are not updating.",
        priority: "medium",
      },
    ],
  },
  {
    id: "rsvp_guest_link",
    label: "RSVP & Guest Link",
    description: "Function selection, companion count limits, or guest portal link issues.",
    suggestions: [
      {
        id: "rsvp_companion_limit",
        title: "Guest unable to add companions / party size issue",
        defaultDescription:
          "A guest is seeing a companion limit error when trying to confirm attendance on their invitation link.",
        priority: "medium",
      },
      {
        id: "rsvp_function_missing",
        title: "Assigned functions not visible on guest RSVP page",
        defaultDescription:
          "The guest's invited functions (Haldi, Mehendi, Reception, etc.) are not showing correctly on their RSVP link.",
        priority: "high",
      },
    ],
  },
  {
    id: "qr_pass_checkin",
    label: "QR Digital Passes & Gate Check-in",
    description: "QR pass generation, scanner camera issues, OTP fallback, or manual check-in.",
    suggestions: [
      {
        id: "pass_qr_not_scanning",
        title: "QR pass scan failing at check-in gate",
        defaultDescription:
          "A guest's QR pass is showing invalid, expired, or wrong-function error during gate scanning.",
        priority: "urgent",
      },
      {
        id: "checkin_otp_issue",
        title: "OTP fallback not arriving for guest check-in",
        defaultDescription:
          "Gate staff tried sending an OTP fallback for a guest without QR, and the code did not arrive.",
        priority: "high",
      },
    ],
  },
  {
    id: "media_video_upload",
    label: "Invitation Card, Image & Video Upload",
    description: "Problems uploading invitation images/videos or personalized video generation.",
    suggestions: [
      {
        id: "media_upload_error",
        title: "Image or video upload failing in campaign",
        defaultDescription:
          "I am getting an error while uploading my invitation image or video file to a campaign.",
        priority: "medium",
      },
      {
        id: "custom_video_render",
        title: "Personalized guest video not generating",
        defaultDescription:
          "Personalized invitation videos with guest names are stuck or failing to render.",
        priority: "medium",
      },
    ],
  },
  {
    id: "billing_credits",
    label: "Plans, Billing & WhatsApp Credits",
    description: "Plan activation, Razorpay payment, feature access, or credit balance questions.",
    suggestions: [
      {
        id: "billing_plan_not_active",
        title: "Plan purchased but features still locked",
        defaultDescription:
          "I completed payment for a package, but the dashboard still shows PACKAGE_REQUIRED or locked features.",
        priority: "urgent",
      },
      {
        id: "billing_credits_mismatch",
        title: "Allocated WhatsApp credits count looks incorrect",
        defaultDescription:
          "My allocated or remaining WhatsApp credit balance does not match my active package.",
        priority: "high",
      },
    ],
  },
  {
    id: "other",
    label: "Other Feature / Testing Feedback",
    description: "Any other bug, UI issue, or feature improvement feedback.",
    suggestions: [
      {
        id: "other_bug_report",
        title: "General bug or UI issue during testing",
        defaultDescription:
          "I noticed an issue while testing a feature on NimantranAI. Details are described below.",
        priority: "low",
      },
    ],
  },
];

export function isValidSupportCategory(categoryId: string): boolean {
  return SUPPORT_CATEGORIES.some((c) => c.id === categoryId);
}
