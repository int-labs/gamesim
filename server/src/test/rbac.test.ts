import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import request from "supertest";
import User from "../models/users";
import Team from "../models/teams";
import Product from "../models/products";
import Segment from "../models/segment";
import decisionsRoutes from "../routes/decisionsRoutes";
import projectionRoutes from "../routes/projectionRoutes";
import productRoutes from "../routes/productRoutes";
import segmentRoutes from "../routes/segmentRoutes";
import simulationRoutes from "../routes/simulationRoutes";
import Simulation from "../models/simulations";
import { ROLES } from "../constants/roles";

jest.mock("../models/users", () => ({ findById: jest.fn() }));
jest.mock("../models/teams", () => ({ exists: jest.fn() }));
jest.mock("../models/products", () => ({ findByIdAndUpdate: jest.fn() }));
jest.mock("../models/segment", () => ({ findByIdAndDelete: jest.fn() }));
jest.mock("../models/simulations", () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock("../controllers/decisionsControllers", () => ({
  createDecision: (_req: express.Request, res: express.Response) => res.sendStatus(201),
  deleteDecisionsByRound: jest.fn(),
  deleteDecision: jest.fn(),
  getDecisions: jest.fn(),
  getDecisionById: jest.fn(),
}));
jest.mock("../controllers/projectionControllers", () => ({
  recalcProjections: (_req: express.Request, res: express.Response) => res.sendStatus(200),
  getProjectionsByTeam: jest.fn(),
  getProjectionById: jest.fn(),
  deleteProjectionsByRound: jest.fn(),
  deleteProjection: jest.fn(),
}));

const secret = "rbac-test-local-only";
const staffId = "000000000000000000000001";
const teamId = "000000000000000000000002";
const simulationId = "000000000000000000000003";
const otherId = "000000000000000000000004";
const targetId = "000000000000000000000005";

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/decisions", decisionsRoutes);
app.use("/projections", projectionRoutes);
app.use("/products", productRoutes);
app.use("/segments", segmentRoutes);
app.use("/simulations", simulationRoutes);

const originalSecret = process.env.JWT_SECRET;
const staffLookup = jest.mocked(User.findById);
const teamLookup = jest.mocked(Team.exists);

const bearer = (payload: object) => `Bearer ${jwt.sign(payload, secret)}`;
const staffSession = (role: string) => {
  staffLookup.mockReturnValue({
    select: () => ({ lean: async () => ({ role }) }),
  } as unknown as ReturnType<typeof User.findById>);
  return bearer({ userId: staffId, role });
};
const teamSession = bearer({ role: ROLES.TEAM, teamId });

beforeEach(() => {
  jest.resetAllMocks();
  process.env.JWT_SECRET = secret;
});

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

it("requires a staff account ID and checks its current role", async () => {
  await request(app)
    .delete(`/segments/${targetId}`)
    .set("Authorization", bearer({ role: ROLES.ADMIN }))
    .expect(401);
  const operator = staffSession(ROLES.OPERATOR);
  await request(app)
    .delete(`/segments/${targetId}`)
    .set("Authorization", bearer({ userId: staffId, role: ROLES.ADMIN }))
    .expect(401);
  await request(app)
    .delete(`/segments/${targetId}`)
    .set("Authorization", operator)
    .expect(403);
  expect(Segment.findByIdAndDelete).not.toHaveBeenCalled();
});

it("lets admins delete a segment", async () => {
  jest.mocked(Segment.findByIdAndDelete).mockResolvedValue({} as never);
  await request(app)
    .delete(`/segments/${targetId}`)
    .set("Authorization", staffSession(ROLES.ADMIN))
    .expect(200);
  expect(Segment.findByIdAndDelete).toHaveBeenCalledWith(targetId);
});

it("lets operators rename products while reserving their configuration for admins", async () => {
  jest.mocked(Product.findByIdAndUpdate).mockResolvedValue({} as never);
  const operator = staffSession(ROLES.OPERATOR);
  await request(app)
    .patch(`/products/${targetId}`)
    .set("Authorization", operator)
    .send({ productName: " Revised name " })
    .expect(200);
  expect(Product.findByIdAndUpdate).toHaveBeenCalledWith(
    targetId, { productName: "Revised name" }, { new: true, runValidators: true },
  );
  await request(app)
    .patch(`/products/${targetId}`)
    .set("Authorization", operator)
    .send({ productName: "Revised name", fields: [] })
    .expect(403);
  expect(Product.findByIdAndUpdate).toHaveBeenCalledTimes(1);
});

it.each([["/decisions", 201], ["/projections/recalc", 200]])(
  "checks team and simulation membership for %s",
  async (path, successStatus) => {
    teamLookup.mockResolvedValueOnce({ _id: teamId } as never).mockResolvedValueOnce(null);
    await request(app)
      .post(path)
      .set("Authorization", teamSession)
      .send({ teamId, simulationId })
      .expect(successStatus);
    expect(teamLookup).toHaveBeenCalledWith({ _id: teamId, simulationId });
    await request(app)
      .post(path)
      .set("Authorization", teamSession)
      .send({ teamId: otherId, simulationId })
      .expect(403);
    await request(app)
      .post(path)
      .set("Authorization", teamSession)
      .send({ teamId, simulationId: otherId })
      .expect(403);
    expect(teamLookup).toHaveBeenCalledTimes(2);
  },
);

it("accepts a same-origin Stratagem admin write and refuses cross-origin or operator configuration writes", async () => {
  const endpoint = "https://console.example.test/et-prime/api/auth/me";
  const originalEndpoint = process.env.STRATAGEM_SSO_ME_URL;
  process.env.STRATAGEM_SSO_ME_URL = endpoint;
  const sessionCheck = jest.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    Response.json({ user: { _id: staffId, role: ROLES.ADMIN } })
  ).mockResolvedValueOnce(Response.json({ user: { _id: staffId, role: ROLES.OPERATOR } }));
  jest.mocked(Segment.findByIdAndDelete).mockResolvedValue({} as never);

  try {
    await request(app).delete(`/segments/${targetId}`)
      .set("Origin", "https://outside.example.test")
      .set("Cookie", "stratagem_session=test-session")
      .expect(403);
    expect(sessionCheck).not.toHaveBeenCalled();
    await request(app).delete(`/segments/${targetId}`)
      .set("Origin", "https://console.example.test")
      .set("Cookie", "stratagem_session=test-session; stratagem_refresh=test-refresh")
      .expect(200);
    const [checkedUrl, options] = sessionCheck.mock.calls[0];
    expect(String(checkedUrl)).toBe(endpoint);
    expect(options?.headers).toEqual({ Cookie: "stratagem_session=test-session" });
    await request(app).delete(`/segments/${targetId}`)
      .set("Origin", "https://console.example.test")
      .set("Cookie", "stratagem_session=operator-test-session")
      .expect(403);
    expect(Segment.findByIdAndDelete).toHaveBeenCalledTimes(1);
  } finally {
    sessionCheck.mockRestore();
    if (originalEndpoint === undefined) delete process.env.STRATAGEM_SSO_ME_URL;
    else process.env.STRATAGEM_SSO_ME_URL = originalEndpoint;
  }
});

