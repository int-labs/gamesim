import { NextFunction, Request, Response } from "express";
import RouteAccess from "../models/routeAccess";
import { normalizeRoutePath } from "../services/routeAccessCatalog";
import type { AuthenticatedRequest } from "./authentication";

function canonicalApiPath(req: Request): string | null {
  const routePath = req.route?.path;
  if (typeof routePath !== "string") return null;
  return normalizeRoutePath(`${req.baseUrl}/${routePath}`);
}

/**
 * SSO route rules narrow existing Journal permissions for operators/clients.
 * Local bearer users and teams have no Stratagem account and retain their
 * existing authorization path. Admin SSO accounts can always manage access.
 */
export async function enforceJournalRouteAccess(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const account = (req as AuthenticatedRequest).stratagemAccount;
  if (!account || account.role === "admin" || account.role === "team") {
    next();
    return;
  }

  const path = canonicalApiPath(req);
  if (!path) {
    res.status(403).json({ message: "Journal route access could not be verified." });
    return;
  }
  // Express handles HEAD implicitly using the GET route's handler.
  const method = req.method === "HEAD" ? "GET" : req.method.toUpperCase();
  const key = `${method} ${path}`;

  try {
    const record = await RouteAccess.findOne({ app_id: "journal", user_id: account._id })
      .select("access_routes.routes")
      .lean();
    // No saved policy preserves current Journal behavior. An explicit empty
    // routes list is a real policy and denies every governed route.
    if (!record) {
      next();
      return;
    }
    if ((record.access_routes?.routes ?? []).includes(key)) {
      next();
      return;
    }
    res.status(403).json({ message: "This Journal route is not enabled for your account." });
  } catch {
    res.status(503).json({ message: "Journal route access is temporarily unavailable." });
  }
}
