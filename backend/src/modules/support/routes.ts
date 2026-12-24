import { Router } from "express";
import { requirePlatformAdmin } from "../../middleware/rbac";
import { resolveTenant } from "../../middleware/tenant";
import * as supportController from "./controller";

export const supportRouter = Router();

// Problem suggestions catalog (any authenticated user)
supportRouter.get("/suggestions", supportController.getSuggestions);

// Organizer endpoints (tenant-scoped)
supportRouter.get("/plan-status", resolveTenant, supportController.getOrganizerPlanSummary);
supportRouter.get("/tickets", resolveTenant, supportController.listOrganizerTickets);
supportRouter.post("/tickets", resolveTenant, supportController.createTicket);

// Support staff endpoints (PLATFORM_SUPPORT or PLATFORM_SUPER_ADMIN)
supportRouter.get("/assigned/tickets", supportController.listAssignedTickets);

// Platform Super Admin endpoints
supportRouter.get("/admin/tickets", requirePlatformAdmin, supportController.listAdminTickets);
supportRouter.get("/admin/staff", requirePlatformAdmin, supportController.listSupportStaff);
supportRouter.post("/admin/staff", requirePlatformAdmin, supportController.createSupportStaff);
supportRouter.patch("/admin/tickets/:id/assign", requirePlatformAdmin, supportController.assignTicket);
supportRouter.get("/admin/insights", requirePlatformAdmin, supportController.getAdminInsights);

// Shared ticket status & 7-day chat endpoints (service enforces org/admin/assigned-support access)
supportRouter.patch("/tickets/:id/status", supportController.updateTicketStatus);
supportRouter.get("/tickets/:id/messages", supportController.getTicketMessages);
supportRouter.post("/tickets/:id/messages", supportController.addTicketMessage);
