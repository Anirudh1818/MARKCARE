import React, { useEffect, useRef, useState } from "react";
import { getEmergencyDisplay } from "../engines/redFlagEngine";
import { getUserInitials, useAuth } from "../lib/authStore";
import { selectActivePermissions } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { WorkspaceRoute } from "../types/mark2";
import { AuthModal } from "./AuthModal";
import { EmergencyModal } from "./EmergencyModal";
import { FloatingAssistantWidget } from "./FloatingAssistantWidget";
import { PrivacyModal } from "./PrivacyModal";

const NAV_ITEMS: Array<{ route: WorkspaceRoute; label: string; icon: string }> = [
  { route: "overview", label: "Overview", icon: "/assets/nav-home.svg" },
  { route: "profile", label: "My profile", icon: "/assets/nav-profile.svg" },
  { route: "reports", label: "Test reports", icon: "/assets/nav-reports.svg" },
  { route: "nutrition", label: "Nutrition plan", icon: "/assets/nav-nutrition.svg" },
  { route: "doctors", label: "Find a doctor", icon: "/assets/nav-doctors.svg" },
  { route: "messages", label: "Messages & access", icon: "/assets/nav-messages.svg" },
  { route: "assistant", label: "MarkCare assistant", icon: "/assets/nav-assistant.svg" },
];

const ROUTE_TITLES: Record<WorkspaceRoute, string> = {
  overview: "Welcome to MarkCare",
  profile: "My profile",
  reports: "Test reports",
  nutrition: "Nutrition plan",
  doctors: "Find a doctor",
  messages: "Messages & access",
  assistant: "MarkCare assistant",
  clinician: "MarkCare Clinician Portal",
};

const DOCTOR_NAV_ITEMS: Array<{ route: WorkspaceRoute; label: string; icon: string }> = [
  { route: "clinician", label: "Shared Patients & Chats", icon: "/assets/nav-messages.svg" },
  { route: "profile", label: "Doctor Profile", icon: "/assets/nav-profile.svg" },
];

interface Props {
  route: WorkspaceRoute;
  navigate: (route: WorkspaceRoute) => void;
  doctorPatientPreview?: boolean;
  onToggleDoctorPatientPreview?: (preview: boolean) => void;
  children: React.ReactNode;
}

