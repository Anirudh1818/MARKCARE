import React, { useEffect, useState } from "react";
import {
  MARK2_AUTH_SPECIALTIES,
  getFirebaseConfig,
  useAuth,
  type DoctorConsultMode,
  type PendingDoctorGoogleProfile,
} from "../lib/authStore";
import { US_EMERGENCY_AREAS, type WorkspaceRoute } from "../types/mark2";

export const DoctorLoginPage: React.FC<{ navigate: (route: WorkspaceRoute) => void }> = ({
  navigate,
}) => {
  const {
    user,
    firebaseConfigured,
    signIn,
    signInWithGoogle,
    createAccount,
    completePendingGoogleDoctor,
    cancelPendingGoogleDoctor,
    signOutAsync,
  } = useAuth();

  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [specialty, setSpecialty] = useState<string>("Internal Medicine");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [city, setCity] = useState("");
  const [docState, setDocState] = useState("TX");
  const [zip, setZip] = useState("");
  const [clinicName, setClinicName] = useState("");
  const [consultMode, setConsultMode] = useState<DoctorConsultMode>("Both");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [pendingGoogleDoc, setPendingGoogleDoc] = useState<PendingDoctorGoogleProfile | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Redirect cleanly to Clinician Portal once signed in as a Doctor
  useEffect(() => {
    if (user?.role === "doctor") {
      navigate("clinician");
    }
  }, [user?.role, navigate]);

  const isSwitchingFromPatient = user?.role === "patient";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (pendingGoogleDoc) {
        const res = await completePendingGoogleDoctor(pendingGoogleDoc, {
          fullName,
          specialty,
          licenseNumber,
          city,
          state: docState,
          zip,
          clinicName,
          consultationMode: consultMode,
        });
        if (!res.ok) {
          setError(res.error || "Could not complete doctor registration.");
          return;
        }
        setPendingGoogleDoc(null);
        navigate("clinician");
        return;
      }

      if (isSwitchingFromPatient) {
        await signOutAsync();
      }
      if (tab === "signin") {
        const res = await signIn(email, password, "doctor");
        if (!res.ok) {
          setError(res.error || "Could not sign in.");
          return;
        }
        if (res.user?.role === "doctor") {
          navigate("clinician");
        }
      } else {
        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          return;
        }
        if (licenseNumber.trim().length < 4) {
          setError("Please enter your Medical License or NPI number (at least 4 characters).");
          return;
        }
        if (city.trim().length < 2) {
          setError("Please enter your practice city so patients can find you.");
          return;
        }
        const res = await createAccount({
          fullName,
          email,
          password,
          role: "doctor",
          specialty,
          licenseNumber: licenseNumber.trim(),
          city: city.trim(),
          state: docState,
          zip: zip.trim() || undefined,
          clinicName: clinicName.trim() || undefined,
          consultationMode: consultMode,
        });
        if (!res.ok) {
          setError(res.error || "Could not create doctor account.");
          return;
        }
        navigate("clinician");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card" style={{ maxWidth: 580, margin: "0 auto" }}>
      <div className="card-head">
        <div>
          <p className="eyebrow" style={{ marginBottom: 2 }}>
            MARKCARE · FOR DOCTORS &amp; CLINICIANS
          </p>
          <h2 style={{ margin: 0 }}>
            {tab === "signin" ? "Doctor Login" : "Create Doctor Account"}
          </h2>
          <p className="card-subtitle">
            Publish your public practice card to <strong>Find a doctor</strong> and chat with consenting patients in real time. Your login email is never shared publicly.
          </p>
        </div>
        <span className="badge badge-amber">Clinician Access</span>
      </div>

      {isSwitchingFromPatient && (
        <div className="callout callout-amber small" role="status">
          Switching to Doctor Login will sign out your current Patient session.
        </div>
      )}

      {pendingGoogleDoc ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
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
                value={city}
                onChange={(e) => setCity(e.target.value)}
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
                value={zip}
                onChange={(e) => setZip(e.target.value)}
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
            onClick={() => {
              setPendingGoogleDoc(null);
              void cancelPendingGoogleDoctor();
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
      <>
      <div className="auth-tabs" role="tablist" aria-label="Doctor account mode">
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
          Create Doctor account
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
        {tab === "signup" && (
          <>
            <label className="field">
              Full name
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Jordan Ellis"
                autoComplete="name"
              />
            </label>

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
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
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
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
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

        <label className="field">
          Email address
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="doctor@clinic.com"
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
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: "100%" }}>
          {submitting
            ? "Please wait…"
            : tab === "signin"
            ? "Sign in as Doctor"
            : "Create Doctor Account"}
        </button>

        {firebaseConfigured && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            style={{ width: "100%" }}
            onClick={async () => {
              setError("");
              setSubmitting(true);
              try {
                if (isSwitchingFromPatient) {
                  await signOutAsync();
                }
                const res = await signInWithGoogle("doctor");
                if (!res.ok) {
                  setError(res.error || "Google sign-in failed.");
                  return;
                }
                if (res.needsDoctorRegistration && res.pendingDoctorGoogle) {
                  setFullName(res.pendingDoctorGoogle.fullName);
                  setPendingGoogleDoc(res.pendingDoctorGoogle);
                  return;
                }
                if (res.user?.role === "doctor") {
                  navigate("clinician");
                }
              } finally {
                setSubmitting(false);
              }
            }}
          >
            Continue with Google
          </button>
        )}
      </form>
      </>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate("overview")}>
          ← Back to Overview
        </button>
        <span className={`badge ${firebaseConfigured ? "badge-emerald" : "badge-neutral"}`}>
          {firebaseConfigured
            ? `● Cloud Sync: Firebase (${getFirebaseConfig().projectId || "markcare-69e63"})`
            : "Local Mode (Offline)"}
        </span>
      </div>
    </section>
  );
};
