import { Errors } from "../../common/errors/app-error";
import type { ActorContext } from "../../common/utils/context";
import { recordAudit } from "../audit";
import { deleteCampaignMediaFile, MEDIA_LIMITS, readCampaignMediaBuffer, saveCampaignMedia } from "../campaigns/media";
import { Campaign } from "../campaigns/model";
import { findEventOrThrow } from "../events/service";
import type { Cue } from "../invitations/subtitles";
import { burnSubtitles, convertToWhatsAppVideo, isFfmpegAvailable, MAX_WHATSAPP_VIDEO_BYTES, transcribeVideo } from "../invitations/video.service";
import { EventSession } from "../sessions/model";
import { MediaAsset, MediaAssetDoc } from "./model";

export const MAX_LIBRARY_UPLOAD_BYTES = 60 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 120;

/** The file that is sent: the subtitled copy when there is one. */
const sendableFileId = (asset: MediaAssetDoc) => asset.captionedFileId ?? asset.fileId;

async function toDtos(organizationId: string, assets: MediaAssetDoc[]) {
  const files = assets.flatMap((a) => [a.fileId, a.captionedFileId].filter(Boolean));
  const sessions = await EventSession.find({ organizationId, $or: [{ cardMediaId: { $in: files } }, { videoMediaId: { $in: files } }] }).select("name cardMediaId videoMediaId");
  return assets.map((a) => {
    const own = new Set([a.fileId, a.captionedFileId].filter(Boolean).map(String));
    return {
      id: a.id as string,
      kind: a.kind,
      title: a.title,
      mimeType: a.mimeType,
      size: a.size,
      durationSeconds: a.durationSeconds ?? undefined,
      /** Id to preview and to attach to a campaign. */
      mediaId: String(sendableFileId(a)),
      hasSubtitles: Boolean(a.captionedFileId),
      cues: a.cues ?? [],
      sessionIds: sessions.filter((s) => own.has(String(a.kind === "card" ? s.cardMediaId : s.videoMediaId))).map((s) => s.id as string),
      createdAt: (a.get("createdAt") as Date).toISOString(),
    };
  });
}

const toDto = async (asset: MediaAssetDoc) => (await toDtos(String(asset.organizationId), [asset]))[0];

async function findAsset(organizationId: string, id: string) {
  const asset = await MediaAsset.findOne({ _id: id, organizationId });
  if (!asset) throw Errors.notFound("Media");
  return asset;
}

export async function listMedia(organizationId: string, eventId: string) {
  await findEventOrThrow(organizationId, eventId);
  return toDtos(organizationId, await MediaAsset.find({ organizationId, eventId }).sort({ createdAt: -1 }));
}

export async function addMedia(
  actor: ActorContext,
  input: { eventId: string; title?: string },
  file: { buffer: Buffer; mimetype: string; originalname: string; size: number }
) {
  await findEventOrThrow(actor.organizationId, input.eventId);
  const isVideo = file.mimetype.startsWith("video/");
  let upload = file;
  let durationSeconds: number | undefined;

  if (isVideo) {
    if (await isFfmpegAvailable()) {
      let converted: { video: Buffer; seconds: number };
      try {
        converted = await convertToWhatsAppVideo(file.buffer);
      } catch (err) {
        const reason = (err as Error).message;
        const message = reason.startsWith("The video is over") ? reason : "This video could not be read. Try an MP4 file.";
        throw Errors.validation(message, { file: [message] });
      }
      if (converted.seconds > MAX_VIDEO_SECONDS) throw Errors.validation("The video must be 2 minutes or shorter", { file: ["Maximum length is 2 minutes"] });
      durationSeconds = Math.round(converted.seconds);
      upload = { buffer: converted.video, mimetype: "video/mp4", originalname: `${file.originalname.replace(/\.[^.]*$/, "")}.mp4`, size: converted.video.length };
    } else if (!MEDIA_LIMITS.video.mimeTypes.includes(file.mimetype)) {
      throw Errors.validation("Install ffmpeg on the server to use recorded videos; without it only MP4 files can be uploaded", { file: ["Needs ffmpeg on the server"] });
    }
  }

  const saved = await saveCampaignMedia(actor, upload, isVideo ? MAX_WHATSAPP_VIDEO_BYTES : undefined);
  const asset = await MediaAsset.create({
    organizationId: actor.organizationId,
    eventId: input.eventId,
    kind: isVideo ? "video" : "card",
    title: input.title?.trim() || file.originalname.replace(/\.[^.]*$/, "").slice(0, 120) || "Untitled",
    fileId: saved.id,
    mimeType: saved.mimeType,
    size: saved.size,
    durationSeconds,
    createdBy: actor.userId,
  });
  await recordAudit(actor, { action: "media.uploaded", resourceType: "event", resourceId: input.eventId, details: `Added ${asset.kind} "${asset.title}"` });
  return toDto(asset);
}

