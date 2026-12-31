import { Router } from "express";
import multer from "multer";
import { requirePermission } from "../../middleware/rbac";
import * as controller from "./controller";
import { MEDIA_LIMITS } from "../campaigns/media";

const cardUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MEDIA_LIMITS.image.maxBytes, files: 1, fields: 2 } });

/** Mounted behind authenticate + resolveTenant. */
export const sessionsRouter = Router();

sessionsRouter.get("/", requirePermission("events:view"), controller.list);
sessionsRouter.post("/", requirePermission("events:edit"), controller.create);
sessionsRouter.patch("/:id", requirePermission("events:edit"), controller.update);
sessionsRouter.delete("/:id", requirePermission("events:edit"), controller.remove);
sessionsRouter.get("/:id/card", requirePermission("events:view"), controller.getCard);
sessionsRouter.post("/:id/card", requirePermission("events:edit"), cardUpload.single("file"), controller.uploadCard);
sessionsRouter.delete("/:id/card", requirePermission("events:edit"), controller.removeCard);
