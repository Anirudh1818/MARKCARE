import React, { useEffect, useRef, useState } from "react";
import { Shell } from "./components/Shell";
import type { SpecialistRecommendation } from "./engines/reportExplanationEngine";
import { useAuth } from "./lib/authStore";
import { fetchWorkspaceFromCloud, syncWorkspaceToCloud } from "./lib/firestoreSync";
import { AssistantPage } from "./pages/AssistantPage";
import { ClinicianPortalPage } from "./pages/ClinicianPortalPage";
import { DoctorLoginPage } from "./pages/DoctorLoginPage";
import { DoctorsPage } from "./pages/DoctorsPage";
import { MessagesAccessPage } from "./pages/MessagesAccessPage";
import { NutritionPage } from "./pages/NutritionPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ReportsPage } from "./pages/ReportsPage";
import { resolvePatientDisplayName, useWorkspace } from "./store/workspaceStore";
import type { ClinicianListing, WorkspaceRoute } from "./types/mark2";

const VALID_ROUTES: WorkspaceRoute[] = [
  "overview",
  "profile",
  "reports",
  "nutrition",
  "doctors",
  "messages",
  "assistant",
  "clinician",
  "doctor-login",
];

function readRouteFromHash(): WorkspaceRoute {
  const raw = window.location.hash.replace(/^#\/?/, "").trim().toLowerCase();
  return VALID_ROUTES.includes(raw as WorkspaceRoute) ? (raw as WorkspaceRoute) : "overview";
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, maxWidth: 680, margin: "0 auto" }}>
          <h1>Something went wrong in MarkCare</h1>
          <p>{this.state.error.message}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => this.setState({ error: null })}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const { state, hydrated, updateProfile } = useWorkspace();
  const { user } = useAuth();
  const [route, setRoute] = useState<WorkspaceRoute>(readRouteFromHash);
  const [selectedClinician, setSelectedClinician] = useState<ClinicianListing | null>(null);
  const [doctorPreset, setDoctorPreset] = useState<SpecialistRecommendation | null>(null);
  const hydratedCloudUidRef = useRef<string | null>(null);
  const prevAuthKeyRef = useRef<string>("");

  const navigate = (next: WorkspaceRoute) => {
    setRoute(next);
    window.location.hash = next === "overview" ? "" : `#/${next}`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Auto-route Doctors straight into the dedicated Doctor Portal on sign-in / sign-up
  useEffect(() => {
    const nextKey = user ? `${user.id}:${user.role}` : "";
    if (nextKey !== prevAuthKeyRef.current) {
      prevAuthKeyRef.current = nextKey;
      if (user?.role === "doctor") {
        navigate("clinician");
      } else if (user?.role === "patient" && route === "clinician") {
        navigate("overview");
      }
    }
  }, [user?.id, user?.role]);

  // Auto-sync signed-in Patient displayName from account fullName when still empty or placeholder
  useEffect(() => {
    if (!hydrated || !user || user.role !== "patient" || !user.fullName.trim()) return;
    const nextName = resolvePatientDisplayName(state.profile.displayName, user.fullName);
    if (nextName !== state.profile.displayName) {
      updateProfile({ displayName: nextName });
    }
  }, [hydrated, user?.id, user?.role, user?.fullName, state.profile.displayName]);

  // Pull cloud profile baseline ONLY for signed-in Patients (NEVER for Doctors or Guests!)
  useEffect(() => {
    if (!hydrated || user?.authProvider !== "firebase" || user.role !== "patient") return;
    if (hydratedCloudUidRef.current === user.id) return;
    hydratedCloudUidRef.current = user.id;
    void fetchWorkspaceFromCloud(user.id).then((remote) => {
      if (remote?.profile && state.reports.length === 0) {
        updateProfile(remote.profile);
      }
      if (state.reports.length > 0 || state.activeNutritionChart) {
        void syncWorkspaceToCloud(user.id, state);
      }
    });
  }, [hydrated, user?.id, user?.authProvider, user?.role]);

  // Debounced background sync strictly for signed-in Patients (NEVER writes patient workspace to Doctor UIDs!)
  useEffect(() => {
    if (!hydrated || user?.authProvider !== "firebase" || user.role !== "patient") return;
    const timer = window.setTimeout(() => {
      void syncWorkspaceToCloud(user.id, state);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [hydrated, user?.id, user?.authProvider, user?.role, state]);

  useEffect(() => {
    const onHash = () => setRoute(readRouteFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (!hydrated) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        <p className="muted">Loading local MarkCare workspace…</p>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <Shell
        route={route}
        navigate={navigate}
      >
        {route === "overview" && <OverviewPage navigate={navigate} />}
        {route === "profile" && <ProfilePage />}
        {route === "reports" && (
          <ReportsPage
            navigate={navigate}
            onFindDoctors={(rec) => {
              setDoctorPreset(rec);
              navigate("doctors");
            }}
          />
        )}
        {route === "nutrition" && <NutritionPage navigate={navigate} />}
        {route === "doctors" && (
          <DoctorsPage
            navigate={navigate}
            onSelectClinicianForGrant={setSelectedClinician}
            doctorPreset={doctorPreset}
            onClearPreset={() => setDoctorPreset(null)}
          />
        )}
        {route === "messages" && (
          <MessagesAccessPage
            navigate={navigate}
            preselectedClinician={selectedClinician}
          />
        )}
        {route === "assistant" && <AssistantPage navigate={navigate} />}
        {route === "clinician" && <ClinicianPortalPage navigate={navigate} />}
        {route === "doctor-login" && <DoctorLoginPage navigate={navigate} />}
      </Shell>
    </ErrorBoundary>
  );
};

export default App;
