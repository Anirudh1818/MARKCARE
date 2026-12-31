import React, { useEffect, useMemo, useRef, useState } from "react";
import { PROTOTYPE_CLINICIANS } from "../data/clinicianDirectory";
import {
  classifyDetectedReportType,
  recommendSpecialistForReport,
} from "../engines/reportExplanationEngine";
import { getRegisteredDoctorListings, useAuth } from "../lib/authStore";
import {
  mergeRegisteredDoctors,
  sendCareMessageCloud,
  subscribeCareMessagesCloud,
  subscribeRegisteredDoctorsCloud,
  syncWorkspaceToCloud,
  upsertAccessGrantCloud,
} from "../lib/firestoreSync";
import { selectActivePermissions, selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { ClinicianListing, ReviewedReport, WorkspaceRoute } from "../types/mark2";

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

  useEffect(() => {
    const unsub = subscribeRegisteredDoctorsCloud(setCloudDoctors);
    return () => {
      if (unsub) unsub();
    };
  }, []);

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
    preselectedClinician?.id ?? recommendedClinicians[0]?.id ?? PROTOTYPE_CLINICIANS[0].id;

  const [selectedClinicianId, setSelectedClinicianId] = useState(defaultClinicianId);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>(() =>
    state.reports.map((r) => r.id)
  );
  const [includeChart, setIncludeChart] = useState(true);
  const [careDraft, setCareDraft] = useState("");
  const [doctorEmailInput, setDoctorEmailInput] = useState("");
  const [cloudMessages, setCloudMessages] = useState<typeof state.careMessages>([]);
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

  // Auto-fill registered doctor's email for seamless cross-device Firebase sharing
  useEffect(() => {
    if (clinician?.doctorEmail) {
      setDoctorEmailInput(clinician.doctorEmail);
    }
  }, [clinician?.id, clinician?.doctorEmail]);
  const activePerms = selectActivePermissions(state);
  const revokedCount = state.accessPermissions.filter((p) => p.status === "revoked").length;
  const existingActiveGrant = activePerms.find((p) => p.clinicianId === clinician.id) ?? null;
  const canGrant = selectedReportIds.length > 0 || includeChart;

  // Live Firestore onSnapshot message sync when signed in via Firebase on an active grant
  useEffect(() => {
    if (!existingActiveGrant || user?.authProvider !== "firebase") {
      setCloudMessages([]);
      return;
    }
    const unsub = subscribeCareMessagesCloud(existingActiveGrant.id, setCloudMessages);
    return () => {
      if (unsub) unsub();
    };
  }, [existingActiveGrant?.id, user?.authProvider]);

  const toggleReportId = (id: string) => {
    setSelectedReportIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGrant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGrant) {
      setStatusMsg("Select at least one reviewed report or include your active nutrition chart.");
      return;
    }
    const isUpdate = Boolean(existingActiveGrant);
    const nextPerm = {
      id: existingActiveGrant?.id ?? `perm-${clinician.id}`,
      clinicianId: clinician.id,
      clinicianName: clinician.name,
      specialty: clinician.specialty,
      grantedReportIds: selectedReportIds,
      includeActiveNutritionChart: includeChart,
      grantedAtIso: new Date().toISOString(),
      status: "active" as const,
    };
    upsertPermission(nextPerm);
    if (user?.authProvider === "firebase") {
      void upsertAccessGrantCloud({
        patientUid: user.id,
        patientName: user.fullName || state.profile.displayName,
        permission: nextPerm,
        reports: state.reports,
        activeChart: state.activeNutritionChart,
        doctorEmail: doctorEmailInput.trim() || clinician.doctorEmail || undefined,
      });
      void syncWorkspaceToCloud(user.id, state);
    }
    setStatusMsg(
      isUpdate
        ? `Updated shared access for ${clinician.name}. Overview & Clinician portal synced.`
        : `Granted scoped access to ${clinician.name}. Two-way care chat & Clinician portal unlocked.`
    );
  };

  const patientSenderName = user?.fullName || state.profile.displayName || "Patient";

  const handleSendCareMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!existingActiveGrant || !careDraft.trim()) return;
    const text = careDraft.trim();
    const createdAt = new Date().toISOString();
    const msgId = `care-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    sendCareMessage(
      existingActiveGrant.id,
      clinician.id,
      "patient",
      patientSenderName,
      text
    );
    if (user?.authProvider === "firebase") {
      void sendCareMessageCloud({
        grantId: existingActiveGrant.id,
        senderUid: user.id,
        message: {
          id: msgId,
          grantId: existingActiveGrant.id,
          clinicianId: clinician.id,
          senderRole: "patient",
          senderName: patientSenderName,
          text,
          createdAt,
        },
      });
    }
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

  const localGrantMsgs = existingActiveGrant
    ? (state.careMessages ?? []).filter((m) => m.grantId === existingActiveGrant.id)
    : [];
  const careThread =
    user?.authProvider === "firebase" && cloudMessages.length > 0
      ? cloudMessages
      : localGrantMsgs;
  const privateNotes = state.localMessages.filter((m) => m.clinicianId === clinician.id);

  return (
    <>
      {!user && (
        <div className="guest-account-bar">
          <div>
            <strong>Guest mode active.</strong> You can test access grants &amp; care messaging right away, or sign in to personalize your sender identity.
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
            {activePerms.length} active {activePerms.length === 1 ? "grant" : "grants"}
          </span>
        </div>

        <form onSubmit={handleGrant}>
          <label className="field">
            Select clinician
            <select
              value={clinician.id}
              onChange={(e) => {
                userChangedClinicianRef.current = true;
                setSelectedClinicianId(e.target.value);
                setStatusMsg("");
              }}
            >
              {recommendedClinicians.length > 0 && (
                <optgroup
                  label={`Recommended for Your Active Report${recSpecialtyLabel ? ` (${recSpecialtyLabel})` : ""}`}
                >
                  {recommendedClinicians.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.specialty} · {c.city}, {c.region})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="All Specialties">
                {otherClinicians.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.specialty} · {c.city}, {c.region})
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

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

          {user?.authProvider === "firebase" && (
            <label className="field mt-1">
              Doctor email for cross-device sharing (optional)
              <input
                type="email"
                value={doctorEmailInput}
                onChange={(e) => setDoctorEmailInput(e.target.value)}
                placeholder="doctor@clinic.org"
              />
            </label>
          )}

          <div className="btn-row mt-2" style={{ alignItems: "center" }}>
            <button type="submit" className="btn btn-primary" disabled={!canGrant}>
              {existingActiveGrant
                ? `Update access for ${clinician.name}`
                : `Grant access to ${clinician.name}`}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate("clinician")}
            >
              Open Clinician portal ↗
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
          Permission-gated sharing · Access grants control what appears in Clinician Portal. Connect Firebase Auth &amp; Firestore to enable live multi-device doctor–patient chat.
        </p>
      </section>

      {/* Real Grant-Scoped Two-Way Care Conversation */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Care Conversation · {clinician.name}</h2>
            <p className="card-subtitle">
              Two-way permission-gated messages synced directly with the Clinician Portal.
            </p>
          </div>
          <span className={`badge ${existingActiveGrant ? "badge-emerald" : "badge-neutral"}`}>
            {existingActiveGrant ? "Active Grant" : "Locked"}
          </span>
        </div>

        {!existingActiveGrant ? (
          <div className="empty-state">
            Grant access to a clinician above to start a permission-gated conversation.
          </div>
        ) : (
          <>
            <div className="chat-log" aria-label="Two-way care conversation">
              {careThread.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>
                  Conversation unlocked with <strong>{clinician.name}</strong>. Send your first message below, then open <strong>Clinician portal</strong> to reply as a doctor!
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
                      <button
                        type="button"
                        className="care-msg-del"
                        aria-label="Delete message"
                        onClick={() => deleteCareMessage(msg.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendCareMessage}>
              <label className="field">
                Message to {clinician.name}
                <textarea
                  value={careDraft}
                  rows={2}
                  onChange={(e) => setCareDraft(e.target.value)}
                  placeholder="e.g., Could you review my elevated ESR on Report 4846 and let me know if I should retest?"
                />
              </label>
              <div className="btn-row mt-2">
                <button type="submit" className="btn btn-primary" disabled={!careDraft.trim()}>
                  Send message
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate("clinician")}
                >
                  View in Clinician portal ↗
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
              Revoking a grant immediately hides shared records and locks that conversation in the Clinician portal.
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

        {state.accessPermissions.length === 0 ? (
          <div className="empty-state">
            No clinician permissions created yet. Select a clinician above to grant scoped access.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {state.accessPermissions.map((perm) => {
              const sharedLabels = perm.grantedReportIds
                .map((rid) => state.reports.find((r) => r.id === rid))
                .filter((r): r is ReviewedReport => Boolean(r))
                .map((r) => formatReportSharingLabel(r));

              return (
                <div key={perm.id} className="mini-card">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <div>
                      <strong>{perm.clinicianName}</strong>{" "}
                      <span className="small muted">· {perm.specialty}</span>
                      <div className="small muted">
                        {sharedLabels.length > 0
                          ? `Reports: ${sharedLabels.join(", ")}`
                          : `${perm.grantedReportIds.length} ${perm.grantedReportIds.length === 1 ? "report" : "reports"}`}
                        {" · "}Nutrition chart:{" "}
                        {perm.includeActiveNutritionChart ? "Included" : "Not shared"} · Updated{" "}
                        {new Date(perm.grantedAtIso).toLocaleString()}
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
                            onClick={() => {
                              revokePermission(perm.id);
                              if (user?.authProvider === "firebase") {
                                void upsertAccessGrantCloud({
                                  patientUid: user.id,
                                  patientName: user.fullName || state.profile.displayName,
                                  permission: { ...perm, status: "revoked" },
                                  reports: state.reports,
                                  activeChart: state.activeNutritionChart,
                                });
                              }
                            }}
                          >
                            Revoke access
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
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
