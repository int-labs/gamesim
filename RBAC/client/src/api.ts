import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from "axios";

// Both are same-origin paths: the router serves them in production, the Vite proxy in development.
const platform = axios.create({ baseURL: "/platform/api/v1", withCredentials: true });
const access = axios.create({ baseURL: "/api/route-access", withCredentials: true });

let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };

// One renewal at a time; concurrent 401s wait on the same one.
let renewing: Promise<boolean> | null = null;
function renewSession(): Promise<boolean> {
  renewing ??= platform.post("/auth/refresh")
    .then(() => true)
    // 409 means another tab just renewed it; the browser already holds the new cookie.
    .catch((e: AxiosError) => e.response?.status === 409)
    .finally(() => { renewing = null; });
  return renewing;
}

const AUTH_CALLS = ["/auth/login", "/auth/refresh", "/auth/logout"];

// On a 401, renew the platform session once and retry; if that fails, the user is signed out.
function retryAfterRenewal(client: AxiosInstance) {
  client.interceptors.response.use(undefined, async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = client === platform && AUTH_CALLS.includes(original?.url ?? "");
    if (error.response?.status !== 401 || !original || original._retried || isAuthCall) throw error;
    original._retried = true;
    if (await renewSession()) return client(original);
    onSignedOut();
    throw error;
  });
}
retryAfterRenewal(platform);
retryAfterRenewal(access);

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  status: string;
}

export interface Person extends SessionUser {}

export type AccessRole = "admin" | "operator";

export interface AccessRoutes {
  role_name: AccessRole;
  routes: string[];
}

export interface RouteAccessConfig {
  user_id: string;
  access_routes: AccessRoutes | null;
}

// The signed-in person, or null when there is no session to renew.
export async function currentUser(): Promise<SessionUser | null> {
  try {
    const res = await platform.get<{ user: SessionUser }>("/me");
    return res.data.user;
  } catch (e) {
    if ((e as AxiosError).response?.status === 401) return null;
    throw e;
  }
}

export async function login(email: string, password: string): Promise<SessionUser> {
  const res = await platform.post<{ user: SessionUser }>("/auth/login", { email, password });
  return res.data.user;
}

export async function logout(): Promise<void> {
  await platform.post("/auth/logout");
}

// The platform pages at 200 at most; one page covers the staff list.
export const getPeople = () =>
  platform.get<{ people: Person[]; total: number }>("/accounts", { params: { pageSize: 200 } });

export const getRouteAccess = (userId: string) => access.get<RouteAccessConfig>(`/${userId}`);
export const putRouteAccess = (userId: string, body: AccessRoutes) => access.put<RouteAccessConfig>(`/${userId}`, body);
export const deleteRouteAccess = (userId: string) => access.delete(`/${userId}`);

// The platform answers { error, code }, the RBAC server { message }.
export function errorText(e: any, fallback: string): string {
  return e?.response?.data?.error ?? e?.response?.data?.message ?? e?.message ?? fallback;
}
