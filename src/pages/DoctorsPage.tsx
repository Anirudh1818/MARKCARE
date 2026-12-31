import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  PROTOTYPE_CLINICIANS,
  loadRegistrySnapshotListings,
  resolveCoordinatesLocally,
  searchCliniciansWithFallback,
} from "../data/clinicianDirectory";
import type { SpecialistRecommendation } from "../engines/reportExplanationEngine";
import { getRegisteredDoctorListings, useAuth } from "../lib/authStore";
import {
  fetchRegisteredDoctorsCloud,
  mergeRegisteredDoctors,
  searchCliniciansWithRegisteredPriority,
  subscribeRegisteredDoctorsCloud,
} from "../lib/firestoreSync";
import {
  ALL_HEALTH_FOCUSES,
  US_EMERGENCY_AREAS,
  type ClinicianListing,
  type HealthFocus,
  type WorkspaceRoute,
} from "../types/mark2";

const SPECIALTIES = [
  "All specialties",
  "Obesity Medicine",
  "Internal Medicine",
  "Family Medicine",
  "Endocrinology",
  "Cardiology",
  "Pulmonology",
  "Gastroenterology",
  "Nephrology",
  "Urology",
  "Hematology",
  "Oncology",
  "Rheumatology",
  "Neurology",
  "Psychiatry",
  "Dermatology",
  "Orthopedics",
  "OB-GYN",
  "Pediatrics",
  "Ophthalmology",
  "ENT",
  "Allergy & Immunology",
  "Infectious Disease",
  "General Surgery",
  "Dentistry",
  "Emergency Medicine",
  "Registered Dietitian",
  "Preventive Metabolic Care",
];

interface Props {
  navigate: (route: WorkspaceRoute) => void;
  onSelectClinicianForGrant: (clinician: ClinicianListing) => void;
  doctorPreset?: SpecialistRecommendation | null;
  onClearPreset?: () => void;
}

