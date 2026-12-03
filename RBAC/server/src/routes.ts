import { Router } from "express";
import { authenticateWith, authorize } from "@stratagem/platform";
import {
  getRouteAccessConfigs,
  getRouteAccessConfig,
  upsertRouteAccessConfig,
  deleteRouteAccessConfig,
} from "./routeAccessConfigControllers";

const router = Router();

// Platform sessions only: sign-in, refresh and sign-out happen at the platform, never here.
router.use(authenticateWith({ appTokens: "none" }), authorize(["admin"]));

// GET    /route-access          → every user's config
// GET    /route-access/:userId  → one user's config, access_routes null if none
// PUT    /route-access/:userId  → replace access_routes { role_name, routes[] }
// DELETE /route-access/:userId  → remove the user's config
router.get("/", getRouteAccessConfigs);
router.get("/:userId", getRouteAccessConfig);
router.put("/:userId", upsertRouteAccessConfig);
router.delete("/:userId", deleteRouteAccessConfig);

export default router;
