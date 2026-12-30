/**
 * Idempotently seeds all 7 RBAC role accounts, a demo organization ("Aamantra Royal Weddings"),
 * and a sample multi-function Wedding event so every dashboard role can be tested immediately.
 *
 *   npm run seed:roles
 */
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import type { Role } from "../src/common/constants/roles";
import { hashPassword } from "../src/modules/auth/password";
import { ensureDemoPlan, ensureSubscription } from "../src/modules/billing/service";
import { Event } from "../src/modules/events/model";
import { EventGuest, Guest } from "../src/modules/guests/model";
import { Organization } from "../src/modules/organizations/model";
import { EventSession } from "../src/modules/sessions/model";
import { Template } from "../src/modules/templates/model";
import { Membership, User } from "../src/modules/users/model";

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Aamantra@2026";
const ORG_NAME = "Aamantra Royal Weddings";
const ORG_SLUG = "aamantra-royal-weddings";

const ROLE_ACCOUNTS: Array<{ email: string; name: string; role: Role }> = [
  { email: "superadmin@aamantra.in", name: "Platform Super Admin", role: "PLATFORM_SUPER_ADMIN" },
  { email: "owner@aamantra.in", name: "Wedding Agency Owner", role: "ORGANIZATION_OWNER" },
  { email: "admin@aamantra.in", name: "Lead Wedding Planner", role: "EVENT_ADMINISTRATOR" },
  { email: "guests@aamantra.in", name: "Hospitality & Guest Manager", role: "GUEST_MANAGER" },
  { email: "comms@aamantra.in", name: "WhatsApp & Reminder Lead", role: "COMMUNICATION_MANAGER" },
  { email: "checkin@aamantra.in", name: "Gate Check-in Executive", role: "CHECK_IN_EXECUTIVE" },
  { email: "viewer@aamantra.in", name: "Family Viewer (Read Only)", role: "READ_ONLY_VIEWER" },
];

