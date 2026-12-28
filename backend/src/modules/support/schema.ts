import { z } from "zod";
import { objectIdSchema } from "../../common/validators/common";

export const createTicketSchema = z.object({
  category: z.string().trim().min(1).max(80),
  suggestionId: z.string().trim().max(80).nullish().transform((v) => v ?? undefined),
  subject: z.string().trim().min(3, "Subject must be at least 3 characters").max(200),
  description: z.string().trim().min(3, "Please describe the issue (min 3 characters)").max(4000),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
});

export const assignTicketSchema = z.object({
  assignedToUserId: objectIdSchema,
});

export const updateTicketStatusSchema = z.object({
  status: z.enum(["open", "assigned", "in_progress", "resolved", "closed"]),
});

export const createMessageSchema = z.object({
  body: z.string().trim().min(1, "Message cannot be empty").max(4000),
});

export const createSupportStaffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});
