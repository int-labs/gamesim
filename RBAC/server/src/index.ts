import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import routes from "./routes";

const PORT = Number(process.env.PORT ?? 5100);
// Comma-separated; credentials need an exact origin, never "*".
const allowedOrigins = new Set(
  (process.env.CLIENT_ORIGIN ?? "http://localhost:3002").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean),
);

const app = express();

app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin.replace(/\/$/, ""))),
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));

app.use("/api/route-access", routes);

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

app.listen(PORT, () => console.log(`[rbac] listening on ${PORT}`));
