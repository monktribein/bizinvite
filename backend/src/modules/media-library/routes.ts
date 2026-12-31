import { Request, Response, Router } from "express";
import multer from "multer";
import { z } from "zod";
import { Errors } from "../../common/errors/app-error";
import { actorFromRequest } from "../../common/utils/context";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema, parseId } from "../../common/validators/common";
import { requirePermission } from "../../middleware/rbac";
import * as service from "./service";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: service.MAX_LIBRARY_UPLOAD_BYTES, files: 1, fields: 5 } });
const cuesSchema = z.array(z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string().trim().max(200) })).max(300);

/** Mounted behind authenticate + resolveTenant. Files are previewed through /campaigns/media/:mediaId. */
export const mediaLibraryRouter = Router();

mediaLibraryRouter.get("/", requirePermission("campaigns:view"), async (req: Request, res: Response) => {
  const { eventId } = z.object({ eventId: objectIdSchema }).parse(req.query);
  sendSuccess(req, res, await service.listMedia(req.tenant!.organizationId, eventId));
});

mediaLibraryRouter.post("/", requirePermission("campaigns:create"), upload.single("file"), async (req: Request, res: Response) => {
  if (!req.file) throw Errors.validation("Choose a file", { file: ["File is required"] });
  const body = z.object({ eventId: objectIdSchema, title: z.string().trim().max(120).optional() }).parse(req.body);
  sendSuccess(req, res, await service.addMedia(actorFromRequest(req), body, req.file), { status: 201, message: "Saved to the library" });
});

mediaLibraryRouter.post("/:id/subtitles/generate", requirePermission("campaigns:create"), async (req: Request, res: Response) => {
  const { language } = z.object({ language: z.enum(["en", "hi"]).optional() }).parse(req.body ?? {});
  sendSuccess(req, res, await service.generateSubtitles(actorFromRequest(req), parseId(req.params.id, "Media"), language), { message: "Subtitles added" });
});

mediaLibraryRouter.put("/:id/subtitles", requirePermission("campaigns:create"), async (req: Request, res: Response) => {
  const { cues } = z.object({ cues: cuesSchema }).parse(req.body);
  sendSuccess(req, res, await service.saveSubtitles(actorFromRequest(req), parseId(req.params.id, "Media"), cues), { message: "Subtitles saved" });
});

mediaLibraryRouter.put("/:id/functions", requirePermission("events:edit"), async (req: Request, res: Response) => {
  const { sessionIds } = z.object({ sessionIds: z.array(objectIdSchema).max(30) }).parse(req.body);
  sendSuccess(req, res, await service.assignToFunctions(actorFromRequest(req), parseId(req.params.id, "Media"), sessionIds), { message: "Functions saved" });
});

mediaLibraryRouter.delete("/:id", requirePermission("campaigns:create"), async (req: Request, res: Response) => {
  sendSuccess(req, res, await service.deleteMedia(actorFromRequest(req), parseId(req.params.id, "Media")), { message: "Deleted" });
});
