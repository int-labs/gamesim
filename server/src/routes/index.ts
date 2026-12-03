import { Router } from "express";
import { mountApiRouter } from "../services/routeAccessCatalog";
import { enforceJournalRouteAccess } from "../middleware/routeAccessPolicy";
import routeAccessRoutes from "./routeAccessRoutes";

import authRoutes           from "./authRoutes";
import userRoutes           from "./userRoutes";
import simulationRoutes     from "./simulationRoutes";
import simulationTypeRoutes from "./simulationTypeRoutes";
import roundRoutes          from "./roundRoutes";
import baseDataRoutes       from "./baseDataRoutes";
import decisionRoutes       from "./decisionsRoutes";
import projectionRoutes     from "./projectionRoutes";
import resultRoutes         from "./resultRoutes";
import productRoutes        from "./productRoutes";
// import uploadRoutes         from "./uploadRoutes";
import driverRoutes         from "./driverRoutes";
import imageAssetsRoutes    from "./imageAssetsRoutes";
import initiativeRoutes     from "./initiativeRoutes";
import paramRoutes          from "./paramRoutes";
import teamRoutes           from "./teamRoutes";
import segmentRoutes        from "./segmentRoutes";
import globalInputRoutes    from "./globalInputRoutes";
import playerConfigRoutes   from "./playerConfigRoutes";
import leaderboardConfigRoutes from "./leaderboardConfigRoutes";
import reportRoutes        from "./reportRoutes";
import avatarRoutes         from "./avatarRoutes";
import roundNoteRoutes      from "./roundNoteRoutes";
import teamProgressRoutes  from "./teamProgressRoutes";
import teamRunReportRoutes from "./teamRunReportRoutes";
import debriefRoutes        from "./debriefRoutes";
import roundDebriefRoutes   from "./roundDebriefRoutes";
import debriefChartRoutes      from "./debriefChartRoutes";
import debriefChartStyleRoutes from "./debriefChartStyleRoutes";
import debriefDimensionRoutes  from "./debriefDimensionRoutes";

const router = Router();

// Admin-only management API is intentionally outside the governed catalog so
// administrators always retain access to maintain Journal policies.
router.use("/route-access", routeAccessRoutes);

mountApiRouter(router, "/auth", authRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/users", userRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/simulations", simulationRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/simulation-types", simulationTypeRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/rounds", roundRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/base-data", baseDataRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/decisions", decisionRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/projections", projectionRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/results", resultRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/products", productRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/drivers", driverRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/param-list", paramRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/teams", teamRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/segments", segmentRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/global-inputs", globalInputRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/player-config", playerConfigRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/leaderboard-config", leaderboardConfigRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/reports", reportRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/avatars", avatarRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/team-progress", teamProgressRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/run-reports", teamRunReportRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/round-notes", roundNoteRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/debriefs", debriefRoutes, enforceJournalRouteAccess);
// The player's per-round chart data. Distinct from "/debriefs", which is the
// operator's authored markdown wrap-up for the whole simulation.
mountApiRouter(router, "/round-debrief", roundDebriefRoutes, enforceJournalRouteAccess);
// The CONFIGURATION behind that slide: which charts a simulation type shows,
// and the global gallery of shapes they are drawn with.
mountApiRouter(router, "/debrief-charts", debriefChartRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/debrief-chart-styles", debriefChartStyleRoutes, enforceJournalRouteAccess);
// What a chart MAY plot for a given type — what the X/Y/grouping selects read.
mountApiRouter(router, "/debrief-dimensions", debriefDimensionRoutes, enforceJournalRouteAccess);
// router.use("/upload", uploadRoutes);
mountApiRouter(router, "/image-assets", imageAssetsRoutes, enforceJournalRouteAccess);
mountApiRouter(router, "/initiatives", initiativeRoutes, enforceJournalRouteAccess);

router.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

export default router;
