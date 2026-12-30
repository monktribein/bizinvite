/**
 * Central editable content file for the NimantranAI public website.
 * Update copy, plans, FAQs, navigation, and contact details here without touching components.
 * Structured for future Hindi (hi) localization.
 */

export interface PlanItem {
  id: string;
  name: string;
  badge?: string;
  priceLabel: string;
  billingNote: string;
  guestLimit: string;
  eventDays: string;
  description: string;
  features: string[];
  highlighted?: boolean;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const EVENT_STATS_CONFIG = {
  /** Keep false until real production counts are verified; hidden in production while false. */
  verified: false,
  title: "Events We Have Managed",
  subtitle: "Trusted across royal weddings, spiritual congregations, and corporate summits.",
  items: [
    {
      id: "marriage",
      label: "Marriage",
      count: 50,
      suffix: "+",
      description: "Multi-function weddings, receptions, and family hospitality.",
    },
    {
      id: "spiritual",
      label: "Spiritual",
      count: 30,
      suffix: "+",
      description: "Katha, satsang, and multi-day devotional programmes.",
    },
    {
      id: "corporate",
      label: "Corporate",
      count: 20,
      suffix: "+",
      description: "Conferences, summits, and executive pass check-ins.",
    },
  ],
} as const;

export const SITE_CONTENT = {
  brand: {
    name: "NimantranAI",
    tagline: "Royal Digital Invitations & Event Guest Concierge",
    company: "Bizwoke Nova",
    copyright: "© 2026 NimantranAI by Bizwoke Nova. All rights reserved.",
  },
  nav: [
    { label: "Features", href: "/features" },
    { label: "Event Types", href: "/events" },
    { label: "How It Works", href: "/how-it-works" },
    { label: "Pricing", href: "/pricing" },
    { label: "FAQ", href: "/faq" },
    { label: "Contact", href: "/contact" },
  ],
  hero: {
    eyebrow: "|| Shree Ganeshaya Namah || · Multi-Event Guest Platform",
    headline: "Timeless Invitations. Effortless Guest Coordination.",
    subheadline:
      "Send personalized invitations over official WhatsApp, collect function-wise RSVPs, coordinate accommodation and transport, and welcome guests with QR passes — all in one shared platform.",
    primaryCta: { label: "Get Started", href: "/signup" },
    secondaryCta: { label: "Login", href: "/login" },
  },
  howItWorks: [
    {
      step: "01",
      title: "Create Your Event",
      description: "Set up your Wedding, Corporate Summit, or Spiritual Programme with individual functions and venues.",
    },
    {
      step: "02",
      title: "Choose or Upload Card",
      description: "Use our built-in Royal Ivory & Gold card or upload your own invitation artwork.",
    },
    {
      step: "03",
      title: "Add & Assign Guests",
      description: "Import guests via CSV/Excel and assign them to specific functions like Mehendi, Haldi, or Reception.",
    },
    {
      step: "04",
      title: "Send on WhatsApp",
      description: "Deliver approved templates with personalized links and track sent, delivered, and read statuses.",
    },
    {
      step: "05",
      title: "Track RSVP & Attendance",
      description: "Collect function-wise RSVPs, manage rooms & pickups, send daily reminders, and check in with QR passes.",
    },
  ],
  eventTypes: [
    {
      id: "wedding",
      title: "NimantranAI Wedding",
      subtitle: "Multi-function family celebrations",
      description:
        "Manage multi-day celebrations with per-function guest lists, companion counts, rooming lists, and airport/station pickup coordination.",
      functions: ["Mehendi", "Haldi", "Sangeet", "Jaimala", "Wedding Ceremony", "Reception"],
    },
    {
      id: "corporate",
      title: "NimantranAI Corporate",
      subtitle: "Conferences, summits & launches",
      description:
        "Invite delegates and VIP speakers, track session-level attendance, issue scannable QR entry passes, and export post-event reports.",
      functions: ["Keynote", "Breakout Sessions", "Networking Dinner", "VIP Lounge", "Award Night"],
    },
    {
      id: "spiritual",
      title: "NimantranAI Spiritual",
      subtitle: "Katha, satsang & religious gatherings",
      description:
        "Coordinate large devotee lists across multi-day programmes with clear daily schedules, venue map links, and morning attendance confirmations.",
      functions: ["Morning Satsang", "Katha Session", "Prasad & Bhandara", "Evening Aarti", "Closing Ceremony"],
    },
  ],
  features: [
    {
      title: "Invitations & Personalized Cards",
      description: "Use our built-in Royal Ivory & Gold invitation card or upload your own artwork with English and Hindi support.",
      status: "Available" as const,
    },
    {
      title: "Official WhatsApp Delivery",
      description: "Send approved WhatsApp Cloud API templates with real-time sent, delivered, read, and opt-out tracking.",
      status: "Available" as const,
    },
    {
      title: "Function-Wise RSVP",
      description: "Guests confirm each function separately (e.g. Mehendi, Haldi, Jaimala, Reception) along with adult and child counts.",
      status: "Available" as const,
    },
    {
      title: "Automated Reminders & Daily Checks",
      description: "Schedule pending-RSVP follow-ups and morning-of-function attendance checks in the event's local time zone.",
      status: "Available" as const,
    },
    {
      title: "Guest Self-Service Page",
      description: "Mobile-friendly secure link with no app install or login required — includes schedule, map links, and bilingual support.",
      status: "Available" as const,
    },
    {
      title: "Accommodation & Transport Requests",
      description: "Capture room and pickup requests inside the RSVP flow and manage assignments from requested to confirmed.",
      status: "Available" as const,
    },
    {
      title: "QR Guest Passes & Check-In",
      description: "Issue HMAC-signed digital passes and scan them at venue gates using any mobile browser.",
      status: "Available" as const,
    },
    {
      title: "Organizer Dashboard & Reports",
      description: "Live function-wise attendance counts, delivery funnels, and one-click CSV/Excel exports.",
      status: "Available" as const,
    },
    {
      title: "AI Personalized Video Invitations",
      description: "Host-recorded base video paired with AI voice-cloned guest greetings.",
      status: "Coming soon" as const,
    },
    {
      title: "Automated Voice Confirmation Calls",
      description: "Outbound Hindi/English automated calls for guests who have not confirmed on WhatsApp.",
      status: "Coming soon" as const,
    },
  ],
  sampleCard: {
    mantra: "|| Shree Ganeshaya Namah ||",
    familyLine: "With the blessings of our parents & elders, we joyfully invite you to",
    couple: "Aarav & Meera",
    day: "SUNDAY",
    date: "20 DECEMBER 2026",
    events: [
      { name: "Wedding Ceremony", time: "10:00 AM Onwards" },
      { name: "Reception & Dinner", time: "7:30 PM Onwards" },
    ],
    venueName: "The Royal Lotus Banquets",
    venueAddress: "Sector 62, Noida, Uttar Pradesh",
    footer: "Your presence and blessings are the only gift we seek.",
  },
  plans: [
    {
      id: "wedding-free",
      name: "Wedding Free",
      badge: "Starter",
      priceLabel: "₹0",
      billingNote: "15 days validity · No card required",
      guestLimit: "Up to 50 guest contacts",
      eventDays: "1 main function",
      description: "Experience digital invitations, venue maps, and basic RSVP.",
      features: [
        "Built-in Royal Ivory & Gold Card",
        "Event information & Google Maps link",
        "Hindi & English bilingual support",
        "Basic RSVP & guest dashboard",
      ],
    },
    {
      id: "wedding-smart",
      name: "Wedding Smart",
      badge: "Most Popular",
      priceLabel: "₹1,999",
      billingNote: "One-time · 60 days validity · Excl. GST",
      guestLimit: "Up to 300 guest contacts · 600 WhatsApp credits",
      eventDays: "Up to 5 wedding functions",
      description: "Built for multi-function Indian weddings with family access and automated reminders.",
      highlighted: true,
      features: [
        "Personalized WhatsApp invitations",
        "Function-wise & family-wise RSVP",
        "Automated RSVP & event reminders",
        "Bride & groom family logins + Excel export",
      ],
    },
    {
      id: "wedding-royal",
      name: "Wedding Royal",
      badge: "Full Concierge",
      priceLabel: "₹5,999",
      billingNote: "One-time · 120 days validity · Excl. GST",
      guestLimit: "Up to 1,000 guest contacts · 2,500 WhatsApp credits",
      eventDays: "Unlimited wedding functions",
      description: "Complete hospitality, QR gate check-in, live attendance, and assisted setup.",
      features: [
        "Everything in Smart & Premium",
        "QR guest passes & mobile gate check-in",
        "Accommodation & transport coordination",
        "Assisted setup & priority support",
      ],
    },
  ] satisfies PlanItem[],
  faqs: [
    {
      question: "Do guests need to install an app or create an account?",
      answer:
        "No. Guests receive a secure, mobile-friendly link on WhatsApp and can view the invitation, schedule, Google Maps location, and submit their RSVP without any login or app download.",
    },
    {
      question: "Can guests select which specific functions they will attend?",
      answer:
        "Yes. For multi-function events like Mehendi, Haldi, Jaimala, and Reception, guests can confirm or decline each function individually along with adult and children counts.",
    },
    {
      question: "Does NimantranAI use the official WhatsApp Business API?",
      answer:
        "Yes. NimantranAI integrates only with the official Meta WhatsApp Business Cloud API using approved templates, webhook delivery tracking, and automatic opt-out compliance.",
    },
    {
      question: "Can we use our own invitation card image?",
      answer:
        "Yes. You can use our built-in Royal Ivory & Gold invitation card by default, or upload your own custom image or video artwork.",
    },
    {
      question: "How do accommodation and transportation requests work?",
      answer:
        "During RSVP, guests can indicate whether they need a room or pickup. Organizers can review all requests in one list and update each arrangement from requested to assigned and confirmed.",
    },
    {
      question: "Are AI personalized videos and voice confirmation calls available now?",
      answer:
        "Both AI personalized invitation videos and automated voice confirmation calls are marked Coming soon and will be rolled out as optional add-ons.",
    },
  ] satisfies FaqItem[],
  contact: {
    email: "support@aamantra.in",
    phone: "+91 93193 12671",
    address: "Bizwoke Nova, India",
    hours: "Mon–Sat, 10:00 AM – 7:00 PM IST",
  },
  legal: {
    privacyTitle: "Privacy Policy",
    privacyUpdated: "Last updated: December 2026",
    privacySections: [
      {
        heading: "1. Information We Collect",
        body: "We collect organizer account details, event schedules, and guest contact information uploaded by event organizers strictly for invitation delivery and RSVP coordination.",
      },
      {
        heading: "2. How Guest Data Is Used",
        body: "Guest names, phone numbers, and RSVP responses are isolated per organization and used solely to deliver event invitations, reminders, and logistics coordination requested by the event organizer.",
      },
      {
        heading: "3. Consent, Opt-Out & Retention",
        body: "Guests may opt out of WhatsApp messages at any time by replying STOP. Organizers retain full control to export or remove event data.",
      },
    ],
    termsTitle: "Terms of Service",
    termsUpdated: "Last updated: December 2026",
    termsSections: [
      {
        heading: "1. Acceptance of Terms",
        body: "By creating an account on NimantranAI by Bizwoke Nova, you agree to these Terms of Service for event invitation and guest communication management.",
      },
      {
        heading: "2. Acceptable Messaging Use",
        body: "Organizers must only upload guest lists for which they have valid consent to send event invitations and reminders via the official WhatsApp Business Platform.",
      },
      {
        heading: "3. Plans & Subscriptions",
        body: "Guest contact allowances, WhatsApp credit balances, and validity periods are governed by the package version active at the time of purchase.",
      },
    ],
  },
};