export const Shell: React.FC<Props> = ({
  route,
  navigate,
  doctorPatientPreview = false,
  onToggleDoctorPatientPreview,
  children,
}) => {
  const { state, updateProfile } = useWorkspace();
  const { user, openAuthModal, signOut, authToast, clearAuthToast } = useAuth();
  const isDoctorPortal = user?.role === "doctor" && !doctorPatientPreview;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [accountMenuOpen]);

  const reportCount = state.reports.length;
  const grantCount = selectActivePermissions(state).length;
  const emergency = getEmergencyDisplay(
    state.profile.emergencyRegion,
    state.profile.customEmergencyNumber,
    state.profile.emergencyArea
  );

  const isDark =
    state.profile.themeMode === "dark" ||
    (state.profile.themeMode === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  const handleNav = (target: WorkspaceRoute) => {
    navigate(target);
    setDrawerOpen(false);
    setAccountMenuOpen(false);
  };

  const firstName = user ? user.fullName.trim().split(/\s+/)[0] : "";

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <div
        className={`sidebar-backdrop ${drawerOpen ? "open" : ""}`}
        onClick={() => setDrawerOpen(false)}
      />

      <aside className={`sidebar ${drawerOpen ? "open" : ""}`} aria-label="Workspace sidebar">
        <div className="brand-row">
          <button type="button" className="brand" onClick={() => handleNav("overview")}>
            <img src="/assets/mark.svg" alt="MarkCare logo" />
            <span>
              <span className="brand-wordmark">
                Mark<span className="brand-accent">Care</span>
              </span>
              <span className="brand-sub">
                {isDoctorPortal ? "DOCTOR WORKSPACE" : "BIOMARKER WORKSPACE"}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="drawer-close-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
          >
            ✕
          </button>
        </div>

        <p className="nav-section-label">
          {isDoctorPortal ? "Doctor portal" : "Your workspace"}
        </p>
        <nav className="sidebar-nav" aria-label={isDoctorPortal ? "Doctor navigation" : "Patient navigation"}>
          {(isDoctorPortal ? DOCTOR_NAV_ITEMS : NAV_ITEMS).map((item) => {
            const badge =
              item.route === "reports" && reportCount > 0
                ? String(reportCount)
                : (item.route === "messages" || item.route === "clinician") && grantCount > 0
                ? String(grantCount)
                : null;
            return (
              <button
                key={item.route}
                type="button"
                className="nav-item"
                aria-current={route === item.route ? "page" : undefined}
                onClick={() => handleNav(item.route)}
              >
                <span className="nav-item-left">
                  <span
                    className="nav-item-icon"
                    style={{
                      maskImage: `url(${item.icon})`,
                      WebkitMaskImage: `url(${item.icon})`,
                    }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {badge && (
                  <span
                    className={`nav-badge ${
                      item.route === "messages" || item.route === "clinician" ? "emerald" : "active"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="status-pill-btn"
            onClick={() => setPrivacyOpen(true)}
            aria-label="Inspect local browser privacy boundary"
          >
            <span className="status-dot" aria-hidden="true" />
            <span>{isDoctorPortal ? "Private · Clinical Review" : "Private · Local Browser"}</span>
          </button>

          {isDoctorPortal ? (
            <>
              <button
                type="button"
                className="clinician-portal-btn"
                onClick={() => {
                  onToggleDoctorPatientPreview?.(true);
                  handleNav("overview");
                }}
              >
                <span>Switch to Patient View</span>
                <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className="clinician-portal-btn"
                style={{ color: "var(--danger)" }}
                onClick={() => {
                  onToggleDoctorPatientPreview?.(false);
                  signOut();
                  handleNav("overview");
                }}
              >
                <span>Sign out</span>
                <span aria-hidden="true">↗</span>
              </button>
            </>
          ) : user?.role === "doctor" && doctorPatientPreview ? (
            <button
              type="button"
              className="clinician-portal-btn"
              onClick={() => {
                onToggleDoctorPatientPreview?.(false);
                handleNav("clinician");
              }}
            >
              <span>← Back to Doctor Portal</span>
            </button>
          ) : (
            <button
              type="button"
              className="clinician-portal-btn"
              aria-current={route === "clinician" ? "page" : undefined}
              onClick={() => handleNav("clinician")}
            >
              <span>Clinician portal</span>
              <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
      </aside>

      <main id="main-content" className="main-area">
        <header className="top-header">
          <div className="top-header-left">
            <button
              type="button"
              className="mobile-menu-btn no-print"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              ☰ Menu
            </button>
            <div>
              <p className="eyebrow">
                {isDoctorPortal || route === "clinician"
                  ? "MARKCARE CLINICIAN PORTAL"
                  : "PERSONAL HEALTH WORKSPACE"}
              </p>
              <h1 className="page-title">
                {isDoctorPortal && route === "profile" ? "Doctor Profile" : ROUTE_TITLES[route]}
              </h1>
            </div>
          </div>

          <div className="header-controls no-print">
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={() => updateProfile({ themeMode: isDark ? "light" : "dark" })}
              aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
            >
              {isDark ? "☀ Light mode" : "☾ Dark mode"}
            </button>

            {user ? (
              <div className="header-account-wrap" ref={menuRef}>
                <button
                  type="button"
                  className="header-account-pill"
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                >
                  <span className="header-avatar" aria-hidden="true">
                    {getUserInitials(user.fullName)}
                  </span>
                  <span className="header-account-name">{firstName}</span>
                  <span className={`header-role-tag ${user.role}`}>
                    {user.role === "doctor" ? "Doctor" : "Patient"}
                  </span>
                </button>
                {accountMenuOpen && (
                  <div className="header-account-menu" role="menu">
                    <div className="header-account-meta">
                      <strong>{user.fullName}</strong>
                      <span className="small muted">{user.email}</span>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="header-menu-item"
                      onClick={() => handleNav("profile")}
                    >
                      My profile
                    </button>
                    {user.role === "doctor" && (
                      <button
                        type="button"
                        role="menuitem"
                        className="header-menu-item"
                        onClick={() => handleNav("clinician")}
                      >
                        Clinician portal ↗
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="header-menu-item danger"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        signOut();
                      }}
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="header-signin-btn"
                onClick={() => openAuthModal("signin", route === "clinician" ? "doctor" : "patient")}
              >
                Sign in
              </button>
            )}

            <button
              type="button"
              className="emergency-pill"
              onClick={() => setEmergencyOpen(true)}
            >
              <span aria-hidden="true">●</span>
              <span>{emergency.displayText}</span>
            </button>
          </div>
        </header>

        {authToast && (
          <div className="auth-toast no-print" role="status">
            <span>{authToast}</span>
            <button type="button" className="auth-toast-close" aria-label="Dismiss message" onClick={clearAuthToast}>
              ✕
            </button>
          </div>
        )}

        {children}

        <footer className="app-footer">
          <strong>Emergency?</strong> {emergency.displayText} ({emergency.label}). No automatic hospital contact, location sharing or ambulance dispatch is currently available.{" "}
          <a href={emergency.guidanceUrl} target="_blank" rel="noopener noreferrer">
            Official guidance
          </a>
          <br />
          MarkCare · Metabolic Analysis, Reports &amp; Knowledge. Development-stage workspace — use only non-sensitive, de-identified data. Assessments require clinician verification.
        </footer>
      </main>

      <AuthModal />
      <EmergencyModal open={emergencyOpen} onClose={() => setEmergencyOpen(false)} />
      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      {!isDoctorPortal && <FloatingAssistantWidget route={route} navigate={navigate} />}
    </div>
  );
};
