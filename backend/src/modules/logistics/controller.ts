import type { Request, Response } from "express";
import { z } from "zod";
import { Errors } from "../../common/errors/app-error";
import { actorFromRequest } from "../../common/utils/context";
import { sendSuccess } from "../../common/utils/response";
import { parseId } from "../../common/validators/common";
import { TripLegType } from "./model";
import {
  allocateRoomSchema,
  autoArrangeRoomsSchema,
  createDriverSchema,
  createRoomSchema,
  createTripSchema,
  updateRoomSchema,
  departurePromptSchema,
} from "./schema";
import * as logisticsService from "./service";
import { notifyRoomGuests, notifyTripGuests } from "./notify";

export async function getOverview(req: Request, res: Response) {
  const eventId = parseId(String(req.query.eventId ?? ""), "Event");
  sendSuccess(req, res, await logisticsService.listEventLogisticsOverview(req.tenant!.organizationId, eventId));
}

export async function listDrivers(req: Request, res: Response) {
  const eventId = typeof req.query.eventId === "string" ? req.query.eventId : undefined;
  sendSuccess(req, res, await logisticsService.listDrivers(req.tenant!.organizationId, eventId));
}

export async function createDriver(req: Request, res: Response) {
  const input = createDriverSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.createDriver(req.tenant!.organizationId, input), { status: 201 });
}

export async function listTrips(req: Request, res: Response) {
  const eventId = typeof req.query.eventId === "string" ? req.query.eventId : undefined;
  const legType = typeof req.query.legType === "string" ? (req.query.legType as TripLegType) : undefined;
  sendSuccess(req, res, await logisticsService.listTrips(req.tenant!.organizationId, eventId, legType));
}

export async function createTrip(req: Request, res: Response) {
  const input = createTripSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.createTrip(req.tenant!.organizationId, input), { status: 201 });
}

export async function listRooms(req: Request, res: Response) {
  const eventId = typeof req.query.eventId === "string" ? req.query.eventId : undefined;
  sendSuccess(req, res, await logisticsService.listRooms(req.tenant!.organizationId, eventId));
}

export async function createRoom(req: Request, res: Response) {
  const input = createRoomSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.createRoom(req.tenant!.organizationId, input), { status: 201 });
}

export async function allocateRoom(req: Request, res: Response) {
  const roomId = parseId(req.params.id, "Hotel room");
  const input = allocateRoomSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.allocateGuestsToRoom(req.tenant!.organizationId, roomId, input));
}

export async function autoArrangeRooms(req: Request, res: Response) {
  const input = autoArrangeRoomsSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.autoArrangeRooms(req.tenant!.organizationId, input), { status: 201 });
}

export async function sendDeparturePrompts(req: Request, res: Response) {
  const input = departurePromptSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.sendDeparturePrompts(req.tenant!.organizationId, input.eventId, input.eventGuestIds));
}

export async function getDriverPortal(req: Request, res: Response) {
  sendSuccess(req, res, await logisticsService.getDriverPortal(String(req.params.token)));
}

export async function updateDriverTripStatus(req: Request, res: Response) {
  const { action } = z.object({ action: z.enum(["picked_up", "dropped"]) }).parse(req.body);
  const tripId = parseId(req.params.tripId, "Trip");
  sendSuccess(req, res, await logisticsService.updateDriverTripStatus(String(req.params.token), tripId, action));
}

export async function uploadDriverPhoto(req: Request, res: Response) {
  const id = parseId(req.params.id, "Driver");
  if (!req.file) throw Errors.validation("Attach a photo", { file: ["File is required"] });
  sendSuccess(req, res, await logisticsService.setDriverPhoto(actorFromRequest(req), id, req.file), { message: "Car photo saved" });
}

export async function resendDriverDetails(req: Request, res: Response) {
  const id = parseId(req.params.id, "Trip");
  sendSuccess(req, res, await notifyTripGuests(req.tenant!.organizationId, id));
}

export async function updateRoom(req: Request, res: Response) {
  const id = parseId(req.params.id, "Hotel room");
  const input = updateRoomSchema.parse(req.body);
  sendSuccess(req, res, await logisticsService.updateRoom(req.tenant!.organizationId, id, input), { message: "Room saved" });
}

export async function sendRoomDetails(req: Request, res: Response) {
  const id = parseId(req.params.id, "Hotel room");
  sendSuccess(req, res, await notifyRoomGuests(req.tenant!.organizationId, id));
}
