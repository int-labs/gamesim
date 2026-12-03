import express, { Router } from "express";
import request from "supertest";
import { ROLES } from "../constants/roles";
import { putRouteAccess } from "../controllers/routeAccessController";
import type { AuthenticatedRequest } from "../middleware/authentication";
import { authorize } from "../middleware/authorization";
import { enforceJournalRouteAccess } from "../middleware/routeAccessPolicy";
import RouteAccess from "../models/routeAccess";
import { mountApiRouter } from "../services/routeAccessCatalog";

jest.mock("../models/routeAccess", () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn() }));

const userId = "000000000000000000000001";
const app = express();
const api = Router();
const routes = Router();
app.use(express.json());
app.use((req: AuthenticatedRequest, _res, next) => {
  req.user = { role: ROLES.OPERATOR };
  req.stratagemAccount = { _id: userId, role: ROLES.OPERATOR, simulationIds: [] };
  next();
});
routes.get("/:id", (_req, res) => { res.sendStatus(200); });
routes.delete("/:id", authorize([ROLES.ADMIN]), (_req, res) => { res.sendStatus(204); });
mountApiRouter(api, "/simulations", routes, enforceJournalRouteAccess);
api.put("/test-policy/:userId", putRouteAccess);
app.use("/api", api);

function saved(routes: string[] | null) {
  jest.mocked(RouteAccess.findOne).mockReturnValue({
    select: () => ({ lean: async () => routes ? { access_routes: { routes } } : null }),
  } as unknown as ReturnType<typeof RouteAccess.findOne>);
}

beforeEach(() => jest.clearAllMocks());

it("uses the route template for GET and implicit HEAD", async () => {
  saved(["GET /api/simulations/:id"]);
  await request(app).get("/api/simulations/" + userId).expect(200);
  await request(app).head("/api/simulations/" + userId).expect(200);
});

it("preserves default access when absent and denies a governed read when empty", async () => {
  saved(null);
  await request(app).get("/api/simulations/" + userId).expect(200);
  saved([]);
  await request(app).get("/api/simulations/" + userId).expect(403);
});

it("does not widen an existing role authorization", async () => {
  saved(["DELETE /api/simulations/:id"]);
  await request(app).delete("/api/simulations/" + userId).expect(403);
  expect(RouteAccess.findOne).not.toHaveBeenCalled();
});

it("rejects duplicate normalized entries and unknown route templates", async () => {
  const url = "/api/test-policy/" + userId;
  await request(app).put(url).send({
    role_name: "operator",
    routes: ["GET /api/simulations/:id", "get /api/simulations/:id/"],
  }).expect(400);
  await request(app).put(url).send({
    role_name: "operator", routes: ["GET /api/unknown"],
  }).expect(400);
  expect(RouteAccess.findOneAndUpdate).not.toHaveBeenCalled();
});
