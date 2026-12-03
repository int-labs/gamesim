import "dotenv/config";
import mongoose from "mongoose";
import { getAccessConnection } from "../connection";
import { RouteAccessConfig, type AccessRole } from "../routeAccessConfig";

// Gamesim's governed routes as authorize([...]) granted them, one "METHOD /path" each; "/" routes carry no trailing slash.
const OPERATOR_ROUTES = [
  "PATCH /api/base-data/:id/section/:section",
  "POST /api/results",
  "PATCH /api/results/:id",
  "POST /api/rounds",
  "PATCH /api/rounds/:id/status",
  "POST /api/rounds/:id/calculate",
  "POST /api/rounds/:id/end",
  "POST /api/simulations",
  "PATCH /api/simulations/:id",
  "GET /api/users",
  "GET /api/users/:id",
  "POST /api/debrief-charts/preview",
  "POST /api/debrief-charts",
  "PATCH /api/debrief-charts/:id",
  "DELETE /api/debrief-charts/:id",
  "PUT /api/debriefs",
  "POST /api/debriefs/publish",
  "POST /api/debriefs/unpublish",
  "POST /api/round-notes",
  "PATCH /api/round-notes/:id",
  "DELETE /api/round-notes/:id",
];

const ADMIN_ONLY_ROUTES = [
  "POST /api/base-data",
  "PATCH /api/base-data/:id",
  "DELETE /api/base-data/:id",
  "DELETE /api/decisions",
  "DELETE /api/decisions/:id",
  "POST /api/drivers",
  "PATCH /api/drivers/:id",
  "DELETE /api/drivers/:id",
  "POST /api/initiatives",
  "PATCH /api/initiatives/:id",
  "DELETE /api/initiatives/:id",
  "POST /api/player-config",
  "PATCH /api/player-config/:id",
  "DELETE /api/player-config/:id",
  "POST /api/debrief-chart-styles",
  "PATCH /api/debrief-chart-styles/:id",
  "DELETE /api/debrief-chart-styles/:id",
  "POST /api/global-inputs",
  "PATCH /api/global-inputs/:id",
  "DELETE /api/global-inputs/:id",
  "POST /api/global-inputs/:id/items",
  "PATCH /api/global-inputs/:id/items/:itemId",
  "DELETE /api/global-inputs/:id/items/:itemId",
  "PUT /api/leaderboard-config/:simulationTypeId",
  "PATCH /api/leaderboard-config/:simulationTypeId",
  "DELETE /api/leaderboard-config/:simulationTypeId",
  "POST /api/param-list",
  "PATCH /api/param-list/:id/parameters",
  "DELETE /api/param-list/:id",
  "POST /api/products",
  "PATCH /api/products/:id",
  "DELETE /api/products/:id",
  "POST /api/products/:id/fields",
  "PATCH /api/products/:id/fields/:fieldId",
  "DELETE /api/products/:id/fields/:fieldId",
  "DELETE /api/projections",
  "DELETE /api/projections/:id",
  "DELETE /api/results",
  "DELETE /api/results/:id",
  "DELETE /api/rounds/:id",
  "POST /api/segments",
  "PATCH /api/segments/:id",
  "PATCH /api/segments/:id/deactivate",
  "PATCH /api/segments/:id/activate",
  "DELETE /api/simulations/:id",
  "POST /api/simulation-types",
  "PATCH /api/simulation-types/:id",
  "PATCH /api/simulation-types/:id/outputs",
  "PATCH /api/simulation-types/:id/past-data",
  "PATCH /api/simulation-types/:id/past-data/product",
  "PATCH /api/simulation-types/:id/past-data/segment",
  "PATCH /api/simulation-types/:id/past-data/output",
  "DELETE /api/simulation-types/:id",
  "POST /api/teams",
  "PATCH /api/teams/:id",
  "DELETE /api/teams/:id",
  "POST /api/users",
  "PATCH /api/users/:id/regenerate-passkey",
  "DELETE /api/users/:id",
];

const ADMIN_ROUTES = [...ADMIN_ONLY_ROUTES, ...OPERATOR_ROUTES];

// Who is seeded, by email; the account's own role in the platform must match.
const SEED: { email: string; role: AccessRole; routes: string[] }[] = [
  { email: "admin@intlabs.com", role: "admin", routes: ADMIN_ROUTES },
  { email: "operator@intlabs.com", role: "operator", routes: OPERATOR_ROUTES },
];

function fail(message: string): never {
  throw new Error(message);
}

async function main(): Promise<void> {
  const write = process.argv.includes("--write");

  for (const s of SEED) {
    if (new Set(s.routes).size !== s.routes.length) fail(`${s.email}: duplicate route entries.`);
  }
  if (ADMIN_ROUTES.length !== 80 || OPERATOR_ROUTES.length !== 21) {
    fail(`Expected 80 admin and 21 operator routes, got ${ADMIN_ROUTES.length} and ${OPERATOR_ROUTES.length}.`);
  }

  const identityUri = process.env.IDENTITY_MONGO_URI?.trim() || fail("IDENTITY_MONGO_URI is not set.");
  const identity = await mongoose.createConnection(identityUri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  const access = await getAccessConnection().asPromise();

  try {
    console.log(`identity db: ${identity.db!.databaseName}, access db: ${access.db!.databaseName}, mode: ${write ? "WRITE" : "dry run"}`);

    const accounts = identity.db!.collection("users");
    const plan: { id: mongoose.Types.ObjectId; email: string; role: AccessRole; routes: string[] }[] = [];

    for (const s of SEED) {
      const found = await accounts.find({ email: s.email }, { projection: { _id: 1, role: 1, status: 1 } }).toArray();
      if (found.length !== 1) fail(`${s.email}: expected exactly 1 account, found ${found.length}.`);
      const [account] = found;
      if (account.role !== s.role) fail(`${s.email}: platform role is "${account.role}", seed expects "${s.role}".`);
      plan.push({ id: account._id as mongoose.Types.ObjectId, email: s.email, role: s.role, routes: s.routes });
    }

    for (const p of plan) {
      const existing = await RouteAccessConfig().findOne({ user_id: p.id });
      const before = existing ? `${existing.access_routes.role_name}, ${existing.access_routes.routes.length} routes` : "none";
      console.log(`${p.email} (${p.id}): ${before} -> ${p.role}, ${p.routes.length} routes`);

      if (write) {
        await RouteAccessConfig().findOneAndUpdate(
          { user_id: p.id },
          { user_id: p.id, access_routes: { role_name: p.role, routes: p.routes } },
          { upsert: true, new: true, runValidators: true },
        );
      }
    }

    console.log(write ? "Written." : "Dry run: nothing written. Re-run with --write to apply.");
  } finally {
    await identity.close();
    await access.close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