async function main() {
  await connectDatabase();
  const demoPlan = await ensureDemoPlan();
  console.log(`Ensured demo plan "${demoPlan.name}" (${demoPlan.maxGuests} guests, ${demoPlan.maxEventDays} event days)`);

  let org = await Organization.findOne({ slug: ORG_SLUG });
  if (!org) {
    org = await Organization.create({ name: ORG_NAME, slug: ORG_SLUG, plan: "enterprise", status: "active" });
    console.log(`Created organization "${ORG_NAME}" (${org.id})`);
  } else {
    console.log(`Using existing organization "${org.name}" (${org.id})`);
  }
  await ensureSubscription(org.id);

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  for (const acc of ROLE_ACCOUNTS) {
    let user = await User.findOne({ email: acc.email });
    if (!user) {
      user = await User.create({
        email: acc.email,
        name: acc.name,
        passwordHash,
        status: "active",
        defaultOrganizationId: org._id,
        ...(acc.role === "PLATFORM_SUPER_ADMIN" ? { platformRole: "PLATFORM_SUPER_ADMIN" } : {}),
      });
      console.log(`Created user ${acc.email} (${acc.role})`);
    } else {
      console.log(`User ${acc.email} already exists`);
    }

    if (acc.role !== "PLATFORM_SUPER_ADMIN") {
      const existingMembership = await Membership.findOne({ organizationId: org._id, userId: user._id });
      if (!existingMembership) {
        await Membership.create({
          organizationId: org._id,
          userId: user._id,
          role: acc.role,
          status: "active",
        });
        console.log(`  → Added membership as ${acc.role}`);
      }
    }
  }

  // Seed a sample Wedding event + 4 functions if the org has no events yet
  const existingEvents = await Event.countDocuments({ organizationId: org._id });
  if (existingEvents === 0) {
    const start = new Date("2027-01-10T05:30:00.000Z");
    const end = new Date("2027-01-13T18:00:00.000Z");
    const rsvpDeadline = new Date("2027-01-05T18:29:00.000Z");

    const event = await Event.create({
      organizationId: org._id,
      name: "Yugam & Navya Vivah",
      category: "wedding",
      status: "active",
      description: "Three-day royal wedding celebration in Udaipur.",
      startDate: start,
      endDate: end,
      rsvpDeadline,
      timezone: "Asia/Kolkata",
      venue: {
        name: "Taj Aravali Resort & Spa",
        address: "Kodiyat Road",
        city: "Udaipur",
        googleMapsUrl: "https://maps.google.com/?q=Taj+Aravali+Udaipur",
      },
      hosts: [{ name: "Sharma & Kapoor Family", relationship: "Parents", phone: "+919820000000" }],
      languages: ["English", "Hindi"],
      rsvpConfig: {
        collectCompanionCount: true,
        collectSessionSelection: true,
        collectDietary: true,
        collectAccommodation: true,
        collectTransport: true,
        collectArrivalDetails: true,
        collectSpecialRequests: true,
      },
    });

    const sessions = await EventSession.insertMany([
      {
        organizationId: org._id,
        eventId: event._id,
        name: "Mehendi",
        startTime: new Date("2027-01-10T05:30:00.000Z"),
        endTime: new Date("2027-01-10T09:30:00.000Z"),
        venueName: "Courtyard Lawn",
        status: "scheduled",
      },
      {
        organizationId: org._id,
        eventId: event._id,
        name: "Haldi",
        startTime: new Date("2027-01-11T04:30:00.000Z"),
        endTime: new Date("2027-01-11T08:00:00.000Z"),
        venueName: "Poolside Deck",
        status: "scheduled",
      },
      {
        organizationId: org._id,
        eventId: event._id,
        name: "Jaimala",
        startTime: new Date("2027-01-12T13:30:00.000Z"),
        endTime: new Date("2027-01-12T17:30:00.000Z"),
        venueName: "Grand Mandap",
        status: "scheduled",
      },
      {
        organizationId: org._id,
        eventId: event._id,
        name: "Reception",
        startTime: new Date("2027-01-13T14:30:00.000Z"),
        endTime: new Date("2027-01-13T18:00:00.000Z"),
        venueName: "Darbar Hall",
        status: "scheduled",
      },
    ]);

    const sampleGuests = [
      { name: "Rajeev Kumar", mobile: "+919811100001", category: "Family", isVip: true, allowedCompanions: 3 },
      { name: "Priya Mehta", mobile: "+919811100002", category: "VIP", isVip: true, allowedCompanions: 2 },
      { name: "Anil Verma", mobile: "+919811100003", category: "Friend", isVip: false, allowedCompanions: 1 },
    ];

    for (const sg of sampleGuests) {
      let contact = await Guest.findOne({ organizationId: org._id, mobile: sg.mobile });
      if (!contact) {
        contact = await Guest.create({ organizationId: org._id, ...sg, consentSource: "manual_entry" });
      }
      await EventGuest.create({
        organizationId: org._id,
        eventId: event._id,
        guestId: contact._id,
        name: contact.name,
        mobile: contact.mobile,
        category: contact.category,
        isVip: contact.isVip,
        allowedCompanions: sg.allowedCompanions,
        invitedSessionIds: sessions.map((s) => s._id),
      });
    }
    console.log(`Seeded sample wedding "${event.name}" with 4 functions and 3 guests.`);
  }

  // Seed a default sendable local template so the Invitations modal is ready out-of-the-box
  const existingTemplates = await Template.countDocuments({ organizationId: org._id });
  if (existingTemplates === 0) {
    await Template.create({
      organizationId: org._id,
      name: "wedding_invitation_v1",
      language: "en",
      category: "MARKETING",
      approvalStatus: "APPROVED",
      source: "local",
      headerType: "TEXT",
      headerContent: "NimantranAI Invitation",
      body: "Namaste {{1}}! You are cordially invited to {{2}} on {{3}} at {{4}}. Please confirm your RSVP.",
      footerText: "NimantranAI Event Concierge",
      variables: ["guest_name", "event_name", "event_date", "venue"],
      variableMappings: [
        { position: 1, field: "guest_name" },
        { position: 2, field: "event_name" },
        { position: 3, field: "event_date" },
        { position: 4, field: "venue" },
      ],
    });
    console.log(`Seeded default invitation template "wedding_invitation_v1".`);
  }

  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
