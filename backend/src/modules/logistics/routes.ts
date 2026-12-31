import { Router } from "express";
import multer from "multer";
import { requirePermission } from "../../middleware/rbac";
import * as controller from "./controller";
import { MEDIA_LIMITS } from "../campaigns/media";

const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MEDIA_LIMITS.image.maxBytes, files: 1, fields: 2 } });

/** Mounted behind authenticate + resolveTenant. */
export const logisticsRouter = Router();

logisticsRouter.get("/overview", requirePermission("rsvp:view"), controller.getOverview);
logisticsRouter.get("/drivers", requirePermission("rsvp:view"), controller.listDrivers);
logisticsRouter.post("/drivers", requirePermission("rsvp:update"), controller.createDriver);
logisticsRouter.post("/drivers/:id/photo", requirePermission("rsvp:update"), photoUpload.single("file"), controller.uploadDriverPhoto);

logisticsRouter.get("/trips", requirePermission("rsvp:view"), controller.listTrips);
logisticsRouter.post("/trips", requirePermission("rsvp:update"), controller.createTrip);
logisticsRouter.post("/trips/:id/notify", requirePermission("rsvp:update"), controller.resendDriverDetails);

logisticsRouter.get("/rooms", requirePermission("rsvp:view"), controller.listRooms);
logisticsRouter.post("/rooms", requirePermission("rsvp:update"), controller.createRoom);
logisticsRouter.post("/rooms/:id/allocate", requirePermission("rsvp:update"), controller.allocateRoom);
logisticsRouter.post("/rooms/auto-arrange", requirePermission("rsvp:update"), controller.autoArrangeRooms);
logisticsRouter.patch("/rooms/:id", requirePermission("rsvp:update"), controller.updateRoom);
logisticsRouter.post("/rooms/:id/notify", requirePermission("rsvp:update"), controller.sendRoomDetails);

logisticsRouter.post("/departure-prompts", requirePermission("campaigns:send"), controller.sendDeparturePrompts);
