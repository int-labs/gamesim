import { Request, Response } from "express";
import { Types } from "mongoose";
import { RouteAccessConfig, ACCESS_ROLES } from "./routeAccessConfig";

// GET /route-access
export const getRouteAccessConfigs = async (_req: Request, res: Response): Promise<void> => {
  try {
    const docs = await RouteAccessConfig().find();
    res.status(200).json(docs);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch route access configs." });
  }
};

// GET /route-access/:userId, 200 with access_routes null when the user has no config yet
export const getRouteAccessConfig = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = String(req.params.userId);
    if (!Types.ObjectId.isValid(userId)) {
      res.status(400).json({ message: "userId is not a valid id." });
      return;
    }
    const doc = await RouteAccessConfig().findOne({ user_id: userId });
    res.status(200).json(doc ?? { user_id: userId, access_routes: null });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to fetch route access config." });
  }
};

// PUT /route-access/:userId, replaces the user's access_routes whole; body { role_name, routes[] }
export const upsertRouteAccessConfig = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = String(req.params.userId);
    const { role_name, routes } = req.body ?? {};

    if (!Types.ObjectId.isValid(userId)) {
      res.status(400).json({ message: "userId is not a valid id." });
      return;
    }
    if (!ACCESS_ROLES.includes(role_name)) {
      res.status(400).json({ message: `role_name must be one of: ${ACCESS_ROLES.join(", ")}.` });
      return;
    }
    if (!Array.isArray(routes) || routes.some((r) => typeof r !== "string")) {
      res.status(400).json({ message: "routes must be an array of strings." });
      return;
    }

    const trimmed = routes.map((r: string) => r.trim());
    if (trimmed.some((r) => r === "")) {
      res.status(400).json({ message: "routes cannot contain an empty entry." });
      return;
    }

    const doc = await RouteAccessConfig().findOneAndUpdate(
      { user_id: userId },
      { user_id: userId, access_routes: { role_name, routes: trimmed } },
      { upsert: true, new: true, runValidators: true },
    );
    res.status(200).json(doc);
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to save route access config." });
  }
};

// DELETE /route-access/:userId
export const deleteRouteAccessConfig = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = String(req.params.userId);
    if (!Types.ObjectId.isValid(userId)) {
      res.status(400).json({ message: "userId is not a valid id." });
      return;
    }
    const doc = await RouteAccessConfig().findOneAndDelete({ user_id: userId });
    if (!doc) {
      res.status(404).json({ message: "No route access config for that user." });
      return;
    }
    res.status(200).json({ message: "Route access config deleted." });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? "Failed to delete route access config." });
  }
};