/** Saves subtitle lines and makes the subtitled copy. No lines removes the subtitles. */
export async function saveSubtitles(actor: ActorContext, id: string, cues: Cue[]) {
  const asset = await findAsset(actor.organizationId, id);
  if (asset.kind !== "video") throw Errors.validation("Subtitles are only for videos");
  const previous = [asset.fileId, asset.captionedFileId].filter(Boolean);
  const lines = cues.filter((c) => c.text.trim() && c.end > c.start).sort((a, b) => a.start - b.start);

  if (lines.length) {
    if (!(await isFfmpegAvailable())) throw Errors.validation("Install ffmpeg on the server to add subtitles");
    const video = await burnSubtitles(await readCampaignMediaBuffer(asset.fileId), lines);
    const saved = await saveCampaignMedia(actor, { buffer: video, mimetype: "video/mp4", originalname: `${asset.title}-subtitles.mp4`, size: video.length }, MAX_WHATSAPP_VIDEO_BYTES);
    asset.set({ captionedFileId: saved.id, cues: lines });
  } else {
    asset.set({ captionedFileId: undefined, cues: undefined });
  }
  await asset.save();
  // Functions already using this video switch to the new copy. The old file stays for campaigns under way.
  await EventSession.updateMany({ organizationId: actor.organizationId, videoMediaId: { $in: previous } }, { $set: { videoMediaId: sendableFileId(asset) } });
  return toDto(asset);
}

/** Listens to the video with ElevenLabs and adds what is said as subtitles. */
export async function generateSubtitles(actor: ActorContext, id: string, language?: "en" | "hi") {
  const asset = await findAsset(actor.organizationId, id);
  if (asset.kind !== "video") throw Errors.validation("Subtitles are only for videos");
  let cues: Cue[];
  try {
    cues = await transcribeVideo(await readCampaignMediaBuffer(asset.fileId), language);
  } catch (err) {
    throw Errors.validation((err as Error).message);
  }
  if (!cues.length) throw Errors.validation("No speech was found in this video");
  return saveSubtitles(actor, id, cues);
}

/** Uses this card or video for exactly these functions. */
export async function assignToFunctions(actor: ActorContext, id: string, sessionIds: string[]) {
  const asset = await findAsset(actor.organizationId, id);
  const field = asset.kind === "card" ? "cardMediaId" : "videoMediaId";
  const scope = { organizationId: actor.organizationId, eventId: asset.eventId };
  if ((await EventSession.countDocuments({ ...scope, _id: { $in: sessionIds } })) !== new Set(sessionIds).size) {
    throw Errors.validation("Unknown function", { sessionIds: ["Unknown function"] });
  }
  const own = [asset.fileId, asset.captionedFileId].filter(Boolean);
  await EventSession.updateMany({ ...scope, _id: { $nin: sessionIds }, [field]: { $in: own } }, { $unset: { [field]: 1 } });
  await EventSession.updateMany({ ...scope, _id: { $in: sessionIds } }, { $set: { [field]: sendableFileId(asset) } });
  await recordAudit(actor, { action: "media.assigned", resourceType: "event", resourceId: String(asset.eventId), details: `Used ${asset.kind} "${asset.title}" for ${sessionIds.length} function(s)` });
  return toDto(asset);
}

export async function deleteMedia(actor: ActorContext, id: string) {
  const asset = await findAsset(actor.organizationId, id);
  const files = [asset.fileId, asset.captionedFileId].filter(Boolean);
  const [functions, campaigns] = await Promise.all([
    EventSession.countDocuments({ organizationId: actor.organizationId, $or: [{ cardMediaId: { $in: files } }, { videoMediaId: { $in: files } }] }),
    Campaign.countDocuments({ organizationId: actor.organizationId, "media.fileId": { $in: files } }),
  ]);
  if (functions) throw Errors.conflict("This is used by a function. Untick its functions first.");
  if (campaigns) throw Errors.conflict("This was used in an invitation campaign, so it is kept.");
  await asset.deleteOne();
  for (const file of files) await deleteCampaignMediaFile(actor.organizationId, String(file));
  await recordAudit(actor, { action: "media.deleted", resourceType: "event", resourceId: String(asset.eventId), details: `Deleted ${asset.kind} "${asset.title}"` });
  return { id };
}
