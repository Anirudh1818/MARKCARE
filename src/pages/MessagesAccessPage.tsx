import React, { useEffect, useMemo, useRef, useState } from "react";
import { PROTOTYPE_CLINICIANS } from "../data/clinicianDirectory";
import {
  classifyDetectedReportType,
  recommendSpecialistForReport,
} from "../engines/reportExplanationEngine";
import { getRegisteredDoctorListings, useAuth } from "../lib/authStore";
import {
  buildDeterministicGrantId,
  fetchRegisteredDoctorsCloud,
  mergeAndSortCareMessages,
  mergeRegisteredDoctors,
  revokeAccessGrantCloud,
  sendCareMessageCloud,
  subscribeCareMessagesCloud,
  subscribePatientGrantsCloud,
  subscribeRegisteredDoctorsCloud,
  syncWorkspaceToCloud,
  upsertAccessGrantCloud,
  type CloudAccessGrant,
} from "../lib/firestoreSync";
import { selectActivePermissions, selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { CareMessage, ClinicianListing, ReviewedReport, WorkspaceRoute } from "../types/mark2";

/**
 * Returns an accurate, concise panel label derived from the report's actual detected markers
 * (never labels a CBC/ESR-only report as "Blood sugar & metabolic health").
 */
export function getReportPanelLabel(report: ReviewedReport): string {
  const detected = classifyDetectedReportType(report.biomarkers, report.extendedLabs);
  return detected.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

export function formatReportSharingLabel(report: ReviewedReport): string {
  return `${report.title} · ${getReportPanelLabel(report)}`;
}

interface Props {
  navigate: (route: WorkspaceRoute) => void;
  preselectedClinician: ClinicianListing | null;
}

export const MessagesAccessPage: React.FC<Props> = ({ navigate, preselectedClinician }) => {
  const {
    state,
    upsertPermission,
    revokePermission,
    clearRevokedPermissions,
    sendCareMessage,
    deleteCareMessage,
    addLocalMessage,
    deleteLocalMessage,
  } = useWorkspace();
  const { user, openAuthModal } = useAuth();

  const activeReport = selectActiveReport(state);
  const [cloudDoctors, setCloudDoctors] = useState<ClinicianListing[]>([]);
  const [cloudGrants, setCloudGrants] = useState<CloudAccessGrant[]>([]);
  const [cloudThreads, setCloudThreads] = useState<Record<string, CareMessage[]>>({});
  const [syncError, setSyncError] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const isFirebasePatient = user?.authProvider === "firebase" && user.role === "patient";

  // Dual read: immediate getDocs hydration + live Firestore registered doctors directory
  useEffect(() => {
    void fetchRegisteredDoctorsCloud().then((res) => {
      if (res.error) setSyncError(res.error);
      if (res.doctors.length > 0) setCloudDoctors(res.doctors);
    });
    const unsub = subscribeRegisteredDoctorsCloud(
      (docs) => setCloudDoctors(docs),
      (err) => setSyncError(err)
    );
    return () => {
      if (unsub) unsub();
    };
  }, []);

  // Live Firestore patient access grants (no composite index needed)
  useEffect(() => {
    if (!isFirebasePatient || !user) {
      setCloudGrants([]);
      return;
    }
    const unsub = subscribePatientGrantsCloud(
      user.id,
      (grants) => setCloudGrants(grants),
      (err) => setSyncError(err)
    );
    return () => {
      if (unsub) unsub();
    };
  }, [isFirebasePatient, user?.id]);

  // Attach live onSnapshot listener for every active grant's messages subcollection
  const activeCloudGrantIdsKey = cloudGrants
    .filter((g) => g.status === "active")
    .map((g) => g.id)
    .sort()
    .join("|");

  useEffect(() => {
    if (!isFirebasePatient || !activeCloudGrantIdsKey) return;
    const ids = activeCloudGrantIdsKey.split("|").filter(Boolean);
    const unsubs = ids.map((gid) =>
      subscribeCareMessagesCloud(
        gid,
        (msgs) => setCloudThreads((prev) => ({ ...prev, [gid]: msgs })),
        (err) => setSyncError(err)
      )
    );
    return () => {
      for (const u of unsubs) {
        if (u) u();
      }
    };
  }, [isFirebasePatient, activeCloudGrantIdsKey]);

  const allClinicians = useMemo(() => {
    const reg = mergeRegisteredDoctors(getRegisteredDoctorListings(), cloudDoctors);
    const merged = [...reg, ...PROTOTYPE_CLINICIANS];
    if (preselectedClinician && !merged.some((c) => c.id === preselectedClinician.id)) {
      return [preselectedClinician, ...merged];
    }
    return merged;
  }, [cloudDoctors, preselectedClinician, user?.id, user?.role]);

  const { recommendedClinicians, otherClinicians, recSpecialtyLabel } = useMemo(() => {
    const rec = activeReport
      ? recommendSpecialistForReport(activeReport.biomarkers, activeReport.extendedLabs)
      : null;
    const matchSet = new Set<string>();
    if (rec?.specialty) matchSet.add(rec.specialty.toLowerCase());
    if (rec?.secondarySpecialty) matchSet.add(rec.secondarySpecialty.toLowerCase());

    const recList = allClinicians.filter((c) => matchSet.has(c.specialty.toLowerCase()));
    const restList = [...allClinicians]
      .filter((c) => !matchSet.has(c.specialty.toLowerCase()))
      .sort((a, b) => a.specialty.localeCompare(b.specialty) || a.name.localeCompare(b.name));

    const label = rec
      ? [rec.specialty, rec.secondarySpecialty].filter(Boolean).join(" / ")
      : "";
    return { recommendedClinicians: recList, otherClinicians: restList, recSpecialtyLabel: label };
  }, [activeReport?.id, allClinicians]);

  const defaultClinicianId =
    preselectedClinician?.id ?? recommendedClinicians[0]?.id ?? allClinicians[0]?.id ?? PROTOTYPE_CLINICIANS[0].id;

  const [selectedClinicianId, setSelectedClinicianId] = useState(defaultClinicianId);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>(() =>
    state.reports.map((r) => r.id)
  );
  const [includeChart, setIncludeChart] = useState(true);
  const [careDraft, setCareDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const userChangedClinicianRef = useRef(Boolean(preselectedClinician));

  useEffect(() => {
    if (preselectedClinician) {
      userChangedClinicianRef.current = true;
      setSelectedClinicianId(preselectedClinician.id);
    }
  }, [preselectedClinician]);

  useEffect(() => {
    if (!userChangedClinicianRef.current && !preselectedClinician && recommendedClinicians[0]) {
      setSelectedClinicianId(recommendedClinicians[0].id);
    }
  }, [recommendedClinicians, preselectedClinician]);

  useEffect(() => {
    setSelectedReportIds((prev) => prev.filter((id) => state.reports.some((r) => r.id === id)));
  }, [state.reports]);

  const clinician =
    allClinicians.find((c) => c.id === selectedClinicianId) ??
    recommendedClinicians[0] ??
    allClinicians[0] ??
    PROTOTYPE_CLINICIANS[0];

  const isRegisteredDoctor = Boolean(clinician.isRegisteredDoctor && (clinician.doctorUid || clinician.id));
  const targetDoctorUid = isRegisteredDoctor ? (clinician.doctorUid || clinician.id) : null;
  const deterministicCloudGrantId =
    isFirebasePatient && user && targetDoctorUid
      ? buildDeterministicGrantId(user.id, targetDoctorUid)
      : null;

  const activeLocalPerms = selectActivePermissions(state);
  const activeCloudGrant = deterministicCloudGrantId
    ? cloudGrants.find((g) => g.id === deterministicCloudGrantId && g.status === "active") ?? null
    : null;
  const existingLocalGrant = activeLocalPerms.find((p) => p.clinicianId === clinician.id) ?? null;
  const effectiveActiveGrantId = activeCloudGrant?.id ?? existingLocalGrant?.id ?? null;

  const revokedCount = state.accessPermissions.filter((p) => p.status === "revoked").length;
  const canGrant = selectedReportIds.length > 0 || includeChart;
  const activeGrantCount = new Set([
    ...activeLocalPerms.map((p) => p.id),
    ...cloudGrants.filter((g) => g.status === "active").map((g) => g.id),
  ]).size;

  const toggleReportId = (id: string) => {
    setSelectedReportIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError("");
    setStatusMsg("");
    if (!canGrant) {
      setStatusMsg("Select at least one reviewed report or include your active nutrition chart.");
      return;
    }

    const grantId =
      deterministicCloudGrantId ?? existingLocalGrant?.id ?? `perm-${clinician.id}`;
    const isUpdate = Boolean(activeCloudGrant || existingLocalGrant);

    const nextPerm = {
      id: grantId,
      clinicianId: clinician.id,
      clinicianName: clinician.name,
      specialty: clinician.specialty,
      grantedReportIds: selectedReportIds,
      includeActiveNutritionChart: includeChart,
      grantedAtIso: new Date().toISOString(),
      status: "active" as const,
    };

    upsertPermission(nextPerm);

    if (isFirebasePatient && user && targetDoctorUid) {
      const res = await upsertAccessGrantCloud({
        patientUid: user.id,
        patientName: user.fullName || state.profile.displayName,
        patientEmail: user.email,
        doctorUid: targetDoctorUid,
        doctorEmail: clinician.doctorEmail,
        permission: nextPerm,
        reports: state.reports,
        activeChart: state.activeNutritionChart,
        existingCreatedAt: activeCloudGrant?.createdAt,
      });
      if (!res.ok) {
        setSyncError(res.error || "Could not save grant to cloud.");
        return;
      }
      void syncWorkspaceToCloud(user.id, state);
      setStatusMsg(
        isUpdate
          ? `Updated live access grant for ${clinician.name}.`
          : `Live access granted to ${clinician.name}! You can message them in real time below.`
      );
      return;
    }

    setStatusMsg(
      isUpdate
        ? `Updated local access for ${clinician.name}.`
        : isRegisteredDoctor
        ? `Saved local grant for ${clinician.name}. Sign in with a Patient account to enable real-time cloud delivery.`
        : `Saved local grant for ${clinician.name} (unregistered directory listing — local notes only).`
    );
  };

  const handleRevoke = async (permId: string) => {
    setSyncError("");
    revokePermission(permId);
    if (isFirebasePatient && cloudGrants.some((g) => g.id === permId)) {
      const res = await revokeAccessGrantCloud(permId);
      if (!res.ok) {
        setSyncError(res.error || "Could not revoke cloud access grant.");
        return;
      }
    }
    setStatusMsg("Access revoked. Shared reports and live chat are now locked.");
  };

  const patientSenderName = user?.fullName || state.profile.displayName || "Patient";

  const handleSendCareMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveActiveGrantId || !careDraft.trim() || sendingMsg) return;
    const text = careDraft.trim();
    setSyncError("");

    if (isFirebasePatient && user && isRegisteredDoctor && activeCloudGrant) {
      setSendingMsg(true);
      try {
        const res = await sendCareMessageCloud({
          grantId: activeCloudGrant.id,
          clinicianId: clinician.id,
          senderUid: user.id,
          senderRole: "patient",
          senderName: patientSenderName,
          text,
        });
        if (!res.ok) {
          setSyncError(res.error || "Message failed to send. Please try again.");
          return;
        }
        setCareDraft("");
      } finally {
        setSendingMsg(false);
      }
      return;
    }

    // Local fallback when offline / guest / static listing
    sendCareMessage(
      effectiveActiveGrantId,
      clinician.id,
      "patient",
      patientSenderName,
      text
    );
    setCareDraft("");
  };

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    const text = noteDraft.trim();
    if (!text) return;
    addLocalMessage({
      id: `msg-${Date.now()}`,
      clinicianId: clinician.id,
      sender: "patient",
      text,
      createdAtIso: new Date().toISOString(),
    });
    setNoteDraft("");
  };

  const localGrantMsgs = effectiveActiveGrantId
    ? (state.careMessages ?? []).filter((m) => m.grantId === effectiveActiveGrantId)
    : [];
  const cloudGrantMsgs = effectiveActiveGrantId ? cloudThreads[effectiveActiveGrantId] ?? [] : [];
  const careThread =
    isFirebasePatient && activeCloudGrant
      ? mergeAndSortCareMessages([], cloudGrantMsgs)
      : localGrantMsgs;
  const privateNotes = state.localMessages.filter((m) => m.clinicianId === clinician.id);

  // Unified permissions log combining live cloud grants + local-only grants
  const logItems = useMemo(() => {
    const byId = new Map<
      string,
      {
        id: string;
        clinicianId: string;
        clinicianName: string;
        specialty: string;
        status: "active" | "revoked";
        reportCount: number;
        reportLabels: string[];
        includeChart: boolean;
        updatedAt: string;
        isCloud: boolean;
      }
    >();

    for (const cg of cloudGrants) {
      byId.set(cg.id, {
        id: cg.id,
        clinicianId: cg.clinicianId,
        clinicianName: cg.clinicianName,
        specialty: cg.specialty,
        status: cg.status,
        reportCount: cg.sharedReports.length,
        reportLabels: cg.sharedReports.map((r) => `${r.title} · ${r.panelLabel}`),
        includeChart: Boolean(cg.sharedNutritionChart),
        updatedAt: cg.updatedAt,
        isCloud: true,
      });
    }
    for (const lp of state.accessPermissions) {
      if (byId.has(lp.id)) continue;
      const sharedLabels = lp.grantedReportIds
        .map((rid) => state.reports.find((r) => r.id === rid))
        .filter((r): r is ReviewedReport => Boolean(r))
        .map((r) => formatReportSharingLabel(r));
      byId.set(lp.id, {
        id: lp.id,
        clinicianId: lp.clinicianId,
        clinicianName: lp.clinicianName,
        specialty: lp.specialty,
        status: lp.status,
        reportCount: lp.grantedReportIds.length,
        reportLabels: sharedLabels,
        includeChart: lp.includeActiveNutritionChart,
        updatedAt: lp.grantedAtIso,
        isCloud: false,
      });
    }
    return [...byId.values()].sort(
      (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
    );
  }, [cloudGrants, state.accessPermissions, state.reports]);

  return (
    <>
      {!user && (
        <div className="guest-account-bar">
          <div>
            <strong>Guest mode active.</strong> Sign in with a Patient account to send real-time messages to Registered MarkCare Doctors.
          </div>
          <div className="btn-row">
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
              Create Patient Account
            </button>
          </div>
        </div>
      )}

      {syncError && (
        <div className="callout callout-danger small" role="alert">
          <strong>Messaging / Sync Error:</strong> {syncError}
        </div>
      )}

      {/* Granular Access Grant Form */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Grant Scoped Access to a Clinician</h2>
            <p className="card-subtitle">
              Choose the exact reviewed reports and whether to include your active nutrition chart.
            </p>
          </div>
          <span className="badge badge-emerald">
            {activeGrantCount} active {activeGrantCount === 1 ? "grant" : "grants"}
          </span>
        </div>

        <form onSubmit={(e) => void handleGrant(e)}>
          <label className="field">
            Select clinician
            <select
              value={clinician.id}
              onChange={(e) => {
                userChangedClinicianRef.current = true;
                setSelectedClinicianId(e.target.value);
                setStatusMsg("");
                setSyncError("");
              }}
            >
              {recommendedClinicians.length > 0 && (
                <optgroup
                  label={`Recommended for Your Active Report${recSpecialtyLabel ? ` (${recSpecialtyLabel})` : ""}`}
                >
                  {recommendedClinicians.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.isRegisteredDoctor ? "✓ " : ""}
                      {c.name} ({c.specialty} · {c.city}
                      {c.state ? `, ${c.state}` : ""}
                      {c.isRegisteredDoctor ? " · Registered" : " · Directory"})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="All Specialties">
                {otherClinicians.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.isRegisteredDoctor ? "✓ " : ""}
                    {c.name} ({c.specialty} · {c.city}
                    {c.state ? `, ${c.state}` : ""}
                    {c.isRegisteredDoctor ? " · Registered" : " · Directory"})
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

          {!isRegisteredDoctor && (
            <div className="callout callout-amber small mt-2" style={{ marginBottom: 10 }}>
              <strong>Unregistered Directory Listing</strong> — Local prep notes only. Choose a{" "}
              <strong>Registered MarkCare Doctor (✓)</strong> for live cross-account messaging.
            </div>
          )}

          {isRegisteredDoctor && (
            <div className="callout callout-emerald small mt-2" style={{ marginBottom: 10 }}>
              <strong>✓ Registered MarkCare Doctor</strong> — Reports and messages sync in real time directly to{" "}
              <strong>{clinician.name}</strong>&apos;s verified clinician account.
            </div>
          )}

          <fieldset className="group-box">
            <legend>Reviewed reports to share</legend>
            {state.reports.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                No reviewed reports in your portfolio yet.{" "}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate("reports")}
                >
                  Review a report
                </button>
              </p>
            ) : (
              state.reports.map((r) => (
                <label key={r.id} className="check-row">
                  <input
                    type="checkbox"
                    checked={selectedReportIds.includes(r.id)}
                    onChange={() => toggleReportId(r.id)}
                  />
                  <span>
                    <strong>{r.title}</strong>{" "}
                    <span className="muted">· {getReportPanelLabel(r)}</span>
                  </span>
                </label>
              ))
            )}
          </fieldset>

          <label className="check-row">
            <input
              type="checkbox"
              checked={includeChart}
              onChange={(e) => setIncludeChart(e.target.checked)}
            />
            <span>
              Include my active Nutrition Chart
              {state.activeNutritionChart
                ? ` (${state.activeNutritionChart.daysRequested}-day ${state.activeNutritionChart.foodPreference})`
                : " (none built yet)"}
            </span>
          </label>

          <div className="btn-row mt-2" style={{ alignItems: "center" }}>
            <button type="submit" className="btn btn-primary" disabled={!canGrant}>
              {activeCloudGrant || existingLocalGrant
                ? `Update access for ${clinician.name}`
                : `Grant access to ${clinician.name}`}
            </button>
          </div>

          {!canGrant && (
            <p className="small muted mt-1" style={{ marginBottom: 0 }}>
              Select at least one reviewed report or check &quot;Include my active Nutrition Chart&quot; to grant access.
            </p>
          )}
        </form>

        {statusMsg && (
          <p className="small mt-2" role="status" style={{ color: "var(--emerald)", fontWeight: 700, marginBottom: 0 }}>
            {statusMsg}
          </p>
        )}

        <p className="small muted mt-2" style={{ paddingTop: 10, borderTop: "1px dashed var(--border)", marginBottom: 0 }}>
          Privacy-first sharing · Raw lab PDFs, photos, and OCR text stay inside your browser and are never uploaded.
        </p>
      </section>

      {/* Real-Time Grant-Scoped Two-Way Care Conversation */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Care Conversation · {clinician.name}</h2>
            <p className="card-subtitle">
              {isFirebasePatient && activeCloudGrant && isRegisteredDoctor
                ? "Connected in real time via encrypted Firestore — replies appear automatically."
                : !isRegisteredDoctor
                ? "Unregistered Directory Listing (Local prep notes only — choose a Registered MarkCare Doctor for live chat)."
                : "Permission-gated conversation linked to your active grant."}
            </p>
          </div>
          <span
            className={`badge ${
              isFirebasePatient && activeCloudGrant
                ? "badge-emerald"
                : effectiveActiveGrantId
                ? "badge-amber"
                : "badge-neutral"
            }`}
          >
            {isFirebasePatient && activeCloudGrant
              ? "● Live Cloud Chat"
              : effectiveActiveGrantId
              ? "Local Grant"
              : "Locked"}
          </span>
        </div>

        {!effectiveActiveGrantId ? (
          <div className="empty-state">
            Grant access to a Registered MarkCare Doctor above to start a live conversation.
          </div>
        ) : (
          <>
            <div className="chat-log" aria-label="Two-way care conversation">
              {careThread.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>
                  Conversation unlocked with <strong>{clinician.name}</strong>. Send your first message below!
                </p>
              ) : (
                careThread.map((msg) => (
                  <div
                    key={msg.id}
                    className={`care-msg-bubble ${
                      msg.senderRole === "patient" ? "care-msg-patient" : "care-msg-doctor"
                    }`}
                  >
                    <div className="care-msg-meta">
                      <strong>{msg.senderName}</strong>
                      <span className={`badge ${msg.senderRole === "doctor" ? "badge-amber" : "badge-emerald"}`}>
                        {msg.senderRole === "doctor" ? "Doctor" : "Patient"}
                      </span>
                    </div>
                    <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{msg.text}</div>
                    <div className="care-msg-foot">
                      <small>{new Date(msg.createdAt).toLocaleString()}</small>
                      {!isFirebasePatient && (
                        <button
                          type="button"
                          className="care-msg-del"
                          aria-label="Delete message"
                          onClick={() => deleteCareMessage(msg.id)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={(e) => void handleSendCareMessage(e)}>
              <label className="field">
                Message to {clinician.name}
                <textarea
                  value={careDraft}
                  rows={2}
                  onChange={(e) => setCareDraft(e.target.value)}
                  placeholder="e.g., Hi Doctor, could you review my latest report?"
                />
              </label>
              <div className="btn-row mt-2">
                <button type="submit" className="btn btn-primary" disabled={!careDraft.trim() || sendingMsg}>
                  {sendingMsg ? "Sending…" : "Send message"}
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      {/* Active & Revoked Permissions List */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Access Permissions Log</h2>
            <p className="card-subtitle">
              Revoking a grant immediately removes your reports and locks the conversation from the clinician&apos;s view.
            </p>
          </div>
          {revokedCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={clearRevokedPermissions}
            >
              Clear revoked ({revokedCount})
            </button>
          )}
        </div>

        {logItems.length === 0 ? (
          <div className="empty-state">
            No clinician permissions created yet. Select a clinician above to grant scoped access.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {logItems.map((perm) => (
              <div key={perm.id} className="mini-card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <div>
                    <strong>{perm.clinicianName}</strong>{" "}
                    <span className="small muted">· {perm.specialty}</span>{" "}
                    {perm.isCloud && <span className="badge badge-neutral">Cloud</span>}
                    <div className="small muted">
                      {perm.reportLabels.length > 0
                        ? `Reports: ${perm.reportLabels.join(", ")}`
                        : `${perm.reportCount} ${perm.reportCount === 1 ? "report" : "reports"}`}
                      {" · "}Nutrition chart:{" "}
                      {perm.includeChart ? "Included" : "Not shared"} · Updated{" "}
                      {new Date(perm.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="btn-row">
                    <span className={`badge ${perm.status === "active" ? "badge-emerald" : "badge-neutral"}`}>
                      {perm.status}
                    </span>
                    {perm.status === "active" && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            userChangedClinicianRef.current = true;
                            setSelectedClinicianId(perm.clinicianId);
                          }}
                        >
                          Open chat
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void handleRevoke(perm.id)}
                        >
                          Revoke access
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Collapsible Private Local Prep Notes */}
      <details className="accordion">
        <summary>
          <span>Private Visit Preparation Notes ({privateNotes.length}) — not shared with clinician</span>
          <span className="badge badge-neutral">Local draft only</span>
        </summary>
        <div className="accordion-body">
          <div className="chat-log mt-2" aria-label="Local draft note log">
            {privateNotes.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                No private draft notes with {clinician.name} yet.
              </p>
            ) : (
              privateNotes.map((msg) => (
                <div key={msg.id} className={`bubble ${msg.sender === "patient" ? "user" : ""}`}>
                  <div>{msg.text}</div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 6 }}>
                    <small style={{ opacity: 0.78, fontSize: "0.72rem" }}>
                      Private draft · {new Date(msg.createdAtIso).toLocaleTimeString()}
                    </small>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: "2px 8px", fontSize: "0.72rem", minHeight: 0 }}
                      onClick={() => deleteLocalMessage(msg.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSendNote}>
            <label className="field">
              Add a private reminder note for yourself
              <textarea
                value={noteDraft}
                rows={2}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="e.g., Remember to bring previous thyroid printout to my appointment."
              />
            </label>
            <div className="btn-row mt-2">
              <button type="submit" className="btn btn-secondary" disabled={!noteDraft.trim()}>
                Save private note
              </button>
            </div>
          </form>
        </div>
      </details>
    </>
  );
};
