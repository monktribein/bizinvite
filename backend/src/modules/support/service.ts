import crypto from "node:crypto";
import { Errors } from "../../common/errors/app-error";
import { env } from "../../config/env";
import { hashPassword } from "../auth/password";
type AuthContext = NonNullable<Express.Request["auth"]>;
import { Subscription } from "../billing/model";
import { getEntitlements } from "../billing/entitlements.service";
import { User } from "../users/model";
import { computeChatExpiryDate, SupportMessage, SupportTicket, SupportTicketDoc } from "./model";
import { isValidSupportCategory, SUPPORT_CATEGORIES, SUPPORT_CHAT_RETENTION_DAYS } from "./suggestions";

function generateTicketNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `TKT-${datePart}-${randPart}`;
}

function canAccessTicket(auth: AuthContext, ticket: SupportTicketDoc): boolean {
  if (auth.isPlatformAdmin) return true;
  if (auth.role === "PLATFORM_SUPPORT") {
    return Boolean(ticket.assignedToUserId && String(ticket.assignedToUserId) === auth.userId);
  }
  return Boolean(auth.organizationId && String(ticket.organizationId) === auth.organizationId);
}

function resolveSenderRole(auth: AuthContext): "organizer" | "admin" | "support" {
  if (auth.isPlatformAdmin) return "admin";
  if (auth.role === "PLATFORM_SUPPORT") return "support";
  return "organizer";
}

export async function getSuggestions() {
  return {
    retentionDays: SUPPORT_CHAT_RETENTION_DAYS,
    categories: SUPPORT_CATEGORIES,
  };
}

export async function getOrganizerPlanSummary(organizationId: string) {
  const [entitlements, sub] = await Promise.all([
    getEntitlements(organizationId),
    Subscription.findOne({ organizationId }).lean(),
  ]);
  return {
    hasActivePlan: Boolean(entitlements.isActive),
    status: entitlements.status,
    planName: entitlements.planName ?? (sub?.plan ? `${sub.plan.toUpperCase()} Plan` : "Active Plan"),
    packageCode: entitlements.packageCode ?? sub?.plan ?? null,
    retentionDays: SUPPORT_CHAT_RETENTION_DAYS,
  };
}

export async function createTicket(
  auth: AuthContext,
  input: {
    category: string;
    suggestionId?: string;
    subject: string;
    description: string;
    priority?: "low" | "medium" | "high" | "urgent";
  }
) {
  if (!auth.organizationId) throw Errors.tenantRequired();
  if (!isValidSupportCategory(input.category)) {
    throw Errors.validation("Invalid support category", { category: ["Choose a valid problem category"] });
  }

  const [entitlements, sub] = await Promise.all([
    getEntitlements(auth.organizationId),
    Subscription.findOne({ organizationId: auth.organizationId }).lean(),
  ]);
  const canRaise = entitlements.isActive || input.category === "billing_credits" || env.NODE_ENV !== "production";
  if (!canRaise) {
    throw Errors.forbidden("An active plan is required to raise a feature support ticket. You can still raise a Billing & Credits ticket.");
  }

  const now = new Date();
  const chatExpiresAt = computeChatExpiryDate(now);

  const ticket = await SupportTicket.create({
    ticketNumber: generateTicketNumber(),
    organizationId: auth.organizationId,
    createdByUserId: auth.userId,
    createdByName: auth.name,
    createdByEmail: auth.email,
    subscriptionId: sub?._id,
    packageCode: entitlements.packageCode ?? sub?.plan ?? undefined,
    packageName: entitlements.planName ?? (sub?.plan ? `${sub.plan.toUpperCase()} Plan` : undefined),
    category: input.category,
    suggestionId: input.suggestionId,
    subject: input.subject,
    description: input.description,
    priority: input.priority ?? "medium",
    status: "open",
    chatExpiresAt,
    lastMessageAt: now,
    messageCount: 1,
  });

  // Seed the initial ticket description as the first message in the 7-day chat thread.
  await SupportMessage.create({
    ticketId: ticket._id,
    organizationId: auth.organizationId,
    senderUserId: auth.userId,
    senderName: auth.name,
    senderRole: "organizer",
    body: input.description,
    expiresAt: chatExpiresAt,
  });

  return ticket;
}

export async function listOrganizerTickets(organizationId: string) {
  return SupportTicket.find({ organizationId }).sort({ createdAt: -1 }).limit(100).lean();
}

export async function listAssignedSupportTickets(userId: string) {
  return SupportTicket.find({ assignedToUserId: userId }).sort({ updatedAt: -1 }).limit(100).lean();
}

export async function listAdminTickets(filters: { status?: string; category?: string; assignedToUserId?: string }) {
  const query: Record<string, unknown> = {};
  if (filters.status) query.status = filters.status;
  if (filters.category) query.category = filters.category;
  if (filters.assignedToUserId === "unassigned") {
    query.assignedToUserId = { $exists: false };
  } else if (filters.assignedToUserId) {
    query.assignedToUserId = filters.assignedToUserId;
  }
  return SupportTicket.find(query).sort({ createdAt: -1 }).limit(200).lean();
}

