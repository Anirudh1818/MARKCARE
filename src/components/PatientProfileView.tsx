import React, { useRef, useState } from "react";
import { calculateBmiFromMetrics } from "../engines/unitNormalizer";
import { getUserInitials, useAuth } from "../lib/authStore";
import {
  createBackupEnvelope,
  validateImportedWorkspaceJson,
} from "../store/persistence";
import { selectActivePermissions } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import {
  ALL_ALLERGEN_TAGS,
  ALL_FOOD_PREFERENCES,
  US_EMERGENCY_AREAS,
  type AllergenTag,
  type FoodPreference,
  type ThemeMode,
} from "../types/mark2";
import { PrivacyModal } from "./PrivacyModal";

function getBmiCategory(bmi: number): { label: string; tone: "emerald" | "amber" | "danger" | "neutral" } {
  if (bmi < 18.5) return { label: "Underweight", tone: "neutral" };
  if (bmi < 25) return { label: "Healthy weight", tone: "emerald" };
  if (bmi < 30) return { label: "Overweight", tone: "amber" };
  if (bmi < 35) return { label: "Obesity Class I", tone: "danger" };
  if (bmi < 40) return { label: "Obesity Class II", tone: "danger" };
  return { label: "Obesity Class III", tone: "danger" };
}

export const PatientProfileView: React.FC = () => {
  const { state, updateProfile, updateNutritionPrefs, importWorkspace, resetWorkspace } =
    useWorkspace();
  const { user, openAuthModal, updateAccount, signOut } = useAuth();

  const [statusMsg, setStatusMsg] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(false);
  const [editName, setEditName] = useState("");
  const [accountError, setAccountError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const profile = state.profile;
  const baselineBmi = calculateBmiFromMetrics(profile.heightCm, profile.weightKg);
  const bmiMeta = baselineBmi !== null ? getBmiCategory(baselineBmi) : null;
  const activeGrantCount = selectActivePermissions(state).length;

  const startEditAccount = () => {
    if (!user) return;
    setEditName(user.fullName);
    setAccountError("");
    setEditingAccount(true);
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    setAccountError("");
    const prevName = user?.fullName?.trim() || "";
    const nextName = editName.trim();
    const res = updateAccount({ fullName: nextName, role: "patient" });
    if (!res.ok) {
      setAccountError(res.error || "Could not update account.");
      return;
    }
    const currentDisplay = profile.displayName.trim();
    if (
      !currentDisplay ||
      currentDisplay === "Patient Demo" ||
      currentDisplay === "Guest User" ||
      currentDisplay === prevName
    ) {
      updateProfile({ displayName: nextName });
    }
    setEditingAccount(false);
    setStatusMsg("Account details updated.");
  };

  const toggleAllergen = (tag: AllergenTag) => {
    const exists = profile.defaultExcludedAllergens.includes(tag);
    updateProfile({
      defaultExcludedAllergens: exists
        ? profile.defaultExcludedAllergens.filter((t) => t !== tag)
        : [...profile.defaultExcludedAllergens, tag],
    });
    setStatusMsg("Allergen defaults updated & synced to Nutrition plan.");
  };

  const handleExport = () => {
    const envelope = createBackupEnvelope("patient", state);
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `markcare-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg("Workspace backup exported (.json).");
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg("");
    try {
      const text = await file.text();
      const validated = validateImportedWorkspaceJson(text, "patient");
      importWorkspace(validated);
      setStatusMsg(
        `Imported workspace (${validated.reports.length} ${validated.reports.length === 1 ? "report" : "reports"}, ${validated.accessPermissions.length} permission ${validated.accessPermissions.length === 1 ? "record" : "records"}).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not import workspace JSON.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleReset = async () => {
    await resetWorkspace();
    setConfirmReset(false);
    setStatusMsg("All local browser data cleared and reset to defaults.");
  };

  const heroName =
    user?.fullName || (profile.displayName !== "Patient Demo" ? profile.displayName : "Guest User");
  const isCloudSignedIn = user?.authProvider === "firebase";

  return (
    <>
      <section className="card profile-hero-card">
        <div className="profile-hero-main">
          <div className="profile-hero-identity">
            <div className="profile-avatar" aria-hidden="true">
              {getUserInitials(heroName)}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0 }}>{heroName}</h2>
                <span className={`badge ${user?.role === "patient" ? "badge-emerald" : "badge-neutral"}`}>
                  {user?.role === "patient" ? "Patient Account" : "Guest Mode"}
                </span>
              </div>
              <p className="small muted" style={{ margin: "4px 0 8px" }}>
                {user
                  ? `${user.email}`
                  : "Not signed in — using isolated local guest workspace"}
              </p>
              <div className="profile-stat-chips">
                <span className="badge badge-neutral">
                  {state.reports.length} {state.reports.length === 1 ? "Reviewed Report" : "Reviewed Reports"}
                </span>
                <span className={`badge ${state.activeNutritionChart ? "badge-emerald" : "badge-neutral"}`}>
                  {state.activeNutritionChart ? "Active Diet Plan" : "No Diet Plan Yet"}
                </span>
                <span className={`badge ${activeGrantCount > 0 ? "badge-emerald" : "badge-neutral"}`}>
                  {activeGrantCount} Active Clinician {activeGrantCount === 1 ? "Grant" : "Grants"}
                </span>
              </div>
            </div>
          </div>

          <div className="btn-row">
            {user ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => (editingAccount ? setEditingAccount(false) : startEditAccount())}
                >
                  {editingAccount ? "Cancel edit" : "Edit account name"}
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openAuthModal("signin", "patient")}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => openAuthModal("signup", "patient")}
                >
                  Create free account
                </button>
              </>
            )}
          </div>
        </div>

        {editingAccount && user && (
          <form onSubmit={handleSaveAccount} className="profile-edit-account-form">
            <label className="field">
              Account full name
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </label>
            {accountError && (
              <p className="small mt-1" style={{ color: "var(--danger)", fontWeight: 700 }}>
                {accountError}
              </p>
            )}
            <div className="btn-row mt-2">
              <button type="submit" className="btn btn-primary btn-sm">
                Save account changes
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingAccount(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="profile-grid-2">
        <section className="card" style={{ marginBottom: 0 }}>
          <div className="card-head">
            <div>
              <h2>Health Baseline &amp; Body Metrics</h2>
              <p className="card-subtitle">De-identified defaults used when a lab report omits BMI or age.</p>
            </div>
            {baselineBmi !== null && bmiMeta && (
              <span
                className={`badge ${
                  bmiMeta.tone === "emerald"
                    ? "badge-emerald"
                    : bmiMeta.tone === "amber"
                    ? "badge-amber"
                    : bmiMeta.tone === "danger"
                    ? "badge-danger"
                    : "badge-neutral"
                }`}
              >
                BMI {baselineBmi} · {bmiMeta.label}
              </span>
            )}
          </div>

          <div className="field-grid">
            <label className="field">
              Display name
              <input
                type="text"
                maxLength={60}
                value={profile.displayName}
                onChange={(e) => updateProfile({ displayName: e.target.value })}
                placeholder="Your display name"
              />
            </label>

            <label className="field">
              Age (years)
              <input
                type="number"
                min={20}
                max={120}
                value={profile.ageYears ?? ""}
                onChange={(e) =>
                  updateProfile({
                    ageYears: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                placeholder="e.g., 42"
              />
            </label>

            <label className="field">
              Biological sex
              <select
                value={profile.biologicalSex ?? ""}
                onChange={(e) =>
                  updateProfile({
                    biologicalSex:
                      e.target.value === "Male" || e.target.value === "Female"
                        ? e.target.value
                        : undefined,
                  })
                }
              >
                <option value="">Not specified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </label>

            <label className="field">
              Theme appearance
              <select
                value={profile.themeMode}
                onChange={(e) => updateProfile({ themeMode: e.target.value as ThemeMode })}
              >
                <option value="light">Clinical Light</option>
                <option value="dark">High-Contrast Dark</option>
                <option value="system">Match system</option>
              </select>
            </label>

            <label className="field">
              Height (cm)
              <input
                type="number"
                min={50}
                max={260}
                step="0.1"
                value={profile.heightCm ?? ""}
                onChange={(e) =>
                  updateProfile({
                    heightCm: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                placeholder="e.g., 170"
              />
            </label>

            <label className="field">
              Weight (kg)
              <input
                type="number"
                min={20}
                max={400}
                step="0.1"
                value={profile.weightKg ?? ""}
                onChange={(e) =>
                  updateProfile({
                    weightKg: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                placeholder="e.g., 72"
              />
            </label>
          </div>

          <label className="field mt-2">
            US State / Territory (911 Emergency Coverage)
            <select
              value={profile.emergencyArea || "US-ALL"}
              onChange={(e) =>
                updateProfile({ emergencyRegion: "US", emergencyArea: e.target.value })
              }
            >
              <optgroup label="Nationwide">
                {US_EMERGENCY_AREAS.filter((a) => a.kind === "nationwide").map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="50 US States & Washington D.C.">
                {US_EMERGENCY_AREAS.filter((a) => a.kind === "state" || a.kind === "district").map(
                  (a) => (
                    <option key={a.code} value={a.code}>
                      {a.name}
                    </option>
                  )
                )}
              </optgroup>
              <optgroup label="US Territories">
                {US_EMERGENCY_AREAS.filter((a) => a.kind === "territory").map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
            </select>
            <small>Emergency number: 911 nationwide (Text-to-911 where locally supported).</small>
          </label>

          <label className="check-row mt-2">
            <input
              type="checkbox"
              checked={profile.isAdult20PlusConfirmed}
              onChange={(e) => updateProfile({ isAdult20PlusConfirmed: e.target.checked })}
            />
            <span>I confirm this workspace profile is for an adult aged 20 or older.</span>
          </label>
        </section>

        <section className="card" style={{ marginBottom: 0 }}>
          <div className="card-head">
            <div>
              <h2>Default Nutrition &amp; Allergen Preferences</h2>
              <p className="card-subtitle">Automatically synced with the Nutrition plan builder.</p>
            </div>
            <span className="badge badge-emerald">Synced live</span>
          </div>

          <div className="field-grid">
            <label className="field">
              Default diet pattern
              <select
                value={profile.defaultFoodPreference}
                onChange={(e) =>
                  updateProfile({ defaultFoodPreference: e.target.value as FoodPreference })
                }
              >
                {ALL_FOOD_PREFERENCES.map((pref) => (
                  <option key={pref} value={pref}>
                    {pref}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              Default daily budget (USD)
              <input
                type="number"
                min={2}
                max={200}
                step="1"
                value={state.nutritionPreferences.dailyBudgetUsd}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  if (Number.isFinite(num) && num >= 2) {
                    updateNutritionPrefs({ dailyBudgetUsd: num });
                  }
                }}
              />
            </label>
          </div>

          <fieldset className="group-box mt-2">
            <legend>Excluded allergens</legend>
            <div className="checkbox-grid">
              {ALL_ALLERGEN_TAGS.map((tag) => (
                <label key={tag} className="check-row">
                  <input
                    type="checkbox"
                    checked={profile.defaultExcludedAllergens.includes(tag)}
                    onChange={() => toggleAllergen(tag)}
                  />
                  <span>{tag}</span>
                </label>
              ))}
            </div>
            <p className="small muted mt-1" style={{ marginBottom: 0 }}>
              Ingredient tags cannot guarantee allergy safety or cross-contact protection. Always verify actual product labels.
            </p>
          </fieldset>
        </section>
      </div>

      <section className="card mt-3">
        <div className="card-head">
          <div>
            <h2>Data, Privacy &amp; Workspace Controls</h2>
            <p className="card-subtitle">
              {isCloudSignedIn
                ? "Structured settings sync securely via Firebase while raw lab files and OCR text stay strictly on your device."
                : "Data is stored only in this browser until you sign in. Export a backup anytime."}
            </p>
          </div>
          <span className="badge badge-neutral">
            Updated {new Date(state.lastUpdatedIso).toLocaleDateString()}
          </span>
        </div>

        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={handleExport}>
            Export Workspace Backup (JSON)
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileRef.current?.click()}
          >
            Import Backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleImport}
          />

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPrivacyOpen(true)}
          >
            View Privacy Architecture
          </button>
        </div>

        {statusMsg && (
          <p className="small mt-2" role="status" style={{ color: "var(--emerald)", fontWeight: 700, marginBottom: 0 }}>
            {statusMsg}
          </p>
        )}

        <div className="profile-danger-zone mt-3">
          <div>
            <strong>
              {isCloudSignedIn
                ? "Your Data & Privacy · Clear Saved Data"
                : "Your Data & Privacy · Clear Browser Data"}
            </strong>
            <div className="small muted">
              {isCloudSignedIn
                ? `Resets your active account's saved workspace on this device (${state.reports.length} ${state.reports.length === 1 ? "report" : "reports"}, ${state.savedNutritionCharts.length} nutrition ${state.savedNutritionCharts.length === 1 ? "chart" : "charts"}, ${state.accessPermissions.length} clinician ${state.accessPermissions.length === 1 ? "grant" : "grants"}).`
                : `Clears saved reports (${state.reports.length}), nutrition charts (${state.savedNutritionCharts.length}), and clinician permissions (${state.accessPermissions.length}) from this browser.`}
            </div>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmReset(true)}>
            {isCloudSignedIn ? "Clear Saved Data" : "Clear Browser Data"}
          </button>
        </div>
      </section>

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />

      {confirmReset && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="modal-card">
            <h2 id="reset-title">
              {isCloudSignedIn ? "Clear saved workspace data?" : "Clear browser workspace data?"}
            </h2>
            <p className="muted">
              {isCloudSignedIn
                ? "This resets your active account's saved profile baseline, reviewed reports, nutrition charts, custom food prices, assistant history, care messages, and local permission drafts on this device."
                : "This clears your guest profile, reviewed reports, nutrition charts, custom food prices, assistant history, care messages, and clinician permissions saved in this browser."}
            </p>
            <div className="btn-row mt-3">
              <button type="button" className="btn btn-danger" onClick={() => void handleReset()}>
                {isCloudSignedIn ? "Yes, clear saved data" : "Yes, clear browser data"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