export const DoctorsPage: React.FC<Props> = ({
  navigate,
  onSelectClinicianForGrant,
  doctorPreset,
  onClearPreset,
}) => {
  const locationInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [locationQuery, setLocationQuery] = useState("");
  const [stateCode, setStateCode] = useState("ALL");
  const [specialty, setSpecialty] = useState(doctorPreset?.specialty || "All specialties");
  const [focus, setFocus] = useState<HealthFocus | "All">(doctorPreset?.careFocus || "All");
  const [mode, setMode] = useState<"All" | "Telehealth" | "In-person">("All");
  const { user } = useAuth();
  const [includeSnapshot, setIncludeSnapshot] = useState(true);
  const [snapshotListings, setSnapshotListings] = useState<ClinicianListing[]>([]);
  const [cloudDoctors, setCloudDoctors] = useState<ClinicianListing[]>([]);
  const [cloudError, setCloudError] = useState("");
  const [geoStatus, setGeoStatus] = useState("");

  // Dual read: immediate getDocs hydration + real-time onSnapshot listener
  useEffect(() => {
    void fetchRegisteredDoctorsCloud().then((res) => {
      if (res.error) setCloudError(res.error);
      if (res.doctors.length > 0) setCloudDoctors(res.doctors);
    });
    const unsub = subscribeRegisteredDoctorsCloud(
      (docs) => {
        setCloudError("");
        setCloudDoctors(docs);
      },
      (err) => setCloudError(err)
    );
    return () => {
      if (unsub) unsub();
    };
  }, []);

  const registeredDoctors = useMemo(
    () => mergeRegisteredDoctors(getRegisteredDoctorListings(), cloudDoctors),
    [cloudDoctors, user?.id, user?.role, user?.licenseNumber, user?.city, user?.state]
  );

  useEffect(() => {
    if (doctorPreset) {
      setSpecialty(doctorPreset.specialty);
      setFocus(doctorPreset.careFocus);
      const id = window.setTimeout(() => locationInputRef.current?.focus(), 80);
      return () => window.clearTimeout(id);
    }
  }, [doctorPreset]);

  useEffect(() => {
    if (!includeSnapshot || snapshotListings.length > 0) return;
    void loadRegistrySnapshotListings().then(setSnapshotListings);
  }, [includeSnapshot, snapshotListings.length]);

  const combined = useMemo(
    () =>
      includeSnapshot
        ? [...registeredDoctors, ...PROTOTYPE_CLINICIANS, ...snapshotListings]
        : [...registeredDoctors, ...PROTOTYPE_CLINICIANS],
    [includeSnapshot, registeredDoctors, snapshotListings]
  );

  const prioritySearch = useMemo(
    () =>
      searchCliniciansWithRegisteredPriority(combined, {
        search,
        specialty,
        careFocus: focus,
        mode,
        location: locationQuery,
        stateCode,
      }),
    [combined, search, specialty, focus, mode, locationQuery, stateCode]
  );

  const searchResult = useMemo(() => {
    if (prioritySearch.matches.length > 0) {
      return { listings: prioritySearch.matches, usedFallback: false, fallbackReason: undefined };
    }
    return searchCliniciansWithFallback(combined, {
      search,
      specialty,
      careFocus: focus,
      mode,
      location: locationQuery,
      stateCode,
    });
  }, [prioritySearch.matches, combined, search, specialty, focus, mode, locationQuery, stateCode]);
  const filtered = searchResult.listings;

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus("Geolocation is unavailable in this browser. Type any City, State, or 5-digit ZIP above.");
      return;
    }
    setGeoStatus("Resolving coordinates locally in-browser (no external API)…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const resolved = resolveCoordinatesLocally(latitude, longitude);
        if (!resolved) {
          setGeoStatus("Coordinates appear outside the offline US directory. Type any city, state, or 5-digit ZIP to search.");
          locationInputRef.current?.focus();
          return;
        }
        setLocationQuery(`${resolved.city}, ${resolved.state}`);
        setStateCode(resolved.state);
        setGeoStatus(
          `Matched locally to nearest metro: ${resolved.city}, ${resolved.state} (~${resolved.distanceMiles} mi, zero external API calls). Edit City or ZIP anytime.`
        );
      },
      () => {
        setGeoStatus("Location permission denied or unavailable. Type any city, state, or 5-digit ZIP code above.");
        locationInputRef.current?.focus();
      },
      { timeout: 6000 }
    );
  };

  const clearPresetFilter = () => {
    setSpecialty("All specialties");
    setFocus("All");
    onClearPreset?.();
  };

  return (
    <>
      {doctorPreset && (
        <div className="callout callout-info" role="status">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div>
              <strong>Matched to Your Report · Recommended Specialty: {doctorPreset.specialty}</strong>
              <p className="small" style={{ margin: "3px 0 0" }}>{doctorPreset.reason}</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearPresetFilter}>
              Clear filter / Show all specialties
            </button>
          </div>
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Find a Clinician Near You</h2>
            <p className="card-subtitle">
              Search curated specialists and public CMS NPPES registry listings by City, State, or 5-digit ZIP code. Directory listings are for reference only (no live appointment booking).
            </p>
          </div>
          <span className="badge badge-neutral">Prototype + NPPES Directory</span>
        </div>

        {/* Prominent Location Search Row */}
        <div className="field-grid-3 mb-2" style={{ alignItems: "end" }}>
          <label className="field">
            Enter Your Location (City, State, or 5-digit ZIP)
            <input
              ref={locationInputRef}
              type="search"
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              placeholder="e.g., Boston, MA · Austin · Chicago · 02114"
            />
          </label>
          <label className="field">
            State
            <select value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
              <option value="ALL">All States &amp; Territories</option>
              {US_EMERGENCY_AREAS.filter((a) => a.kind !== "nationwide").map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name} ({a.code})
                </option>
              ))}
            </select>
          </label>
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: "100%" }}
              onClick={handleUseMyLocation}
            >
              📍 Use My Location
            </button>
          </div>
        </div>

        {geoStatus && (
          <p className="small muted mb-2" role="status">{geoStatus}</p>
        )}

        <div className="field-grid-4">
          <label className="field">
            Search name or keyword
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g., Mehta, thyroid, heart…"
            />
          </label>
          <label className="field">
            Specialty
            <select value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
              {SPECIALTIES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Care focus
            <select value={focus} onChange={(e) => setFocus(e.target.value as HealthFocus | "All")}>
              <option value="All">All focuses</option>
              {ALL_HEALTH_FOCUSES.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Consultation mode
            <select value={mode} onChange={(e) => setMode(e.target.value as "All" | "Telehealth" | "In-person")}>
              <option value="All">All modes</option>
              <option value="Telehealth">Telehealth</option>
              <option value="In-person">In-person</option>
            </select>
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
          <label className="check-row" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={includeSnapshot}
              onChange={(e) => setIncludeSnapshot(e.target.checked)}
            />
            <span>Include public CMS NPPES registry snapshot ({snapshotListings.length} loaded listings)</span>
          </label>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setSearch("");
              setLocationQuery("");
              setStateCode("ALL");
              setSpecialty("All specialties");
              setFocus("All");
              setMode("All");
              onClearPreset?.();
            }}
          >
            Reset filters
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>
              {searchResult.usedFallback ? `Nearby & Telehealth Options (${filtered.length})` : `Matching Listings (${filtered.length})`}
            </h2>
            <span className={`badge ${cloudError ? "badge-danger" : "badge-emerald"}`}>
              {registeredDoctors.length} Registered MarkCare {registeredDoctors.length === 1 ? "Doctor" : "Doctors"} synced
              {cloudError ? " · Sync Error" : ""}
            </span>
          </div>
          <span className="small muted">Confirm credentials, insurance &amp; availability directly with the clinic</span>
        </div>

        {cloudError && (
          <div className="callout callout-danger small mb-2" role="alert">
            <strong>Live Directory Sync Error:</strong> {cloudError}
          </div>
        )}

        {prioritySearch.hiddenRegisteredMatches.length > 0 && (
          <div className="callout callout-info small mb-2" role="status">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span>
                Found <strong>{prioritySearch.hiddenRegisteredMatches.length}</strong> Registered MarkCare{" "}
                {prioritySearch.hiddenRegisteredMatches.length === 1 ? "Doctor" : "Doctors"} matching{" "}
                <strong>&ldquo;{search}&rdquo;</strong> under a different specialty, location, or focus filter (
                {prioritySearch.hiddenRegisteredMatches.map((d) => d.name).slice(0, 2).join(", ")}).
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setSpecialty("All specialties");
                  setStateCode("ALL");
                  setFocus("All");
                  setMode("All");
                  setLocationQuery("");
                }}
              >
                Show matching registered doctor
              </button>
            </div>
          </div>
        )}

        {searchResult.usedFallback && searchResult.fallbackReason && (
          <div className="callout callout-amber small mb-2" role="status">
            <strong>Showing Closest Regional &amp; Telehealth Matches:</strong> {searchResult.fallbackReason}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="empty-state">
            No clinicians match those filters. Clear the location/specialty filter or try a broader 3-digit ZIP prefix.
          </div>
        ) : (
          <div className="card-grid-2">
            {filtered.slice(0, 60).map((c) => {
              const matchedPreset =
                doctorPreset &&
                (c.specialty === doctorPreset.specialty ||
                  (doctorPreset.secondarySpecialty && c.specialty === doctorPreset.secondarySpecialty));
              return (
                <article
                  key={c.id}
                  className="mini-card"
                  style={matchedPreset ? { borderColor: "var(--primary)" } : undefined}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <strong>
                      {c.name} {c.credential ? `· ${c.credential}` : ""}
                    </strong>
                    <span
                      className={`badge ${
                        c.isRegisteredDoctor
                          ? "badge-emerald"
                          : c.isRegistrySnapshot
                          ? "badge-neutral"
                          : "badge-emerald"
                      }`}
                    >
                      {c.isRegisteredDoctor
                        ? "Registered"
                        : c.isRegistrySnapshot
                        ? "CMS NPPES"
                        : "Prototype"}
                    </span>
                  </div>
                  <p className="small" style={{ margin: 0, color: "var(--primary-text)", fontWeight: 700 }}>
                    {c.specialty} · {c.consultationMode}
                  </p>
                  <p className="small muted" style={{ margin: 0 }}>
                    {[c.address, [c.city, c.state, c.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
                  </p>
                  {c.phone && (
                    <a
                      href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}
                      className="small"
                      style={{ fontWeight: 700 }}
                    >
                      ☎ {c.phone}
                    </a>
                  )}
                  <p className="small muted" style={{ margin: 0 }}>{c.bio}</p>
                  <div className="btn-row">
                    {matchedPreset && (
                      <span className="badge">Why matched: {c.specialty}</span>
                    )}
                    {c.careFocuses.map((cf) => (
                      <span key={cf} className="badge badge-neutral">{cf}</span>
                    ))}
                  </div>
                  <div className="btn-row mt-1">
                    {c.isPrototypeListing || c.isRegisteredDoctor ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          onSelectClinicianForGrant(c);
                          navigate("messages");
                        }}
                      >
                        {c.isRegisteredDoctor ? "Message & Grant Access" : "Grant Report Access →"}
                      </button>
                    ) : c.sourceUrl ? (
                      <a
                        className="btn btn-secondary btn-sm"
                        href={c.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View NPPES Listing ↗
                      </a>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
};
