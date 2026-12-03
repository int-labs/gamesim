import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { MotionProvider, Text } from "@stratagem/design-system";
import LoginView from "./LoginView";
import RbacPage from "./RbacPage";
import { currentUser, setSignedOutHandler, type SessionUser } from "./api";
import "./index.css";

// undefined while the session is being checked, null when signed out.
function RbacApp() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);

  useEffect(() => {
    setSignedOutHandler(() => setUser(null));
    currentUser().then(setUser).catch(() => setUser(null));
  }, []);

  if (user === undefined) return <Text tone="muted" className="p-8">Checking your session…</Text>;
  return user
    ? <RbacPage user={user} onSignedOut={() => setUser(null)} />
    : <LoginView onSignedIn={setUser} />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MotionProvider>
      <RbacApp />
    </MotionProvider>
  </React.StrictMode>
);