it.each([ROLES.OPERATOR, ROLES.CLIENT])("scopes %s to assigned Journal simulations", async (role) => {
  const originalEndpoint = process.env.STRATAGEM_SSO_ME_URL;
  process.env.STRATAGEM_SSO_ME_URL = "https://console.example.test/et-prime/api/auth/me";
  const sessionCheck = jest.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ user: { _id: staffId, role, simulationIds: [simulationId] } })
  );
  jest.mocked(Simulation.find).mockReturnValue({
    sort: async () => [{ _id: simulationId }],
  } as unknown as ReturnType<typeof Simulation.find>);
  jest.mocked(Simulation.findById).mockResolvedValue({ _id: simulationId } as never);
  try {
    await request(app).get("/simulations")
      .set("Cookie", "stratagem_session=staff-session")
      .expect(200, [{ _id: simulationId }]);
    expect(Simulation.find).toHaveBeenCalledWith({ _id: { $in: [simulationId] } });
    await request(app).get(`/simulations/${simulationId}`)
      .set("Cookie", "stratagem_session=staff-session").expect(200);
    await request(app).get(`/simulations/${otherId}`)
      .set("Cookie", "stratagem_session=staff-session").expect(403);
    expect(Simulation.findById).toHaveBeenCalledTimes(1);
  } finally {
    sessionCheck.mockRestore();
    if (originalEndpoint === undefined) delete process.env.STRATAGEM_SSO_ME_URL;
    else process.env.STRATAGEM_SSO_ME_URL = originalEndpoint;
  }
});
