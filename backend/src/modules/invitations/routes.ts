import { Router } from "express";
import multer from "multer";
import { requirePermission } from "../../middleware/rbac";
import * as controller from "./controller";
import { MAX_ARTWORK_BYTES } from "./service";

const artworkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ARTWORK_BYTES, files: 1, fields: 5 },
});

/** Mounted behind authenticate + resolveTenant. */
export const invitationsRouter = Router();

invitationsRouter.get("/system-templates", requirePermission("campaigns:view"), controller.listSystemTemplates);
invitationsRouter.post("/system-templates/preview", requirePermission("campaigns:view"), controller.previewSystemTemplate);
invitationsRouter.patch("/event-card/:eventId", requirePermission("campaigns:create"), controller.saveEventCard);
invitationsRouter.post("/artwork", requirePermission("campaigns:create"), artworkUpload.single("file"), controller.uploadArtwork);
invitationsRouter.get("/templates", requirePermission("campaigns:view"), controller.listTemplates);
invitationsRouter.post("/templates", requirePermission("campaigns:create"), controller.createTemplate);
invitationsRouter.post("/preview", requirePermission("campaigns:view"), controller.preview);
invitationsRouter.post("/generate", requirePermission("campaigns:create"), controller.generate);
invitationsRouter.get("/assets", requirePermission("campaigns:view"), controller.listAssets);
invitationsRouter.get("/files/:fileId", requirePermission("campaigns:view"), controller.getAssetFile);
invitationsRouter.post("/personalized-video/preview", requirePermission("campaigns:create"), controller.previewPersonalizedVideo);
invitationsRouter.post("/personalized-video/render", requirePermission("campaigns:create"), controller.renderPersonalizedVideo);
