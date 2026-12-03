import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { isObjectIdOrHexString } from "mongoose";
import { Role, ROLES } from "../constants/roles";
import User from "../models/users";
import { authenticateStratagemSession, STRATAGEM_COOKIE } from "./stratagemSession";

export type AuthenticatedRequest = Request & {
  user?: JwtPayload & { role: Role; userId?: string; teamId?: string };
  stratagemAccount?: { _id: string; role: Role; email?: string; name?: string; simulationIds: string[] };
};

const roles: ReadonlySet<unknown> = new Set(Object.values(ROLES));

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const [, token] = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "") ?? [];

  if (!token) {
    const endpoint = process.env.STRATAGEM_SSO_ME_URL;
    if (!req.headers.authorization && endpoint && typeof req.cookies?.[STRATAGEM_COOKIE] === "string") {
      await authenticateStratagemSession(req, res, next, endpoint);
      return;
    }
    res.status(401).json({ message: "Unauthorized." });
    return;
  }

  let decoded: string | JwtPayload;
  try {
    decoded = jwt.verify(
      token,
      process.env.JWT_SECRET as string
    );
  } catch {
    res.status(401).json({ message: "Invalid or expired session." });
    return;
  }

  if (!decoded || typeof decoded !== "object" || !roles.has(decoded.role)) {
    res.status(401).json({ message: "Invalid session." });
    return;
  }

  // Team passkey tokens are issued for a team slot. Staff tokens must name
  // a real account, and its role must still match the one at sign-in.
  if (decoded.role === ROLES.TEAM) {
    if (!isObjectIdOrHexString(decoded.teamId)) {
      res.status(401).json({ message: "Invalid team session." });
      return;
    }
  } else {
    const userId = decoded.userId ?? decoded.id;
    if (!isObjectIdOrHexString(userId)) {
      res.status(401).json({ message: "Invalid staff session." });
      return;
    }

    try {
      const user = await User.findById(userId).select("role").lean();
      if (!user || user.role !== decoded.role) {
        res.status(401).json({ message: "Staff session is no longer valid." });
        return;
      }
    } catch (error) {
      next(error);
      return;
    }

    decoded.userId = String(userId);
    decoded.id = String(userId);
  }

  (req as AuthenticatedRequest).user = decoded as AuthenticatedRequest["user"];
  next();
};
