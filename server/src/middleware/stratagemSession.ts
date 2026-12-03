import type { NextFunction, Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { ROLES } from "../constants/roles";
import type { AuthenticatedRequest } from "./authentication";
import { authorizeJournalCohort } from "./authorizeJournalCohort";

export const STRATAGEM_COOKIE = "stratagem_session";

export async function authenticateStratagemSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  endpoint: string
): Promise<void> {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") throw new Error("Invalid SSO endpoint");
    // Browsers attach cookies automatically. Require the Console's origin
    // for cookie-authenticated writes. Bearer-authenticated players are separate.
    if (!["GET", "HEAD"].includes(req.method) && req.get("Origin") !== url.origin) {
      res.status(403).json({ message: "Request must come from Stratagem Console." });
      return;
    }

    const result = await fetch(url, {
      headers: { Cookie: `${STRATAGEM_COOKIE}=${encodeURIComponent(req.cookies[STRATAGEM_COOKIE])}` },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (result.status === 401 || result.status === 403) {
      res.status(result.status).json({ message: "Your Stratagem session is unavailable or expired." });
      return;
    }
    if (!result.ok) throw new Error("SSO session check failed");

    const { user } = await result.json() as {
      user?: { _id?: string; role?: string; email?: string; name?: string; status?: string; simulationIds?: unknown };
    };
    if (!user || !isObjectIdOrHexString(user._id) || user.status === "suspended" ||
      (user.role !== ROLES.ADMIN && user.role !== ROLES.OPERATOR && user.role !== ROLES.CLIENT)) {
      res.status(403).json({ message: "This account cannot access Journal." });
      return;
    }
    const id = String(user._id);
    const simulationIds = Array.isArray(user.simulationIds)
      ? user.simulationIds.filter((id): id is string => typeof id === "string" && isObjectIdOrHexString(id))
          .map(id => id.toLowerCase())
      : [];
    req.user = { userId: id, role: user.role };
    req.stratagemAccount = { _id: id, role: user.role, email: user.email, name: user.name, simulationIds };
    if (user.role !== ROLES.ADMIN && !(await authorizeJournalCohort(req))) {
      res.status(403).json({ message: "This action is restricted to authorized Journal cohorts and roles." });
      return;
    }
  } catch {
    res.status(503).json({ message: "Could not check your Stratagem session. Try again shortly." });
    return;
  }
  next();
}
