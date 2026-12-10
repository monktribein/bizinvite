/**
 * Central editable content file for the Aamantra™ public website.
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

export const SITE_CONTENT = {
  brand: {
    name: "Aamantra™",
    tagline: "Royal Digital Invitations & Event Guest Concierge",
    company: "Bizwoke Nova™",
    copyright: "© 2026 Aamantra™ by Bizwoke Nova™. All rights reserved.",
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
      title: "Aamantra Wedding",
      subtitle: "Multi-function family celebrations",
      description:
        "Manage multi-day celebrations with per-function guest lists, companion counts, rooming lists, and airport/station pickup coordination.",
      functions: ["Mehendi", "Haldi", "Sangeet", "Jaimala", "Wedding Ceremony", "Reception"],
    },
    {
      id: "corporate",
      title: "Aamantra Corporate",
      subtitle: "Conferences, summits & launches",
      description:
        "Invite delegates and VIP speakers, track session-level attendance, issue scannable QR entry passes, and export post-event reports.",
      functions: ["Keynote", "Breakout Sessions", "Networking Dinner", "VIP Lounge", "Award Night"],
    },
    {
      id: "spiritual",
      title: "Aamantra Spiritual",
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
      id: "demo-starter",
      name: "[PLACEHOLDER] Demo Starter",
      badge: "Placeholder",
      priceLabel: "[PLACEHOLDER] ₹0 / event",
      billingNote: "Sample limits for initial evaluation",
      guestLimit: "Up to 100 guests [PLACEHOLDER]",
      eventDays: "Up to 2 event days [PLACEHOLDER]",
      description: "Ideal for testing the core invitation and RSVP workflow.",
      features: [
        "Built-in Royal Invitation Card",
        "Function-wise RSVP & guest self-service page",
        "Official WhatsApp template delivery",
        "QR guest passes & mobile check-in",
      ],
    },
    {
      id: "royal-wedding",
      name: "[PLACEHOLDER] Royal Celebration",
      badge: "Popular Placeholder",
      priceLabel: "[PLACEHOLDER] ₹X,XXX / event",
      billingNote: "Pricing not final — placeholder only",
      guestLimit: "Up to 500 guests [PLACEHOLDER]",
      eventDays: "Up to 5 event days [PLACEHOLDER]",
      description: "Built for multi-function weddings and hospitality coordination.",
      highlighted: true,
      features: [
        "Everything in Demo Starter",
        "Accommodation & transport request tracking",
        "Morning-of-function daily attendance checks",
        "CSV/Excel reports & multi-staff roles",
      ],
    },
    {
      id: "enterprise",
      name: "[PLACEHOLDER] Enterprise & Spiritual",
      badge: "Placeholder",
      priceLabel: "[PLACEHOLDER] Custom",
      billingNote: "Pricing not final — placeholder only",
      guestLimit: "1,000+ guests [PLACEHOLDER]",
      eventDays: "Multi-day / Multi-event [PLACEHOLDER]",
      description: "For large-scale corporate conferences, agencies, and spiritual gatherings.",
      features: [
        "Everything in Royal Celebration",
        "Multi-event organization workspace",
        "Dedicated onboarding & priority support",
        "AI Video & Voice Calls (Coming soon)",
      ],
    },
  ] satisfies PlanItem[],
  faqs: [
    {
      question: "[PLACEHOLDER] Do guests need to install an app or create an account?",
      answer:
        "No. Guests receive a secure, mobile-friendly link on WhatsApp and can view the invitation, schedule, Google Maps location, and submit their RSVP without any login or app download.",
    },
    {
      question: "[PLACEHOLDER] Can guests select which specific functions they will attend?",
      answer:
        "Yes. For multi-function events like Mehendi, Haldi, Jaimala, and Reception, guests can confirm or decline each function individually along with adult and children counts.",
    },
    {
      question: "[PLACEHOLDER] Does Aamantra use the official WhatsApp Business API?",
      answer:
        "Yes. Aamantra integrates only with the official Meta WhatsApp Business Cloud API using approved templates, webhook delivery tracking, and automatic opt-out compliance.",
    },
    {
      question: "[PLACEHOLDER] Can we use our own invitation card image?",
      answer:
        "Yes. You can use our built-in Royal Ivory & Gold invitation card by default, or upload your own custom image or video artwork.",
    },
    {
      question: "[PLACEHOLDER] How do accommodation and transportation requests work?",
      answer:
        "During RSVP, guests can indicate whether they need a room or pickup. Organizers can review all requests in one list and update each arrangement from requested to assigned and confirmed.",
    },
    {
      question: "[PLACEHOLDER] Are AI personalized videos and voice confirmation calls available now?",
      answer:
        "Both AI personalized invitation videos and automated voice confirmation calls are marked Coming soon and will be rolled out as optional add-ons.",
    },
  ] satisfies FaqItem[],
  contact: {
    email: "[PLACEHOLDER] hello@aamantra.example",
    phone: "[PLACEHOLDER] +91 98XXX XXXXX",
    address: "[PLACEHOLDER] Bizwoke Nova™, India",
    hours: "[PLACEHOLDER] Mon–Sat, 10:00 AM – 7:00 PM IST",
  },
  legal: {
    privacyTitle: "Privacy Policy [PLACEHOLDER]",
    privacyUpdated: "Last updated: [PLACEHOLDER DATE]",
    privacySections: [
      {
        heading: "1. Information We Collect [PLACEHOLDER]",
        body: "This is placeholder privacy policy text for Aamantra™ by Bizwoke Nova™. Before launch, replace this section with your legal counsel's approved description of organizer account data, guest contact details, RSVP records, and communication logs.",
      },
      {
        heading: "2. How Guest Data Is Used [PLACEHOLDER]",
        body: "Guest names, phone numbers, and RSVP responses are isolated per organization and used solely to deliver event invitations, reminders, and logistics coordination requested by the event organizer.",
      },
      {
        heading: "3. Consent, Opt-Out & Retention [PLACEHOLDER]",
        body: "Guests may opt out of WhatsApp messages at any time by replying STOP. Replace this placeholder with your formal data retention and deletion schedule.",
      },
    ],
    termsTitle: "Terms of Service [PLACEHOLDER]",
    termsUpdated: "Last updated: [PLACEHOLDER DATE]",
    termsSections: [
      {
        heading: "1. Acceptance of Terms [PLACEHOLDER]",
        body: "This is placeholder Terms of Service text for Aamantra™ by Bizwoke Nova™. Replace with your finalized commercial terms before onboarding paying customers.",
      },
      {
        heading: "2. Acceptable Messaging Use [PLACEHOLDER]",
        body: "Organizers must only upload guest lists for which they have valid consent to send event invitations and reminders via the official WhatsApp Business Platform.",
      },
      {
        heading: "3. Plans & Subscriptions [PLACEHOLDER]",
        body: "Placeholder plans, guest limits, and event day caps are subject to your active subscription agreement.",
      },
    ],
  },
};
