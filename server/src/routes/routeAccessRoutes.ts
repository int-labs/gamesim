import { Router, Request, Response, NextFunction } from "express";
import { authenticate, AuthenticatedRequest } from "../middleware/authentication";
import { deleteRouteAccess, getRouteAccess, putRouteAccess } from "../controllers/routeAccessController";

const router = Router();
router.use(authenticate);
router.use((req: Request, res: Response, next: NextFunction) => {
  if ((req as AuthenticatedRequest).stratagemAccount?.role !== "admin") {
    res.status(403).json({ message: "Stratagem administrators only." });
    return;
  }
  next();
});
router.get("/:userId", getRouteAccess);
router.put("/:userId", putRouteAccess);
router.delete("/:userId", deleteRouteAccess);

export default router;
