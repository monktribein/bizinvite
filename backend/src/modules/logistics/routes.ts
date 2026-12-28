import { Router } from "express";
import { requirePermission } from "../../middleware/rbac";
import * as controller from "./controller";

/** Mounted behind authenticate + resolveTenant. */
export const logisticsRouter = Router();

logisticsRouter.get("/overview", requirePermission("rsvp:view"), controller.getOverview);
logisticsRouter.get("/drivers", requirePermission("rsvp:view"), controller.listDrivers);
logisticsRouter.post("/drivers", requirePermission("rsvp:update"), controller.createDriver);

logisticsRouter.get("/trips", requirePermission("rsvp:view"), controller.listTrips);
logisticsRouter.post("/trips", requirePermission("rsvp:update"), controller.createTrip);

logisticsRouter.get("/rooms", requirePermission("rsvp:view"), controller.listRooms);
logisticsRouter.post("/rooms", requirePermission("rsvp:update"), controller.createRoom);
logisticsRouter.post("/rooms/:id/allocate", requirePermission("rsvp:update"), controller.allocateRoom);
logisticsRouter.post("/rooms/auto-arrange", requirePermission("rsvp:update"), controller.autoArrangeRooms);

logisticsRouter.post("/departure-prompts", requirePermission("campaigns:send"), controller.sendDeparturePrompts);
