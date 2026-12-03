import { Request, Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import RouteAccess from "../models/routeAccess";
import { hasKnownRoute, parseRouteRule } from "../services/routeAccessCatalog";

function validUserId(req: Request, res: Response): string | null {
  const id = req.params.userId;
  if (!isObjectIdOrHexString(id)) {
    res.status(400).json({ message: "A valid Identity user ID is required." });
    return null;
  }
  return id.toLowerCase();
}

export async function getRouteAccess(req: Request, res: Response): Promise<void> {
  const userId = validUserId(req, res);
  if (!userId) return;
  try {
    const record = await RouteAccess.findOne({ app_id: "journal", user_id: userId }).lean();
    res.status(200).json({ access_routes: record?.access_routes ?? null });
  } catch {
    res.status(503).json({ message: "Journal route access is temporarily unavailable." });
  }
}

export async function putRouteAccess(req: Request, res: Response): Promise<void> {
  const userId = validUserId(req, res);
  if (!userId) return;
  const body = req.body as { role_name?: unknown; routes?: unknown } | undefined;
  if (!body || (body.role_name !== "admin" && body.role_name !== "operator") || !Array.isArray(body.routes) ||
      body.routes.some((entry) => typeof entry !== "string")) {
    res.status(400).json({ message: "Provide role_name and a routes array." });
    return;
  }

  const parsed = (body.routes as unknown[]).map(parseRouteRule);
  if (parsed.some((rule) => !rule)) {
    res.status(400).json({ message: "Each route must use GET, POST, PUT, PATCH, or DELETE and a valid /api path." });
    return;
  }
  const rules = parsed as NonNullable<(typeof parsed)[number]>[];
  const keys = rules.map((rule) => rule.key);
  if (new Set(keys).size !== keys.length) {
    res.status(400).json({ message: "Duplicate method and path entries are not allowed." });
    return;
  }
  const unknown = rules.find((rule) => !hasKnownRoute(rule.key));
  if (unknown) {
    res.status(400).json({ message: `Unknown Journal route: ${unknown.entry}` });
    return;
  }

  const access_routes = {
    role_name: body.role_name,
    routes: rules.map((rule) => rule.entry),
  };
  try {
    await RouteAccess.findOneAndUpdate(
      { app_id: "journal", user_id: userId },
      { $set: { app_id: "journal", user_id: userId, access_routes } },
      { upsert: true, new: true, runValidators: true }
    );
    res.status(200).json({ user_id: userId, access_routes });
  } catch {
    res.status(503).json({ message: "Journal route access could not be saved." });
  }
}

export async function deleteRouteAccess(req: Request, res: Response): Promise<void> {
  const userId = validUserId(req, res);
  if (!userId) return;
  try {
    await RouteAccess.deleteOne({ app_id: "journal", user_id: userId });
    res.status(200).json({ user_id: userId, access_routes: null });
  } catch {
    res.status(503).json({ message: "Journal route access could not be removed." });
  }
}
