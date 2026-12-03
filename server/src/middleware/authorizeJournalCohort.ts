import { isObjectIdOrHexString } from "mongoose";
import { ROLES } from "../constants/roles";
import Round from "../models/rounds";
import RoundNote from "../models/roundNote";
import Team from "../models/teams";
import type { AuthenticatedRequest } from "./authentication";

// Explicit allowlist for shared non-admin sessions. New routes stay private
// until their cohort boundary is defined here. Player and local tokens use
// their established authorization paths.
export async function authorizeJournalCohort(req: AuthenticatedRequest): Promise<boolean> {
  const { role, simulationIds } = req.stratagemAccount!;
  const operator = role === ROLES.OPERATOR;
  const read = req.method === "GET" || req.method === "HEAD";
  const section = req.baseUrl.split("/").pop();
  const path = req.path.replace(/\/$/, "") || "/";
  const id = path.split("/")[1];
  const scoped = (value: unknown) =>
    typeof value === "string" && isObjectIdOrHexString(value) && simulationIds.includes(value.toLowerCase());
  const cohortFilter = { simulationId: { $in: simulationIds } };
  const queryScope = () => scoped(req.query.simulationId);
  const bodyScope = () => scoped(req.body?.simulationId);

  switch (section) {
    case "users": return read && path === "/me";
    case "simulation-types":
    case "products":
    case "segments":
    case "debrief-chart-styles":
    case "debrief-dimensions": return read && path === "/";
    case "simulations":
      if (read && path === "/") return true;
      return path === `/${id}` && scoped(id) && (read || (operator && req.method === "PATCH"));
    case "rounds":
      if (path === "/") return read ? queryScope() : req.method === "POST" && operator && bodyScope();
      if (!isObjectIdOrHexString(id)) return false;
      if (!((read && path === `/${id}`) ||
        (req.method === "POST" && (path === `/${id}/calculate` ||
          (path === `/${id}/end` && (operator || !req.body?.skipCalculation)))) ||
        (req.method === "PATCH" && path === `/${id}/status` && (operator || req.body?.status === "Active")))) return false;
      return Boolean(await Round.exists({
        _id: id, ...cohortFilter,
        ...(role === ROLES.CLIENT && req.method === "PATCH" ? { status: "Pending" } : {}),
      }));
    case "teams":
      if (path === "/") return read ? queryScope() : req.method === "POST" && bodyScope();
      if (!isObjectIdOrHexString(id)) return false;
      if (!(read && (path === `/${id}` || path === `/${id}/members`))) return false;
      return Boolean(await Team.exists({ _id: id, ...cohortFilter }));
    case "results":
    case "decisions":
    case "projections":
    case "round-debrief": return read && path === "/" && queryScope();
    case "reports": return read && path === `/${id}` && queryScope();
    case "round-notes":
      if (path === "/") return read ? queryScope() : operator && req.method === "POST" && bodyScope();
      if (!operator || !isObjectIdOrHexString(id) || path !== `/${id}` || !["PATCH", "DELETE"].includes(req.method)) return false;
      return Boolean(await RoundNote.exists({ _id: id, ...cohortFilter }));
    default: return false;
  }
}
