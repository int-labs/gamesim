import { Document, Model, Schema, Types } from "mongoose";
import { getAccessConnection } from "./connection";

// Roles a config may assign; mirrors the collection's $jsonSchema enum.
export const ACCESS_ROLES = ["admin", "operator"] as const;
export type AccessRole = typeof ACCESS_ROLES[number];

export interface AccessRoutes {
  role_name: AccessRole;
  // Each entry is "METHOD /path", e.g. "DELETE /api/simulations/:id".
  routes: string[];
}

export interface RouteAccessConfigInterface extends Document {
  user_id:       Types.ObjectId;
  access_routes: AccessRoutes;
}

const AccessRoutesSchema = new Schema<AccessRoutes>(
  {
    role_name: { type: String, enum: ACCESS_ROLES, required: true },
    routes:    { type: [String], default: [] },
  },
  { _id: false }
);

const RouteAccessConfigSchema = new Schema<RouteAccessConfigInterface>({
  user_id:       { type: Schema.Types.ObjectId, required: true },
  access_routes: { type: AccessRoutesSchema, required: true },
});

// Registered on the access connection; third argument pins the collection name, Mongoose would pluralise it otherwise.
export function RouteAccessConfig(): Model<RouteAccessConfigInterface> {
  const conn = getAccessConnection();
  return (conn.models.RouteAccessConfig as Model<RouteAccessConfigInterface>)
    ?? conn.model<RouteAccessConfigInterface>("RouteAccessConfig", RouteAccessConfigSchema, "routeAccessConfig");
}
