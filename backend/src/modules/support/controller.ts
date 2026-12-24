import type { Request, Response } from "express";
import { Errors } from "../../common/errors/app-error";
import { sendSuccess } from "../../common/utils/response";
import {
  assignTicketSchema,
  createMessageSchema,
  createSupportStaffSchema,
  createTicketSchema,
  updateTicketStatusSchema,
} from "./schema";
import * as supportService from "./service";

export async function getSuggestions(req: Request, res: Response) {
  sendSuccess(req, res, await supportService.getSuggestions());
}

export async function getOrganizerPlanSummary(req: Request, res: Response) {
  sendSuccess(req, res, await supportService.getOrganizerPlanSummary(req.tenant!.organizationId));
}

export async function createTicket(req: Request, res: Response) {
  const input = createTicketSchema.parse(req.body);
  sendSuccess(req, res, await supportService.createTicket(req.auth!, input), { status: 201 });
}

export async function listOrganizerTickets(req: Request, res: Response) {
  sendSuccess(req, res, await supportService.listOrganizerTickets(req.tenant!.organizationId));
}

export async function listAssignedTickets(req: Request, res: Response) {
  if (!req.auth || (req.auth.role !== "PLATFORM_SUPPORT" && !req.auth.isPlatformAdmin)) {
    throw Errors.forbidden();
  }
  sendSuccess(req, res, await supportService.listAssignedSupportTickets(req.auth.userId));
}

export async function listAdminTickets(req: Request, res: Response) {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const assignedToUserId = typeof req.query.assignedToUserId === "string" ? req.query.assignedToUserId : undefined;
  sendSuccess(req, res, await supportService.listAdminTickets({ status, category, assignedToUserId }));
}

export async function listSupportStaff(req: Request, res: Response) {
  sendSuccess(req, res, await supportService.listSupportStaff());
}

export async function createSupportStaff(req: Request, res: Response) {
  const input = createSupportStaffSchema.parse(req.body);
  sendSuccess(req, res, await supportService.createSupportStaff(input), { status: 201 });
}

export async function assignTicket(req: Request, res: Response) {
  const { assignedToUserId } = assignTicketSchema.parse(req.body);
  sendSuccess(req, res, await supportService.assignTicket(req.auth!, String(req.params.id), assignedToUserId));
}

export async function updateTicketStatus(req: Request, res: Response) {
  const { status } = updateTicketStatusSchema.parse(req.body);
  sendSuccess(req, res, await supportService.updateTicketStatus(req.auth!, String(req.params.id), status));
}

export async function getTicketMessages(req: Request, res: Response) {
  sendSuccess(req, res, await supportService.getTicketWithMessages(req.auth!, String(req.params.id)));
}

export async function addTicketMessage(req: Request, res: Response) {
  const { body } = createMessageSchema.parse(req.body);
  sendSuccess(req, res, await supportService.addTicketMessage(req.auth!, String(req.params.id), body), { status: 201 });
}

export async function getAdminInsights(req: Request, res: Response) {
  sendSuccess(req, res, await supportService.getAdminInsights());
}
