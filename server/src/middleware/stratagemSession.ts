import type { NextFunction, Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { ROLES } from "../constants/roles";
import type { AuthenticatedRequest } from "./authentication";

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
      user?: { _id?: string; role?: string; email?: string; name?: string; status?: string };
    };
    // Start with platform admins. Operator/client grants must be enforced
    // on Gamesim resources before their shared sessions can be accepted.
    if (!user || !isObjectIdOrHexString(user._id) || user.role !== ROLES.ADMIN || user.status === "suspended") {
      res.status(403).json({ message: "Gamesim SSO is available to Stratagem admins." });
      return;
    }
    const id = String(user._id);
    req.user = { userId: id, role: ROLES.ADMIN };
    req.stratagemAccount = { _id: id, role: ROLES.ADMIN, email: user.email, name: user.name };
  } catch {
    res.status(503).json({ message: "Could not check your Stratagem session. Try again shortly." });
    return;
  }
  next();
}
