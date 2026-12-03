import { useEffect, useState, type FormEvent } from "react";
import {
  Alert, AppShell, Button, Card, PageHeader, PasswordField, Sidebar, SidebarHeader,
  SidebarItem, SidebarNav, SidebarSection, Text, TextField, Wordmark,
} from "@stratagem/design-system";
import { getCurrentUser, loginWithStaffCredentials, setAuthToken, useStratagemSession } from "./api";
import SimulationsPage from "./pages/SimulationsPage";
import SimulationTypesPage from "./pages/SimulationTypesPage";
import RoundsPage from "./pages/RoundsPage";
import TeamsPage from "./pages/TeamsPage";
import UsersPage from "./pages/UsersPage";
import SegmentsPage from "./pages/SegmentsPage";
import ProductsPage from "./pages/ProductsPage";
import DriversPage from "./pages/DriversPage";
import InitiativesPage from "./pages/InitiativesPage";
import DecisionsPage from "./pages/DecisionsPage";
import ParamListPage from "./pages/ParamListPage";
import ProjectionsPage from "./pages/ProjectionsPage";
import ResultsPage from "./pages/ResultsPage";
import RoundDebriefPage from "./pages/RoundDebriefPage";
import DebriefChartsPage from "./pages/DebriefChartsPage";
import ChartGalleryPage from "./pages/ChartGalleryPage";
import BaseDataPage from "./pages/BaseDataPage";
import ImageAssetsPage from "./pages/ImageAssetsPage";
import ProductFieldsPage from "./pages/ProductFieldsPage";
import GlobalInputsPage from "./pages/GlobalInputsPage";
import PlayerConfigPage from "./pages/PlayerConfigPage";
import LeaderboardConfigPage from "./pages/LeaderboardConfigPage";
import MainSimPage from "./pages/MainSimPage";

type View =
  | "simulations"
  | "simulation-types"
  | "rounds"
  | "teams"
  | "users"
  | "segments"
  | "products"
  | "product-fields"
  | "drivers"
  | "global-inputs"
  | "initiatives"
  | "decisions"
  | "param-list"
  | "projections"
  | "results"
  | "base-data"
  | "sim-page"
  | "image-assets"
  | "player-config"
  | "leaderboard-config"
  | "round-debrief"
  | "debrief-charts"
  | "chart-gallery";

const NAV: { label: string; view: View }[] = [
  { label: "Simulations", view: "simulations" },
  { label: "Simulation Types", view: "simulation-types" },
  { label: "Rounds", view: "rounds" },
  { label: "Teams", view: "teams" },
  { label: "Users", view: "users" },
  { label: "Segments", view: "segments" },
  { label: "Products", view: "products" },
  { label: "Product Fields", view: "product-fields" },
  { label: "Drivers", view: "drivers" },
  { label: "Global Inputs", view: "global-inputs" },
  { label: "Initiatives", view: "initiatives" },
  { label: "Decisions", view: "decisions" },
  { label: "Param List", view: "param-list" },
  { label: "Projections", view: "projections" },
  { label: "Results", view: "results" },
  // Narrowest audience first: developer, then operator, then facilitator.
  { label: "Chart Gallery", view: "chart-gallery" },
  { label: "Debrief Charts", view: "debrief-charts" },
  { label: "Round Debrief", view: "round-debrief" },
  { label: "Base Data", view: "base-data" },
  { label: "Image Assets", view: "image-assets" },
  { label: "Player Config", view: "player-config" },
  { label: "Leaderboard Config", view: "leaderboard-config" },
  { label: "Sim Page (Preview)", view: "sim-page" },
];

type StaffRole = "admin" | "operator" | "client";
type StaffUser = { email?: string; role: StaffRole; [key: string]: unknown };

const SESSION_KEY = "gamesim.staff.session";
const OPERATOR_VIEWS = new Set<View>([
  "simulations", "rounds", "teams", "users", "decisions", "projections", "results",
  "debrief-charts", "round-debrief",
]);
const SHARED_STAFF_VIEWS = new Set<View>(["simulations", "rounds", "teams", "results"]);

const responseBody = (response: any) => response?.data?.data ?? response?.data;
const responseUser = (response: any) => {
  const body = responseBody(response);
  return body?.user ?? body;
};
const isStaffUser = (value: any): value is StaffUser =>
  value && (value.role === "admin" || value.role === "operator" ||
    (useStratagemSession && value.role === "client"));

