import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider, useAuth } from "./lib/authStore";
import { getScopeKey, type WorkspaceScope } from "./store/persistence";
import { WorkspaceProvider } from "./store/workspaceStore";
import "./styles/tokens.css";
import "./styles/layout.css";

/**
 * Forces a full React unmount + fresh namespaced hydration whenever the auth user or role changes,
 * eliminating all cross-account in-memory state bleed.
 */
const ScopedWorkspaceRoot: React.FC = () => {
  const { user } = useAuth();
  const scope: WorkspaceScope = !user
    ? { role: "guest", uid: null }
    : user.role === "doctor"
    ? { role: "doctor", uid: user.id }
    : { role: "patient", uid: user.id };
  const scopeKey = getScopeKey(scope);

  return (
    <WorkspaceProvider key={scopeKey} scope={scope}>
      <App />
    </WorkspaceProvider>
  );
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <ScopedWorkspaceRoot />
    </AuthProvider>
  </React.StrictMode>
);
