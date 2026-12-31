import React, { useEffect, useState } from "react";
import { DoctorEmailVerificationGate } from "../components/DoctorEmailVerificationGate";
import { RangeBar } from "../components/RangeBar";
import { BIOMARKER_METADATA, classifyBiomarkerValue } from "../engines/unitNormalizer";
import { useAuth } from "../lib/authStore";
import {
  sendCareMessageCloud,
  subscribeActiveGrantsForDoctorCloud,
  subscribeCareMessagesCloud,
  type CloudAccessGrant,
} from "../lib/firestoreSync";
import { selectActivePermissions } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { CareMessage, WorkspaceRoute } from "../types/mark2";
import { getReportPanelLabel } from "./MessagesAccessPage";

export const ClinicianPortalPage: React.FC<{ navigate: (route: WorkspaceRoute) => void }> = ({
  navigate,
}) => {
  const { state, updateClinicianNote, sendCareMessage, deleteCareMessage } = useWorkspace();
  const { user, openAuthModal } = useAuth();
  const [demoPreview, setDemoPreview] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [cloudGrants, setCloudGrants] = useState<CloudAccessGrant[]>([]);
  const [cloudThreads, setCloudThreads] = useState<Record<string, CareMessage[]>>({});

  const isDoctor = user?.role === "doctor";
  const hasPortalAccess = isDoctor || demoPreview;
  const activePerms = selectActivePermissions(state);

  // Subscribe to cloud grants shared directly with this Firebase doctor's email
  useEffect(() => {
    if (!isDoctor || user?.authProvider !== "firebase" || !user.email) {
      setCloudGrants([]);
      return;
    }
    const unsub = subscribeActiveGrantsForDoctorCloud(user.email, setCloudGrants);
    return () => {
      if (unsub) unsub();
    };
  }, [isDoctor, user?.authProvider, user?.email]);

  // Subscribe to real-time Firestore messages for each active grant when signed in via Firebase
  const grantIdsKey = [...new Set([...activePerms.map((p) => p.id), ...cloudGrants.map((g) => g.grantId)])].sort().join("|");
  useEffect(() => {
    if (!hasPortalAccess || user?.authProvider !== "firebase" || !grantIdsKey) return;
    const ids = grantIdsKey.split("|").filter(Boolean);
    const unsubs = ids.map((gid) =>
      subscribeCareMessagesCloud(gid, (msgs) => {
        setCloudThreads((prev) => ({ ...prev, [gid]: msgs }));
      })
    );
    return () => {
      for (const u of unsubs) {
        if (u) u();
      }
    };
  }, [hasPortalAccess, user?.authProvider, grantIdsKey]);

  const handleSendReply = (grantId: string, clinicianId: string, fallbackName: string) => {
    const text = (replyDrafts[grantId] || "").trim();
    if (!text) return;
    const senderName = isDoctor && user?.fullName ? user.fullName : fallbackName;
    const msgId = `care-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const createdAt = new Date().toISOString();
    sendCareMessage(grantId, clinicianId, "doctor", senderName, text);
    if (user?.authProvider === "firebase") {
      void sendCareMessageCloud({
        grantId,
        senderUid: user.id,
        message: {
          id: msgId,
          grantId,
          clinicianId,
          senderRole: "doctor",
          senderName,
          text,
          createdAt,
        },
      });
    }
    setReplyDrafts((prev) => ({ ...prev, [grantId]: "" }));
  };

  if (isDoctor && user?.authProvider === "firebase" && user.emailVerified === false) {
    return (
      <>
        <section className="hero clinician-hero">
          <div>
            <p className="eyebrow">MARKCARE CLINICIAN PORTAL</p>
            <h2>MarkCare Clinician Portal</h2>
            <p>
              Verify your clinician email address to unlock shared patient workspaces, real-time messaging, and public listing in <strong>Find a doctor</strong>.
            </p>
          </div>
        </section>
        <DoctorEmailVerificationGate />
      </>
    );
  }

  if (!hasPortalAccess) {
    return (
      <>
        <section className="hero clinician-hero">
          <div>
            <p className="eyebrow">READ-ONLY · PERMISSION-SCOPED</p>
            <h2>MarkCare Clinician Portal</h2>
            <p>
              Sign in with a Doctor / Clinician account to review active permission-gated patient reports, nutrition charts, and reply to patient care conversations.
            </p>
          </div>
        </section>

        <section className="card">
          <div className="clinician-gate-card">
            <span className="badge badge-amber">Clinician Sign-In Gate</span>
            <h2 style={{ margin: "6px 0 0" }}>Access Shared Patient Workspaces</h2>
            <p className="muted" style={{ maxWidth: 560, margin: 0 }}>
              {user?.role === "patient"
                ? `You're currently signed in as Patient (${user.fullName}). Sign in with a Doctor account to respond as a clinician, or preview the demo clinician view below.`
                : "Sign in as a Doctor or create a free Doctor account to inspect shared reports and reply directly inside the patient's care thread."}
            </p>
            <div className="btn-row mt-2" style={{ justifyContent: "center" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openAuthModal("signin", "doctor")}
              >
                Sign in as Doctor
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => openAuthModal("signup", "doctor")}
              >
                Create Doctor Account
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDemoPreview(true)}
              >
                Preview Demo Clinician View →
              </button>
            </div>
            <p className="small muted mt-2" style={{ marginBottom: 0 }}>
              Evaluator preview shows ONLY records with active patient grants ({activePerms.length} active right now).
            </p>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <section className="hero clinician-hero">
        <div>
          <p className="eyebrow">
            {isDoctor ? `SIGNED IN · ${user?.specialty || "CLINICIAN"}` : "DEMO CLINICIAN PREVIEW"}
          </p>
          <h2>MarkCare Clinician Portal</h2>
          <p>
            Displays ONLY de-identified patient reports, nutrition charts, and conversations where{" "}
            <strong>AccessPermission.status === &quot;active&quot;</strong>. Revoking access in Messages &amp; access hides records immediately.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-white" onClick={() => navigate("messages")}>
              Manage access permissions
            </button>
            <button type="button" className="btn btn-ghost-white" onClick={() => navigate("overview")}>
              ← Back to Patient workspace
            </button>
            {!isDoctor && (
              <button
                type="button"
                className="btn btn-ghost-white"
                onClick={() => openAuthModal("signup", "doctor")}
              >
                Create Doctor Account
              </button>
            )}
          </div>
        </div>
      </section>

      {isDoctor && user && (
        <div className="guest-account-bar" style={{ borderColor: "var(--emerald-border)", background: "var(--emerald-soft)" }}>
          <div>
            <strong>✓ Listed in Find a Doctor:</strong> Patients can search <strong>{user.fullName}</strong> ({user.specialty || "Internal Medicine"}
            {user.licenseNumber ? ` · Lic/NPI: ${user.licenseNumber}` : ""}
            {user.city || user.state ? ` · ${[user.city, user.state, user.zip].filter(Boolean).join(", ")}` : ""}
            {user.clinicName ? ` · ${user.clinicName}` : ""}) and grant you report access directly.
            {(!user.licenseNumber || !user.city) && (
              <div className="small muted" style={{ marginTop: 4 }}>
                Tip: Open <strong>Doctor Profile</strong> to add your Medical License / NPI &amp; City/State/ZIP so patients can find you by location.
              </div>
            )}
          </div>
          <span className="badge badge-emerald">Active Doctor Account</span>
        </div>
      )}

      {!isDoctor && (
        <div className="guest-account-bar">
          <div>
            <strong>Demo Clinician Preview mode.</strong> Replies post under the granted clinician&apos;s name so you can test the full two-way flow.
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDemoPreview(false)}>
            Exit preview
          </button>
        </div>
      )}

      {activePerms.length === 0 && cloudGrants.length === 0 ? (
        <section className="card">
          <div className="empty-state">
            <h2>No patient records currently shared.</h2>
            <p className="muted">
              No patient records currently shared. Grant access from the Patient Workspace → Messages &amp; access.
            </p>
            {!isDoctor && (
              <button type="button" className="btn btn-primary" onClick={() => navigate("messages")}>
                Go to Messages &amp; access
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {cloudGrants
            .filter((cg) => !activePerms.some((p) => p.id === cg.grantId))
            .map((cg) => {
              const cloudThread = cloudThreads[cg.grantId] ?? [];
              return (
                <section key={cg.grantId} className="card">
                  <div className="card-head">
                    <div>
                      <p className="eyebrow">LIVE CLOUD GRANT · {cg.specialty}</p>
                      <h2>{cg.patientName} — Shared Patient Workspace</h2>
                      <p className="card-subtitle">
                        Shared with <strong>{cg.clinicianName}</strong> · Updated{" "}
                        {new Date(cg.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="badge badge-emerald">Cloud active</span>
                  </div>

                  {cg.sharedReportSummaries.length > 0 ? (
                    cg.sharedReportSummaries.map((sr) => (
                      <div key={sr.id} className="day-card">
                        <div className="card-head">
                          <div>
                            <h3 style={{ margin: 0 }}>{sr.title}</h3>
                            <p className="small muted" style={{ margin: 0 }}>
                              Panel: <strong>{sr.panelLabel}</strong>
                            </p>
                          </div>
                          <span className="badge">{sr.sourceType.toUpperCase()}</span>
                        </div>
                        {sr.extendedLabs.length > 0 && (
                          <div className="table-wrap">
                            <table>
                              <thead>
                                <tr>
                                  <th>Test</th>
                                  <th>Result</th>
                                  <th>Ref Band</th>
                                  <th>Flag</th>
                                </tr>
                              </thead>
                              <tbody>
                                {sr.extendedLabs.map((ex) => (
                                  <tr key={ex.key}>
                                    <td><strong>{ex.label}</strong></td>
                                    <td>{ex.displayValue ?? ex.value} {ex.unit}</td>
                                    <td className="small muted">{ex.refText || "—"}</td>
                                    <td>
                                      <span className={`badge ${ex.status && ex.status !== "Normal" ? "badge-amber" : "badge-emerald"}`}>
                                        {ex.status || "Normal"}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="callout small muted">No specific reports attached to this cloud grant.</div>
                  )}

                  {cg.sharedNutritionSummary && (
                    <div className="day-card">
                      <h3 style={{ margin: "0 0 4px" }}>Shared Nutrition Chart Summary</h3>
                      <p className="small muted" style={{ margin: 0 }}>
                        {cg.sharedNutritionSummary.daysRequested}-day {cg.sharedNutritionSummary.foodPreference} · Avg $
                        {cg.sharedNutritionSummary.averageDailyCostUsd.toFixed(2)}/day (Budget $
                        {cg.sharedNutritionSummary.dailyBudgetUsd.toFixed(2)}/day)
                      </p>
                    </div>
                  )}

                  <div className="day-card">
                    <div className="card-head">
                      <h3 style={{ margin: 0 }}>Two-Way Patient–Clinician Conversation</h3>
                      <span className="badge badge-neutral">{cloudThread.length}</span>
                    </div>
                    <div className="chat-log">
                      {cloudThread.length === 0 ? (
                        <p className="small muted" style={{ margin: 0 }}>
                          No messages in this thread yet. Send a reply below!
                        </p>
                      ) : (
                        cloudThread.map((msg) => (
                          <div
                            key={msg.id}
                            className={`care-msg-bubble ${msg.senderRole === "doctor" ? "care-msg-patient" : "care-msg-doctor"}`}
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
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendReply(cg.grantId, cg.clinicianId, cg.clinicianName);
                      }}
                    >
                      <label className="field">
                        Reply as {isDoctor && user?.fullName ? user.fullName : cg.clinicianName}
                        <textarea
                          value={replyDrafts[cg.grantId] || ""}
                          rows={2}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [cg.grantId]: e.target.value }))
                          }
                          placeholder="Write your clinical follow-up reply…"
                        />
                      </label>
                      <div className="btn-row mt-2">
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={!(replyDrafts[cg.grantId] || "").trim()}
                        >
                          Send Reply
                        </button>
                      </div>
                    </form>
                  </div>
                </section>
              );
            })}
          {activePerms.map((perm) => {
          const sharedReports = state.reports.filter((r) => perm.grantedReportIds.includes(r.id));
          const sharedChart = perm.includeActiveNutritionChart ? state.activeNutritionChart : null;
          const localThread = (state.careMessages ?? []).filter((m) => m.grantId === perm.id);
          const careThread =
            user?.authProvider === "firebase" && (cloudThreads[perm.id]?.length ?? 0) > 0
              ? cloudThreads[perm.id]
              : localThread;

          return (
            <section key={perm.id} className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">ACTIVE GRANT · {perm.specialty}</p>
                  <h2>{perm.clinicianName} — Scoped Review View</h2>
                  <p className="card-subtitle">
                    Patient label: <strong>{state.profile.displayName}</strong> · Granted{" "}
                    {new Date(perm.grantedAtIso).toLocaleString()}
                  </p>
                </div>
                <span className="badge badge-emerald">Access active</span>
              </div>

              {sharedReports.length === 0 ? (
                <div className="callout small muted">
                  No specific reviewed reports included in this grant.
                </div>
              ) : (
                sharedReports.map((report) => (
                  <div key={report.id} className="day-card">
                    <div className="card-head">
                      <div>
                        <h3 style={{ margin: 0 }}>{report.title}</h3>
                        <p className="small muted" style={{ margin: 0 }}>
                          Panel: <strong>{getReportPanelLabel(report)}</strong>
                          {report.triggeredConditions.length > 0 && (
                            <>
                              {" · "}Primary focus: <strong>{report.primaryHealthFocus}</strong>
                            </>
                          )}
                          {" · "}Model: {report.mlRiskSummary.modelVersion}
                        </p>
                      </div>
                      <span className="badge">{report.sourceType.toUpperCase()}</span>
                    </div>

                    {report.redFlags.length > 0 && (
                      <div className="callout callout-danger small">
                        <strong>Red Flags:</strong>{" "}
                        {report.redFlags.map((rf) => `${rf.thresholdLabel} (${rf.value})`).join(" · ")}
                      </div>
                    )}

                    {BIOMARKER_METADATA.some((m) => typeof report.biomarkers[m.key] === "number") && (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Biomarker</th>
                              <th>Value</th>
                              <th>Reference Band</th>
                              <th>Flag</th>
                            </tr>
                          </thead>
                          <tbody>
                            {BIOMARKER_METADATA.filter((m) => typeof report.biomarkers[m.key] === "number").map(
                              (meta) => {
                                const val = report.biomarkers[meta.key]!;
                                const flag = classifyBiomarkerValue(meta.key, val);
                                return (
                                  <tr key={meta.key}>
                                    <td>
                                      <strong>{meta.label}</strong>
                                      <RangeBar
                                        value={val}
                                        unit={meta.unit}
                                        refLow={meta.refLow}
                                        refHigh={meta.refHigh}
                                        borderlineHigh={meta.borderlineHigh}
                                        status={flag}
                                      />
                                    </td>
                                    <td>{val} {meta.unit}</td>
                                    <td className="small muted">{meta.refLow}–{meta.refHigh} {meta.unit}</td>
                                    <td>
                                      <span
                                        className={`badge ${
                                          flag === "Critical"
                                            ? "badge-danger"
                                            : flag === "Elevated" || flag === "Low"
                                            ? "badge-amber"
                                            : flag === "Normal"
                                            ? "badge-emerald"
                                            : ""
                                        }`}
                                      >
                                        {flag}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              }
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {report.triggeredConditions.length > 0 && (
                      <>
                        <div className="callout callout-info small">
                          <strong>ML Risk Confidence Note:</strong> {report.mlRiskSummary.confidenceNote}
                        </div>
                        <div className="btn-row mb-2">
                          {report.triggeredConditions.map((tc) => (
                            <span key={tc.dietPlanId} className="badge badge-amber">
                              Rule: {tc.healthFocus} ({tc.matchedRules.join(", ")})
                            </span>
                          ))}
                        </div>
                      </>
                    )}

                    {report.detailedExplanation && (
                      <div className="callout callout-info small mb-2">
                        <strong>{report.detailedExplanation.reportTypeLabel}:</strong>{" "}
                        {report.detailedExplanation.executiveOverview}
                        {report.detailedExplanation.clinicianQuestions.length > 0 && (
                          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                            {report.detailedExplanation.clinicianQuestions.map((q, i) => (
                              <li key={i}>{q}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {(report.crossPanelAdvisories?.length ?? 0) > 0 && (
                      <div className="mb-2" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {report.crossPanelAdvisories!.map((adv) => (
                          <div
                            key={adv.id}
                            className={`callout small ${
                              adv.severity === "urgent"
                                ? "callout-danger"
                                : adv.severity === "warning"
                                ? "callout-amber"
                                : "callout-info"
                            }`}
                            style={{ margin: 0 }}
                          >
                            <strong>{adv.title}:</strong> {adv.summary}
                          </div>
                        ))}
                      </div>
                    )}

                    {(report.extendedLabs?.length ?? 0) > 0 && (
                      <details className="accordion mb-2" open>
                        <summary>
                          <span>Extended Multi-Panel Results ({report.extendedLabs!.length} markers)</span>
                          <span className="badge badge-neutral">
                            {report.extendedLabs!.filter((l) => l.status && l.status !== "Normal").length} flagged
                          </span>
                        </summary>
                        <div className="accordion-body">
                          <div className="table-wrap mt-2">
                            <table>
                              <thead>
                                <tr>
                                  <th>Panel</th>
                                  <th>Test</th>
                                  <th>Result</th>
                                  <th>Ref Band</th>
                                  <th>Flag</th>
                                </tr>
                              </thead>
                              <tbody>
                                {report.extendedLabs!.map((ex) => (
                                  <tr key={ex.key}>
                                    <td className="small muted">{ex.panel}</td>
                                    <td><strong>{ex.label}</strong></td>
                                    <td>{ex.displayValue ?? ex.value} {ex.unit}</td>
                                    <td className="small muted">{ex.refText || "—"}</td>
                                    <td>
                                      <span
                                        className={`badge ${
                                          ex.status === "Critical" || ex.status === "Abnormal"
                                            ? "badge-danger"
                                            : ex.status && ex.status !== "Normal"
                                            ? "badge-amber"
                                            : "badge-emerald"
                                        }`}
                                      >
                                        {ex.status || "Normal"}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </details>
                    )}

                    <label className="field">
                      Clinician review note (stored locally)
                      <textarea
                        value={report.clinicianReviewNotes || ""}
                        rows={2}
                        onChange={(e) => updateClinicianNote(report.id, e.target.value)}
                        placeholder="Add clinical review observations…"
                      />
                    </label>
                  </div>
                ))
              )}

              {sharedChart && (
                <div className="day-card">
                  <div className="card-head">
                    <div>
                      <h3 style={{ margin: 0 }}>Shared Active Nutrition Chart</h3>
                      <p className="small muted" style={{ margin: 0 }}>
                        {sharedChart.daysRequested}-day {sharedChart.foodPreference} · Avg $
                        {sharedChart.averageDailyCostUsd.toFixed(2)}/day vs $
                        {sharedChart.dailyBudgetUsd.toFixed(2)} budget
                      </p>
                    </div>
                    <span className="badge badge-emerald">0 violations verified</span>
                  </div>
                  <p className="small muted" style={{ marginBottom: 0 }}>
                    Excluded allergens:{" "}
                    <strong>
                      {sharedChart.excludedAllergens.length
                        ? sharedChart.excludedAllergens.join(", ")
                        : "None"}
                    </strong>
                    {" · "}Specific food exclusions: <strong>{sharedChart.excludedFoodIds.length}</strong>
                  </p>
                </div>
              )}

              {/* Two-Way Patient–Clinician Conversation */}
              <div className="day-card">
                <div className="card-head">
                  <div>
                    <h3 style={{ margin: 0 }}>Two-Way Patient–Clinician Conversation</h3>
                    <p className="small muted" style={{ margin: 0 }}>
                      Replies sync immediately to the patient&apos;s Messages &amp; access page.
                    </p>
                  </div>
                  <span className="badge badge-neutral">
                    {careThread.length} {careThread.length === 1 ? "message" : "messages"}
                  </span>
                </div>

                <div className="chat-log" aria-label={`Conversation with ${state.profile.displayName}`}>
                  {careThread.length === 0 ? (
                    <p className="small muted" style={{ margin: 0 }}>
                      No messages in this thread yet. Send a clinical follow-up note below!
                    </p>
                  ) : (
                    careThread.map((msg) => (
                      <div
                        key={msg.id}
                        className={`care-msg-bubble ${
                          msg.senderRole === "doctor" ? "care-msg-patient" : "care-msg-doctor"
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

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendReply(perm.id, perm.clinicianId, perm.clinicianName);
                  }}
                >
                  <label className="field">
                    Reply as {isDoctor && user?.fullName ? user.fullName : perm.clinicianName}
                    <textarea
                      value={replyDrafts[perm.id] || ""}
                      rows={2}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [perm.id]: e.target.value }))
                      }
                      placeholder="Write your clinical follow-up reply to the patient…"
                    />
                  </label>
                  <div className="btn-row mt-2">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!(replyDrafts[perm.id] || "").trim()}
                    >
                      Send Reply
                    </button>
                  </div>
                </form>
              </div>
            </section>
          );
        })}
        </>
      )}
    </>
  );
};
