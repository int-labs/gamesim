import { NextFunction, Request, Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { ROLES } from "../constants/roles";
import Team from "../models/teams";
import type { AuthenticatedRequest } from "./authentication";

export const authorizeTeamSubmission = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  if (!user) {
    res.status(401).json({ message: "Unauthorized." });
    return;
  }
  if (user.role === ROLES.ADMIN || user.role === ROLES.OPERATOR) {
    next();
    return;
  }

  const { teamId, simulationId } = req.body ?? {};
  if (
    user.role !== ROLES.TEAM ||
    teamId !== user.teamId ||
    !isObjectIdOrHexString(simulationId)
  ) {
    res.status(403).json({ message: "Access denied." });
    return;
  }

  try {
    // Use the team record because older passkey tokens omit simulationId.
    if (!(await Team.exists({ _id: user.teamId, simulationId }))) {
      res.status(403).json({ message: "Access denied." });
      return;
    }
  } catch (error) {
    next(error);
    return;
  }
  next();
};
