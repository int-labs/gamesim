import { NextFunction, Request, Response } from "express";
import { Role } from "../constants/roles";
import { ROLE_AUTHORIZATION_GUARD, RoleAuthorizationHandler } from "../services/routeAccessCatalog";
import type { AuthenticatedRequest } from "./authentication";

export const authorize = (allowedRoles: readonly Role[], additionalStratagemRoles: readonly Role[] = []) => {
  const guard: RoleAuthorizationHandler = (req: Request, res: Response, next: NextFunction) => {
    const { user, stratagemAccount } = req as AuthenticatedRequest;
    if (!user) {
      res.status(401).json({ message: "Unauthorized." });
      return;
    }
    if (!allowedRoles.includes(user.role) && !(stratagemAccount && additionalStratagemRoles.includes(user.role))) {
      res.status(403).json({ message: "Access denied." });

      return;
    }
    next();
  };
  guard[ROLE_AUTHORIZATION_GUARD] = true;
  return guard;
};
