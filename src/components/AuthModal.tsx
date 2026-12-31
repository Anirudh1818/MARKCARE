import React, { useEffect, useState } from "react";
import {
  MARK2_AUTH_SPECIALTIES,
  getFirebaseConfig,
  useAuth,
  type AuthRole,
  type DoctorConsultMode,
  type PendingDoctorGoogleProfile,
} from "../lib/authStore";
import { useWorkspace } from "../store/workspaceStore";
import { US_EMERGENCY_AREAS } from "../types/mark2";

export const AuthModal: React.FC = () => {
  const {
    user,
    authModal,
    openAuthModal,
    closeAuthModal,
    signIn,
    signInWithGoogle,
    createAccount,
    completePendingGoogleDoctor,
    cancelPendingGoogleDoctor,
    signOutAsync,
    firebaseConfigured,
  } = useAuth();
  const { state, updateProfile } = useWorkspace();

  const isDoctorLocked = Boolean(authModal.lockRole && authModal.defaultRole === "doctor");
  const isSwitchingFromPatient = user?.role === "patient" && isDoctorLocked;
  const expectedRole: AuthRole = isDoctorLocked ? "doctor" : "patient";

  const [tab, setTab] = useState<"signin" | "signup">(authModal.tab);
  const [role, setRole] = useState<AuthRole>(authModal.defaultRole);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [specialty, setSpecialty] = useState<string>("Internal Medicine");
  const [clinicName, setClinicName] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [docCity, setDocCity] = useState("");
  const [docState, setDocState] = useState("TX");
  const [docZip, setDocZip] = useState("");
  const [consultMode, setConsultMode] = useState<DoctorConsultMode>("Both");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [conflictRole, setConflictRole] = useState<AuthRole | null>(null);
  const [pendingGoogleDoc, setPendingGoogleDoc] = useState<PendingDoctorGoogleProfile | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (authModal.open) {
      setTab(authModal.tab);
      setRole(authModal.defaultRole);
      setFullName("");
      setEmail("");
      setError("");
      setConflictRole(null);
      setPendingGoogleDoc(null);
      setPassword("");
      setConfirmPassword("");
      setClinicName("");
      setLicenseNumber("");
      setDocCity("");
      setDocZip("");
      setShowPw(false);
    }
  }, [authModal.open, authModal.tab, authModal.defaultRole, authModal.lockRole]);

  const handleClose = () => {
    if (pendingGoogleDoc) {
      void cancelPendingGoogleDoctor();
      setPendingGoogleDoc(null);
    }
    closeAuthModal();
  };

  useEffect(() => {
    if (!authModal.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [authModal.open, pendingGoogleDoc]);

  if (!authModal.open) return null;

  const syncProfileDisplayName = (name: string) => {
    const current = state.profile.displayName.trim();
    if (!current || current === "Patient Demo" || current === "Guest User") {
      updateProfile({ displayName: name });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setConflictRole(null);
    setSubmitting(true);
    try {
      if (pendingGoogleDoc) {
        const res = await completePendingGoogleDoctor(pendingGoogleDoc, {
          fullName,
          specialty,
          licenseNumber,
          city: docCity,
          state: docState,
          zip: docZip,
          clinicName,
          consultationMode: consultMode,
        });
        if (!res.ok) {
          setError(res.error || "Could not complete doctor registration.");
          return;
        }
        setPendingGoogleDoc(null);
        closeAuthModal();
        return;
      }

      if (isSwitchingFromPatient) {
        await signOutAsync();
      }
      if (tab === "signin") {
        const res = await signIn(email, password, expectedRole);
        if (!res.ok) {
          setError(res.error || "Could not sign in.");
          setConflictRole(res.conflictRole ?? null);
          return;
        }
        if (res.user?.role === "patient") {
          syncProfileDisplayName(res.user.fullName);
        }
        closeAuthModal();
      } else {
        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          return;
        }
        if (role === "doctor") {
          if (licenseNumber.trim().length < 4) {
            setError("Please enter your Medical License or NPI number (at least 4 characters).");
            return;
          }
          if (docCity.trim().length < 2) {
            setError("Please enter your practice city so patients can find you.");
            return;
          }
        }
        const res = await createAccount({
          fullName,
          email,
          password,
          role,
          specialty: role === "doctor" ? specialty : undefined,
          clinicName: role === "doctor" ? clinicName : undefined,
          licenseNumber: role === "doctor" ? licenseNumber.trim() : undefined,
          city: role === "doctor" ? docCity.trim() : undefined,
          state: role === "doctor" ? docState : undefined,
          zip: role === "doctor" ? docZip.trim() || undefined : undefined,
          consultationMode: role === "doctor" ? consultMode : undefined,
        });
        if (!res.ok) {
          setError(res.error || "Could not create account.");
          return;
        }
        if (res.user?.role === "patient") {
          syncProfileDisplayName(res.user.fullName);
        }
        closeAuthModal();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="modal-card auth-modal-card">
        <div className="auth-modal-head">
          <div>
            <p className="eyebrow" style={{ marginBottom: 2 }}>
              {role === "doctor" ? "MARKCARE · FOR DOCTORS & CLINICIANS" : "MARKCARE ACCOUNT"}
            </p>
            <h2 id="auth-modal-title" style={{ margin: 0 }}>
              {tab === "signin"
                ? role === "doctor"
                  ? "Doctor Sign In"
                  : "Sign in to MarkCare"
                : role === "doctor"
                ? "Create your Doctor account"
                : "Create your MarkCare account"}
            </h2>
            <p className="small muted" style={{ margin: "3px 0 0" }}>
              {role === "doctor"
                ? "Publish your practice card to Find a Doctor & chat with patients in real time."
                : "Metabolic Analysis, Reports & Knowledge · Know your biomarkers. Own your care."}
            </p>
          </div>
          <button
            type="button"
            className="auth-close-btn"
            aria-label="Close sign in dialog"
            onClick={handleClose}
          >
            ✕
          </button>
        </div>

        {pendingGoogleDoc ? (
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="callout callout-info small" style={{ margin: 0 }}>
              <strong>Complete Doctor Registration</strong> for <strong>{pendingGoogleDoc.email}</strong>. Add your practice details so patients can find you in <strong>Find a doctor</strong>.
            </div>
            <label className="field">
              Full name
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Jordan Ellis"
              />
            </label>
            <div className="field-grid">
              <label className="field">
                Specialty *
                <select value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
                  {MARK2_AUTH_SPECIALTIES.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Medical License / NPI *
                <input
                  type="text"
                  required
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="e.g., 1234567890"
                />
              </label>
            </div>
            <div className="field-grid">
              <label className="field">
                Practice City *
                <input
                  type="text"
                  required
                  value={docCity}
                  onChange={(e) => setDocCity(e.target.value)}
                  placeholder="e.g., Austin"
                />
              </label>
              <label className="field">
                State / Territory *
                <select value={docState} onChange={(e) => setDocState(e.target.value)}>
                  {US_EMERGENCY_AREAS.filter((a) => a.kind !== "nationwide").map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="field-grid">
              <label className="field">
                ZIP Code (optional)
                <input
                  type="text"
                  maxLength={10}
                  value={docZip}
                  onChange={(e) => setDocZip(e.target.value)}
                  placeholder="e.g., 78701"
                />
              </label>
              <label className="field">
                Clinic name (optional)
                <input
                  type="text"
                  value={clinicName}
                  onChange={(e) => setClinicName(e.target.value)}
                  placeholder="Riverview Metabolic Care"
                />
              </label>
            </div>
            {error && (
              <div className="callout callout-danger small" role="alert" style={{ margin: 0 }}>
                {error}
              </div>
            )}
            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: "100%" }}>
              {submitting ? "Publishing…" : "Complete Doctor Registration"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              style={{ width: "100%" }}
              onClick={handleClose}
            >
              Cancel
            </button>
          </form>
        ) : (
        <>
        <div className="auth-tabs" role="tablist" aria-label="Account mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "signin"}
            className={`auth-tab${tab === "signin" ? " active" : ""}`}
            onClick={() => {
              setTab("signin");
              setError("");
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "signup"}
            className={`auth-tab${tab === "signup" ? " active" : ""}`}
            onClick={() => {
              setTab("signup");
              setError("");
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {isSwitchingFromPatient && (
            <div className="callout callout-amber small" role="status" style={{ margin: "0 0 12px" }}>
              Switching to Doctor Login will sign out your current Patient session.
            </div>
          )}

          {tab === "signup" && (
            <>
              {!isDoctorLocked && (
                <div className="auth-role-grid" role="radiogroup" aria-label="Account role">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={role === "patient"}
                    className={`auth-role-pill${role === "patient" ? " active" : ""}`}
                    onClick={() => setRole("patient")}
                  >
                    <strong>Patient</strong>
                    <span className="small muted">Personal health workspace</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={role === "doctor"}
                    className={`auth-role-pill${role === "doctor" ? " active" : ""}`}
                    onClick={() => setRole("doctor")}
                  >
                    <strong>Doctor / Clinician</strong>
                    <span className="small muted">Review shared reports &amp; reply</span>
                  </button>
                </div>
              )}

              <label className="field">
                Full name
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={role === "doctor" ? "Dr. Jordan Ellis" : "Alex Morgan"}
                  autoComplete="name"
                />
              </label>

              {role === "doctor" && (
                <>
                  <div className="field-grid">
                    <label className="field">
                      Specialty
                      <select value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
                        {MARK2_AUTH_SPECIALTIES.map((sp) => (
                          <option key={sp} value={sp}>
                            {sp}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Medical License / NPI *
                      <input
                        type="text"
                        required
                        value={licenseNumber}
                        onChange={(e) => setLicenseNumber(e.target.value)}
                        placeholder="e.g., 1234567890 / MD-TX-4821"
                      />
                    </label>
                  </div>
                  <div className="field-grid">
                    <label className="field">
                      Practice City *
                      <input
                        type="text"
                        required
                        value={docCity}
                        onChange={(e) => setDocCity(e.target.value)}
                        placeholder="e.g., Austin"
                      />
                    </label>
                    <label className="field">
                      State / Territory *
                      <select value={docState} onChange={(e) => setDocState(e.target.value)}>
                        {US_EMERGENCY_AREAS.filter((a) => a.kind !== "nationwide").map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.code} — {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="field-grid">
                    <label className="field">
                      ZIP Code (optional)
                      <input
                        type="text"
                        maxLength={10}
                        value={docZip}
                        onChange={(e) => setDocZip(e.target.value)}
                        placeholder="e.g., 78701"
                      />
                    </label>
                    <label className="field">
                      Consultation mode
                      <select
                        value={consultMode}
                        onChange={(e) => setConsultMode(e.target.value as DoctorConsultMode)}
                      >
                        <option value="Both">Both (In-person &amp; Telehealth)</option>
                        <option value="Telehealth">Telehealth only</option>
                        <option value="In-person">In-person only</option>
                      </select>
                    </label>
                  </div>
                  <label className="field">
                    Clinic / practice name (optional)
                    <input
                      type="text"
                      value={clinicName}
                      onChange={(e) => setClinicName(e.target.value)}
                      placeholder="Riverview Metabolic Care"
                    />
                  </label>
                </>
              )}
            </>
          )}

          <label className="field">
            Email address
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </label>

          <label className="field">
            Password {tab === "signup" && <span className="muted">(min 6 characters)</span>}
            <div className="auth-pw-wrap">
              <input
                type={showPw ? "text" : "password"}
                required
                minLength={tab === "signup" ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === "signup" ? "Create a password" : "Enter your password"}
                autoComplete={tab === "signup" ? "new-password" : "current-password"}
              />
              <button
                type="button"
                className="auth-pw-toggle"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
              >
                {showPw ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          {tab === "signup" && (
            <label className="field">
              Confirm password
              <input
                type={showPw ? "text" : "password"}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
              />
            </label>
          )}

          {error && (
            <div className="callout callout-danger small" role="alert" style={{ margin: 0 }}>
              <div>{error}</div>
              {conflictRole === "doctor" && !isDoctorLocked && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-1"
                  onClick={() => openAuthModal("signin", "doctor", true)}
                >
                  Go to Doctor Login →
                </button>
              )}
              {conflictRole === "patient" && isDoctorLocked && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-1"
                  onClick={() => openAuthModal("signin", "patient", false)}
                >
                  Go to Patient Sign In →
                </button>
              )}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: "100%" }}>
            {submitting
              ? "Please wait…"
              : tab === "signin"
              ? isDoctorLocked
                ? "Sign in as Doctor"
                : "Sign in"
              : role === "doctor"
              ? "Create Doctor Account"
              : "Create Patient Account"}
          </button>

          {firebaseConfigured && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              style={{ width: "100%" }}
              onClick={async () => {
                setError("");
                setConflictRole(null);
                setSubmitting(true);
                try {
                  if (isSwitchingFromPatient) {
                    await signOutAsync();
                  }
                  const res = await signInWithGoogle(isDoctorLocked ? "doctor" : role);
                  if (!res.ok) {
                    setError(res.error || "Google sign-in failed.");
                    setConflictRole(res.conflictRole ?? null);
                    return;
                  }
                  if (res.needsDoctorRegistration && res.pendingDoctorGoogle) {
                    setFullName(res.pendingDoctorGoogle.fullName);
                    setPendingGoogleDoc(res.pendingDoctorGoogle);
                    return;
                  }
                  if (res.user?.role === "patient") {
                    syncProfileDisplayName(res.user.fullName);
                  }
                  closeAuthModal();
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              Continue with Google
            </button>
          )}

          <p className="small muted" style={{ textAlign: "center", margin: "2px 0 0" }}>
            {tab === "signin" ? (
              <>
                New to MarkCare?{" "}
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => {
                    setTab("signup");
                    setError("");
                  }}
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => {
                    setTab("signin");
                    setError("");
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </form>
        </>
        )}

        <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
          <span className={`badge ${firebaseConfigured ? "badge-emerald" : "badge-neutral"}`}>
            {firebaseConfigured
              ? `● Cloud Sync: Firebase (${getFirebaseConfig().projectId || "markcare-69e63"})`
              : "Local Mode (Offline)"}
          </span>
        </div>

        <p className="auth-footnote" style={{ marginTop: 8 }}>
          {firebaseConfigured
            ? "Secured with Firebase Auth. Raw lab files & OCR text stay strictly inside your browser — only de-identified structured summaries sync when signed in."
            : "Accounts are stored locally in this browser until Firebase cloud sync is configured. Your medical files stay private on your device."}
        </p>
      </div>
    </div>
  );
};
