import type { RequestHandler, Router } from "express";

export const ROLE_AUTHORIZATION_GUARD: unique symbol = Symbol("roleAuthorizationGuard");

export type RoleAuthorizationHandler = RequestHandler & {
  [ROLE_AUTHORIZATION_GUARD]?: true;
};

const knownRoutes = new Set<string>();
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const ALWAYS_AVAILABLE = new Set([
  "GET /api/auth/me",
  "GET /api/users/me",
  "GET /api/users/me/bootstrap",
  "POST /api/auth/login",
  "POST /api/auth/login/passkey",
  "POST /api/auth/logout",
  "POST /api/auth/refresh",
  "POST /api/users/login",
  "POST /api/users/login-passkey",
  "GET /api/health",
]);

export interface RouteRule {
  method: string;
  path: string;
  key: string;
  entry: string;
}

export function normalizeRoutePath(path: string): string {
  const segments = path.trim().split("/").filter(Boolean);
  return segments.length ? "/" + segments.join("/") : "/";
}

export function parseRouteRule(value: unknown): RouteRule | null {
  if (typeof value !== "string") return null;
  const entry = value.trim();
  const split = entry.indexOf(" ");
  if (split < 1 || entry.indexOf(" ", split + 1) !== -1) return null;

  const method = entry.slice(0, split).toUpperCase();
  const rawPath = entry.slice(split + 1);
  if (!METHODS.has(method) || !rawPath.startsWith("/api/") || /[\s?#]/.test(rawPath)) {
    return null;
  }
  const path = normalizeRoutePath(rawPath);
  const key = method + " " + path;

  return { method, path, key, entry: key };
}

export function isAlwaysAvailableRoute(method: string, path: string): boolean {
  return ALWAYS_AVAILABLE.has(method.toUpperCase() + " " + normalizeRoutePath(path));
}

export function hasKnownRoute(key: string): boolean {
  return knownRoutes.has(key);
}

export function listKnownRoutes(): string[] {
  return [...knownRoutes].sort();
}

function fullApiPath(prefix: string, routePath: string): string {
  const parts = ["api", prefix, routePath]
    .flatMap((part) => part.split("/"))
    .filter(Boolean);
  return "/" + parts.join("/");
}

/**
 * Mount a normal API router and add the route policy after any existing
 * authorize() middleware but before the endpoint handler. Express has already
 * selected req.route by then, so policy checks use the canonical route pattern.
 */
export function mountApiRouter(
  root: Router,
  prefix: string,
  mounted: Router,
  policy: RequestHandler
): void {
  root.use(prefix, mounted);

  const layers = (mounted as unknown as { stack?: Array<any> }).stack ?? [];
  for (const layer of layers) {
    const route = layer?.route;
    if (!route || !Array.isArray(route.stack)) continue;

    const paths = Array.isArray(route.path) ? route.path : [route.path];
    const methods = Object.keys(route.methods ?? {}).map((method) => method.toUpperCase());
    const guardedPaths = new Set<string>();

    for (const method of methods) {
      if (!METHODS.has(method)) continue;
      for (const routePath of paths) {
        if (typeof routePath !== "string") continue;
        const path = normalizeRoutePath(fullApiPath(prefix, routePath));
        if (isAlwaysAvailableRoute(method, path)) continue;
        const key = method + " " + path;
        knownRoutes.add(key);
        guardedPaths.add(key);
      }
    }

    if (!guardedPaths.size || route.stack.some((item: any) => item.handle === policy)) continue;

    const roleGuardIndex = route.stack.reduce(
      (found: number, item: any, index: number) =>
        item.handle?.[ROLE_AUTHORIZATION_GUARD] ? index : found,
      -1
    );
    const insertAt = roleGuardIndex >= 0 ? roleGuardIndex + 1 : 0;
    const previousAll = route.methods._all;
    const priorLength = route.stack.length;
    route.all(policy);
    const policyLayer = route.stack.pop();
    if (previousAll === undefined) delete route.methods._all;
    else route.methods._all = previousAll;
    if (policyLayer) route.stack.splice(insertAt, 0, policyLayer);
    else route.stack.length = priorLength;
  }
}