export default function App() {
  const [view, setView] = useState<View>("simulations");
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    const token = useStratagemSession ? null : sessionStorage.getItem(SESSION_KEY);
    if (!token && !useStratagemSession) {
      setCheckingSession(false);
      return;
    }

    setAuthToken(token);
    getCurrentUser()
      .then((response) => {
        const currentUser = responseUser(response);
        if (isStaffUser(currentUser)) setUser(currentUser);
        else {
          sessionStorage.removeItem(SESSION_KEY);
          setAuthToken(null);
          setLoginError("This account does not have access to Gamesim Admin.");
        }
      })
      .catch((error: any) => {
        sessionStorage.removeItem(SESSION_KEY);
        setAuthToken(null);
        setLoginError(error?.response?.data?.message ?? "Your session has expired. Sign in again.");
      })
      .finally(() => setCheckingSession(false));
  }, []);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const response = await loginWithStaffCredentials(email.trim(), password);
      const body = responseBody(response);
      const token = body?.token ?? response?.data?.token;
      if (!token || typeof token !== "string") throw new Error("The server did not return a staff session.");

      setAuthToken(token);
      const currentUser = responseUser(await getCurrentUser());
      if (!isStaffUser(currentUser)) {
        setAuthToken(null);
        setLoginError("This console is available to admin and operator accounts.");
        return;
      }

      sessionStorage.setItem(SESSION_KEY, token);
      setUser(currentUser);
      setPassword("");
      setView("simulations");
    } catch (error: any) {
      setAuthToken(null);
      sessionStorage.removeItem(SESSION_KEY);
      setLoginError(error?.response?.data?.message ?? error?.message ?? "Sign in failed.");
    } finally {
      setLoggingIn(false);
    }
  };

  const signOut = () => {
    setAuthToken(null);
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
    setView("simulations");
    setEmail("");
    setPassword("");
    setLoginError("");
  };

  const operatorMode = user?.role === "operator";
  const clientMode = user?.role === "client";
  const cohortScoped = useStratagemSession && (operatorMode || clientMode);
  const visibleNav = cohortScoped ? NAV.filter(({ view }) =>
    SHARED_STAFF_VIEWS.has(view) || (operatorMode && view === "round-debrief")
  ) : operatorMode ? NAV.filter(({ view }) => OPERATOR_VIEWS.has(view)) : NAV;

  const renderView = () => {
    switch (view) {
      case "simulations": return <SimulationsPage operatorMode={operatorMode} cohortScoped={cohortScoped} readOnly={clientMode} />;
      case "simulation-types": return <SimulationTypesPage />;
      case "rounds": return <RoundsPage operatorMode={operatorMode} clientMode={clientMode} />;
      case "teams": return <TeamsPage readOnly={operatorMode && !cohortScoped} cohortScoped={cohortScoped} />;
      case "users": return <UsersPage readOnly={operatorMode} />;
      case "segments": return <SegmentsPage />;
      case "products": return <ProductsPage />;
      case "drivers": return <DriversPage />;
      case "initiatives": return <InitiativesPage />;
      case "decisions": return <DecisionsPage readOnly={operatorMode} />;
      case "param-list": return <ParamListPage />;
      case "projections": return <ProjectionsPage readOnly={operatorMode} />;
      case "results": return <ResultsPage cohortScoped={cohortScoped} />;
      case "chart-gallery": return <ChartGalleryPage />;
      case "debrief-charts": return <DebriefChartsPage />;
      case "round-debrief": return <RoundDebriefPage />;
      case "base-data": return <BaseDataPage />;
      case "image-assets": return <ImageAssetsPage />;
      case "product-fields": return <ProductFieldsPage />;
      case "global-inputs": return <GlobalInputsPage />;
      case "player-config": return <PlayerConfigPage />;
      case "leaderboard-config": return <LeaderboardConfigPage />;
      case "sim-page": return <MainSimPage />;
    }
  };

  if (checkingSession) {
    return <main className="min-h-screen bg-surface-page p-6"><Text>Checking staff session…</Text></main>;
  }

  if (!user && useStratagemSession) {
    return (
      <main className="min-h-screen bg-surface-page p-6">
        <PageHeader title="Gamesim Admin" />
        {loginError && <Alert tone="danger">{loginError}</Alert>}
        <a href="/" target="_top">Open Stratagem Console</a>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-surface-page p-6">
        <div className="mx-auto flex max-w-lg flex-col gap-4 pt-12">
          <PageHeader title="Gamesim Admin" description="Sign in with your staff account to continue." />
          {loginError && <Alert tone="danger">{loginError}</Alert>}
          <Card>
            <form className="flex flex-col gap-4" onSubmit={handleLogin}>
              <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
              <PasswordField label="Password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <Button className="self-start" type="submit" disabled={loggingIn || !email.trim() || !password}>
                {loggingIn ? "Signing in…" : "Sign in"}
              </Button>
            </form>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      mobileBrand={<Wordmark>intlabs.</Wordmark>}
      sidebar={
        <Sidebar>
          <SidebarHeader brand={<Wordmark>intlabs.</Wordmark>} />
          <SidebarNav>
            <SidebarSection>
              {visibleNav.map(({ label, view: v }) => (
                <SidebarItem
                  key={v}
                  label={label}
                  active={view === v}
                  // A link, so choosing it closes the small-screen menu; preventDefault keeps the URL unchanged
                  href={`#${v}`}
                  onClick={(e) => {
                    e.preventDefault();
                    setView(v);
                  }}
                />
              ))}
            </SidebarSection>
          </SidebarNav>
        </Sidebar>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-card px-4 py-3">
        <Text as="span" tone="muted">{user.email ?? "Staff account"} · {user.role}</Text>
        {!useStratagemSession && <Button variant="outline" size="sm" onClick={signOut}>Sign out</Button>}
      </div>
      {renderView()}
    </AppShell>
  );
}
