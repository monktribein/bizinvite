import { Router } from "express";
import * as controller from "./controller";

/** Public driver self-service portal (signed driverToken in URL). */
export const driverPortalRouter = Router();

driverPortalRouter.get("/:token", controller.getDriverPortal);
driverPortalRouter.post("/:token/trips/:tripId/status", controller.updateDriverTripStatus);
