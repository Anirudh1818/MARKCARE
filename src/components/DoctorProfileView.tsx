import React, { useEffect, useRef, useState } from "react";
import {
  MARK2_AUTH_SPECIALTIES,
  getUserInitials,
  useAuth,
  type DoctorConsultMode,
} from "../lib/authStore";
import {
  fetchRegisteredDoctorsCloud,
  subscribeActiveGrantsForDoctorCloud,
  type CloudAccessGrant,
} from "../lib/firestoreSync";
import {
  createBackupEnvelope,
  validateImportedWorkspaceJson,
} from "../store/persistence";
import { selectActivePermissions } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import { US_EMERGENCY_AREAS } from "../types/mark2";
import { PrivacyModal } from "./PrivacyModal";

export const DoctorProfileView: React.FC = () => {
  const { state, importWorkspace, resetWorkspace } = useWorkspace();
  const { user, updateAccount, publishDoctorToDirectory, signOut } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || "");
  const [specialty, setSpecialty] = useState(user?.specialty || "Internal Medicine");
  const [licenseNumber, setLicenseNumber] = useState(user?.licenseNumber || "");
  const [city, setCity] = useState(user?.city || "");
  const [docState, setDocState] = useState(user?.state || "TX");
  const [zip, setZip] = useState(user?.zip || "");
  const [consultMode, setConsultMode] = useState<DoctorConsultMode>(
    user?.consultationMode || "Both"
  );
  const [clinicName, setClinicName] = useState(user?.clinicName || "");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [cloudGrants, setCloudGrants] = useState<CloudAccessGrant[]>([]);
  const [directoryPublished, setDirectoryPublished] = useState<boolean | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Verify live whether this doctor exists in Firestore `doctors/{uid}`
  useEffect(() => {
    if (!user) return;
    if (user.authProvider !== "firebase") {
      setDirectoryPublished(true);
      return;
    }
    if (user.emailVerified === false) {
      setDirectoryPublished(false);
      return;
    }
    void fetchRegisteredDoctorsCloud().then((res) => {
      if (res.error) {
        setPublishError(res.error);
        setDirectoryPublished(false);
        return;
      }
      setDirectoryPublished(res.doctors.some((d) => d.doctorUid === user.id || d.id === user.id));
    });
  }, [user?.id, user?.authProvider, user?.emailVerified]);

  const handlePublishRetry = async () => {
    setPublishBusy(true);
    setPublishError("");
    setStatusMsg("");
    try {
      const res = await publishDoctorToDirectory();
      if (!res.ok) {
        setPublishError(res.error || "Could not publish doctor listing.");
        setDirectoryPublished(false);
        return;
      }
      setDirectoryPublished(true);
      setStatusMsg("Live in Find a Doctor ✓ Patients can now search and message you.");
    } finally {
      setPublishBusy(false);
    }
  };

  useEffect(() => {
    if (!user || user.authProvider !== "firebase" || !user.id) {
      setCloudGrants([]);
      return;
    }
    const unsub = subscribeActiveGrantsForDoctorCloud(user.id, setCloudGrants);
    return () => {
      if (unsub) unsub();
    };
  }, [user?.id, user?.authProvider]);

  if (!user) return null;

  const localActiveGrants = selectActivePermissions(state).length;
  const activeGrantCount = Math.max(localActiveGrants, cloudGrants.length);
  const careMsgCount = (state.careMessages ?? []).length;
  const isVerifiedListing =
    user.authProvider === "local" || user.emailVerified !== false;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    setErrorMsg("");
    const res = updateAccount({
      fullName,
      role: "doctor",
      specialty,
      licenseNumber: licenseNumber.trim(),
      city: city.trim(),
      state: docState,
      zip: zip.trim() || undefined,
      consultationMode: consultMode,
      clinicName: clinicName.trim() || undefined,
    });
    if (!res.ok) {
      setErrorMsg(res.error || "Could not update clinician profile.");
      return;
    }
    setStatusMsg("Doctor credentials & directory card updated cleanly.");
  };

  const handleExportDoctorBackup = () => {
    const envelope = createBackupEnvelope("doctor", {
      profile: {
        fullName: user.fullName,
        email: user.email,
        specialty: user.specialty,
        licenseNumber: user.licenseNumber,
        city: user.city,
        state: user.state,
        zip: user.zip,
        consultationMode: user.consultationMode,
        clinicName: user.clinicName,
      },
      themeMode: state.profile.themeMode,
    });
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `markcare-doctor-profile-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg("Doctor profile backup exported (.json).");
  };

  const handleImportDoctorBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      const text = await file.text();
      const validated = validateImportedWorkspaceJson(text, "doctor");
      importWorkspace(validated);
      setStatusMsg("Doctor backup verified and imported cleanly.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not import doctor backup JSON.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleReset = async () => {
    await resetWorkspace();
    setConfirmReset(false);
    setStatusMsg("Local doctor cache cleared cleanly (your account & cloud directory remain intact).");
  };

  return (
    <>
      {/* Clinician Hero Card — Strictly Doctor-Scoped KPIs Only */}
      <section className="card profile-hero-card">
        <div className="profile-hero-main">
          <div className="profile-hero-identity">
            <div className="profile-avatar" aria-hidden="true">
              {getUserInitials(user.fullName)}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0 }}>{user.fullName}</h2>
                <span className="badge badge-amber">{user.specialty || "Internal Medicine"}</span>
                {user.licenseNumber && (
                  <span className="badge badge-neutral">Lic/NPI: {user.licenseNumber}</span>
                )}
                <span className={`badge ${isVerifiedListing ? "badge-emerald" : "badge-amber"}`}>
                  {user.authProvider === "firebase" && user.emailVerified
                    ? "Email Verified · Self-Attested License"
                    : user.authProvider === "local"
                    ? "Local Clinician · Self-Attested License"
                    : "Pending Verification"}
                </span>
              </div>
              <p className="small muted" style={{ margin: "4px 0 10px" }}>
                {user.email}
                {user.city || user.state
                  ? ` · ${[user.city, user.state, user.zip].filter(Boolean).join(", ")}`
                  : ""}
                {user.clinicName ? ` · ${user.clinicName}` : ""}
              </p>
              <div className="profile-stat-chips">
                <span className="badge badge-emerald">
                  {activeGrantCount} Active Patient {activeGrantCount === 1 ? "Grant" : "Grants"}
                </span>
                <span className="badge badge-neutral">
                  {careMsgCount} Care {careMsgCount === 1 ? "Message" : "Messages"}
                </span>
                <span
                  className={`badge ${
                    directoryPublished
                      ? "badge-emerald"
                      : isVerifiedListing
                      ? "badge-amber"
                      : "badge-amber"
                  }`}
                >
                  {directoryPublished
                    ? "Live in Find a Doctor ✓"
                    : !isVerifiedListing
                    ? "Pending Verification"
                    : "Sync Needed"}
                </span>
              </div>
            </div>
          </div>

          <div className="btn-row">
            {!directoryPublished && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={publishBusy}
                onClick={() => void handlePublishRetry()}
              >
                {publishBusy ? "Publishing…" : "Publish to Find a Doctor Now"}
              </button>
            )}
            <button type="button" className="btn btn-danger btn-sm" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
        {!isVerifiedListing && (
          <div className="callout callout-amber small mt-2" style={{ marginBottom: 0 }}>
            Verify your email &amp; click <strong>Refresh Status</strong> so patients can find you in <strong>Find a Doctor</strong>.
          </div>
        )}
        {publishError && (
          <div className="callout callout-danger small mt-2" role="alert" style={{ marginBottom: 0 }}>
            <strong>Directory Publish Error:</strong> {publishError}
          </div>
        )}
      </section>

      {/* Practitioner Credentials & Public Directory Card */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Practitioner Credentials &amp; Directory Location</h2>
            <p className="card-subtitle">
              Updates your public clinician card in <strong>Find a doctor</strong>. Your personal email credentials and passwords are never exposed.
            </p>
          </div>
          <span className="badge badge-neutral">Role-isolated profile</span>
        </div>

        <form onSubmit={handleSave}>
          <div className="field-grid">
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

            <label className="field">
              Primary specialty
              <select value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
                {MARK2_AUTH_SPECIALTIES.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              Medical License / NPI Number
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="e.g., 1234567890 / MD-TX-4821"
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

            <label className="field">
              Practice City
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Austin"
              />
            </label>

            <label className="field">
              State / Territory
              <select value={docState} onChange={(e) => setDocState(e.target.value)}>
                {US_EMERGENCY_AREAS.filter((a) => a.kind !== "nationwide").map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              ZIP Code
              <input
                type="text"
                maxLength={10}
                value={zip}
                onChange={(e) => setZip(e.target.value)}
                placeholder="e.g., 78701"
              />
            </label>

            <label className="field">
              Clinic / practice name
              <input
                type="text"
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                placeholder="Riverview Metabolic Care"
              />
            </label>
          </div>

          <div className="btn-row mt-3">
            <button type="submit" className="btn btn-primary">
              Save Clinician Profile
            </button>
          </div>
        </form>

        {errorMsg && (
          <p className="small mt-2" role="alert" style={{ color: "var(--danger)", fontWeight: 700, marginBottom: 0 }}>
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p className="small mt-2" role="status" style={{ color: "var(--emerald)", fontWeight: 700, marginBottom: 0 }}>
            {statusMsg}
          </p>
        )}
      </section>

      {/* Doctor Backup & Local Cache Controls */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Clinician Backup &amp; Privacy Controls</h2>
            <p className="card-subtitle">
              Role-isolated backup envelope (blocks accidental patient JSON imports into a Doctor profile).
            </p>
          </div>
        </div>

        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={handleExportDoctorBackup}>
            Export Doctor Profile (.json)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileRef.current?.click()}
          >
            Import Doctor Backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleImportDoctorBackup}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPrivacyOpen(true)}
          >
            View Privacy Architecture
          </button>
        </div>

        <div className="profile-danger-zone mt-3">
          <div>
            <strong style={{ color: "var(--danger)" }}>Clear Local Doctor Cache</strong>
            <div className="small muted">
              Clears only this doctor&apos;s local browser cache (`markcare:doctor:...`). Does not touch any patient workspaces.
            </div>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmReset(true)}>
            Clear Cache
          </button>
        </div>
      </section>

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />

      {confirmReset && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="doc-reset-title">
          <div className="modal-card">
            <h2 id="doc-reset-title">Clear local Doctor profile cache?</h2>
            <p className="muted">
              This clears only the local browser cache for this Doctor account. Patient workspaces stored in separate namespaces are completely unaffected.
            </p>
            <div className="btn-row mt-3">
              <button type="button" className="btn btn-danger" onClick={() => void handleReset()}>
                Yes, clear cache
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