export async function listSupportStaff() {
  return User.find({
    platformRole: { $in: ["PLATFORM_SUPPORT", "PLATFORM_SUPER_ADMIN"] },
    status: "active",
  })
    .select("name email platformRole status createdAt")
    .sort({ platformRole: 1, name: 1 })
    .lean();
}

export async function createSupportStaff(input: { name: string; email: string; password: string }) {
  const existing = await User.findOne({ email: input.email.toLowerCase() }).lean();
  if (existing) {
    throw Errors.conflict("A user with this email already exists");
  }
  const passwordHash = await hashPassword(input.password);
  const user = await User.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash,
    status: "active",
    platformRole: "PLATFORM_SUPPORT",
  });
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    platformRole: user.platformRole,
    status: user.status,
  };
}

export async function assignTicket(adminAuth: AuthContext, ticketId: string, assignedToUserId: string) {
  const [ticket, assignee] = await Promise.all([
    SupportTicket.findById(ticketId),
    User.findById(assignedToUserId).lean(),
  ]);
  if (!ticket) throw Errors.notFound("Support ticket");
  if (!assignee || assignee.status !== "active" || !assignee.platformRole) {
    throw Errors.validation("Assignee must be an active platform support user or admin", {
      assignedToUserId: ["Invalid support staff user"],
    });
  }

  ticket.set({
    assignedToUserId: assignee._id,
    assignedToName: assignee.name,
    assignedByUserId: adminAuth.userId,
    assignedAt: new Date(),
    status: ticket.status === "open" ? "assigned" : ticket.status,
  });
  await ticket.save();
  return ticket;
}

export async function updateTicketStatus(
  auth: AuthContext,
  ticketId: string,
  status: "open" | "assigned" | "in_progress" | "resolved" | "closed"
) {
  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) throw Errors.notFound("Support ticket");
  if (!canAccessTicket(auth, ticket)) throw Errors.forbidden();

  // Organizers may only close their own resolved/open tickets; status progression is for admin/support.
  if (!auth.isPlatformAdmin && auth.role !== "PLATFORM_SUPPORT" && status !== "closed") {
    throw Errors.forbidden("Only support staff or admin can update ticket workflow status");
  }

  const now = new Date();
  const patch: Record<string, unknown> = { status };
  if (status === "resolved") patch.resolvedAt = now;
  if (status === "closed") patch.closedAt = now;
  ticket.set(patch);
  await ticket.save();
  return ticket;
}

export async function getTicketWithMessages(auth: AuthContext, ticketId: string) {
  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) throw Errors.notFound("Support ticket");
  if (!canAccessTicket(auth, ticket)) throw Errors.forbidden();

  const messages = await SupportMessage.find({ ticketId: ticket._id }).sort({ createdAt: 1 }).lean();
  const now = Date.now();
  const expiresAtMs = ticket.chatExpiresAt ? new Date(ticket.chatExpiresAt).getTime() : 0;
  const chatActive = expiresAtMs > now && ticket.status !== "closed";

  return {
    ticket: ticket.toJSON(),
    messages,
    chatActive,
    daysRemaining: chatActive ? Math.max(1, Math.ceil((expiresAtMs - now) / (24 * 60 * 60 * 1000))) : 0,
  };
}

export async function addTicketMessage(auth: AuthContext, ticketId: string, body: string) {
  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) throw Errors.notFound("Support ticket");
  if (!canAccessTicket(auth, ticket)) throw Errors.forbidden();

  const now = new Date();
  if (ticket.status === "closed") {
    throw Errors.conflict("This ticket is closed");
  }
  if (ticket.chatExpiresAt && ticket.chatExpiresAt.getTime() <= now.getTime()) {
    throw Errors.conflict(`The ${SUPPORT_CHAT_RETENTION_DAYS}-day support chat window for this ticket has expired`);
  }

  const senderRole = resolveSenderRole(auth);
  const message = await SupportMessage.create({
    ticketId: ticket._id,
    organizationId: ticket.organizationId,
    senderUserId: auth.userId,
    senderName: auth.name,
    senderRole,
    body,
    expiresAt: ticket.chatExpiresAt,
  });

  const nextStatus =
    (senderRole === "support" || senderRole === "admin") && (ticket.status === "open" || ticket.status === "assigned")
      ? "in_progress"
      : ticket.status;

  ticket.set({
    status: nextStatus,
    lastMessageAt: now,
    messageCount: (ticket.messageCount ?? 0) + 1,
  });
  await ticket.save();

  return { message, ticket: ticket.toJSON() };
}

export async function getAdminInsights() {
  const [byCategory, byStatus, topSuggestions] = await Promise.all([
    SupportTicket.aggregate([
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    SupportTicket.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    SupportTicket.aggregate([
      { $match: { suggestionId: { $exists: true, $ne: null } } },
      { $group: { _id: "$suggestionId", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
  ]);

  return {
    byCategory: byCategory.map((r) => ({ category: r._id as string, count: r.count as number })),
    byStatus: byStatus.map((r) => ({ status: r._id as string, count: r.count as number })),
    topSuggestions: topSuggestions.map((r) => ({ suggestionId: r._id as string, count: r.count as number })),
  };
}
