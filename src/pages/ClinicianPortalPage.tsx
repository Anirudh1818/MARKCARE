import React, { useEffect, useState } from "react";
import { DoctorEmailVerificationGate } from "../components/DoctorEmailVerificationGate";
import { canAccessClinicianPortal, useAuth } from "../lib/authStore";
import {
  mergeAndSortCareMessages,
  sendCareMessageCloud,
  subscribeActiveGrantsForDoctorCloud,
  subscribeCareMessagesCloud,
  type CloudAccessGrant,
} from "../lib/firestoreSync";
import { selectActivePermissions } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { CareMessage, WorkspaceRoute } from "../types/mark2";

export const ClinicianPortalPage: React.FC<{ navigate: (route: WorkspaceRoute) => void }> = ({
  navigate,
}) => {
  const { state, sendCareMessage, deleteCareMessage } = useWorkspace();
  const { user, openAuthModal } = useAuth();
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [cloudGrants, setCloudGrants] = useState<CloudAccessGrant[]>([]);
  const [cloudThreads, setCloudThreads] = useState<Record<string, CareMessage[]>>({});
  const [syncError, setSyncError] = useState("");
  const [sendingGrantId, setSendingGrantId] = useState<string | null>(null);

  const isDoctor = user?.role === "doctor";
  const isFirebaseDoctor = isDoctor && user?.authProvider === "firebase";
  const portalAllowed = canAccessClinicianPortal(user);

  // Live Firestore grants keyed strictly by exact Firebase doctorUid (NO composite index needed)
  useEffect(() => {
    if (!portalAllowed || !isFirebaseDoctor || !user?.id) {
      setCloudGrants([]);
      return;
    }
    const unsub = subscribeActiveGrantsForDoctorCloud(
      user.id,
      (grants) => setCloudGrants(grants),
      (err) => setSyncError(err)
    );
    return () => {
      if (unsub) unsub();
    };
  }, [portalAllowed, isFirebaseDoctor, user?.id]);

  // Attach live onSnapshot listener for every active grant's messages subcollection
  const grantIdsKey = cloudGrants
    .map((g) => g.id)
    .sort()
    .join("|");

  useEffect(() => {
    if (!portalAllowed || !isFirebaseDoctor || !grantIdsKey) return;
    const ids = grantIdsKey.split("|").filter(Boolean);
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
  }, [portalAllowed, isFirebaseDoctor, grantIdsKey]);

  const handleCloudReply = async (grant: CloudAccessGrant) => {
    if (!user) return;
    const text = (replyDrafts[grant.id] || "").trim();
    if (!text || sendingGrantId) return;
    setSyncError("");
    setSendingGrantId(grant.id);
    try {
      const res = await sendCareMessageCloud({
        grantId: grant.id,
        clinicianId: grant.clinicianId,
        senderUid: user.id,
        senderRole: "doctor",
        senderName: user.fullName || grant.clinicianName,
        text,
      });
      if (!res.ok) {
        setSyncError(res.error || "Failed to send reply.");
        return;
      }
      setReplyDrafts((prev) => ({ ...prev, [grant.id]: "" }));
    } finally {
      setSendingGrantId(null);
    }
  };

  const handleLocalReply = (grantId: string, clinicianId: string, fallbackName: string) => {
    const text = (replyDrafts[grantId] || "").trim();
    if (!text) return;
    sendCareMessage(grantId, clinicianId, "doctor", user?.fullName || fallbackName, text);
    setReplyDrafts((prev) => ({ ...prev, [grantId]: "" }));
  };

  // Strict security gate 1: signed-in Patient is completely blocked (NO demo bypass!)
  if (user?.role === "patient") {
    return (
      <section className="card">
        <div className="clinician-gate-card">
          <span className="badge badge-danger">Clinician Access Only</span>
          <h2 style={{ margin: "6px 0 0" }}>Clinician Portal Restricted</h2>
          <p className="muted" style={{ maxWidth: 540, margin: 0 }}>
            The Clinician Portal is restricted to verified doctor accounts. Sign out of your patient account to sign in as a clinician.
          </p>
          <div className="btn-row mt-2" style={{ justifyContent: "center" }}>
            <button type="button" className="btn btn-primary" onClick={() => navigate("overview")}>
              Back to My Workspace
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Strict security gate 2: unauthenticated Guest sees Doctor Sign-In ONLY (NO demo bypass!)
  if (!user) {
    return (
      <>
        <section className="hero clinician-hero">
          <div>
            <p className="eyebrow">MARKCARE CLINICIAN PORTAL</p>
            <h2>MarkCare Clinician Portal</h2>
            <p>
              Sign in with a verified Doctor / Clinician account to review active permission-gated patient reports and reply in real time.
            </p>
          </div>
        </section>

        <section className="card">
          <div className="clinician-gate-card">
            <span className="badge badge-amber">Doctor Sign-In Required</span>
            <h2 style={{ margin: "6px 0 0" }}>Verified Clinician Access</h2>
            <p className="muted" style={{ maxWidth: 540, margin: 0 }}>
              This portal is exclusively for verified MarkCare doctors. Patients and guests cannot preview clinician views.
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
            </div>
          </div>
        </section>
      </>
    );
  }

  // Strict security gate 3: unverified Firebase Doctor must verify email first
  if (isDoctor && user.authProvider === "firebase" && user.emailVerified === false) {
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

  const localActivePerms = selectActivePermissions(state);
  const totalActiveCount = isFirebaseDoctor ? cloudGrants.length : localActivePerms.length;

  return (
    <>
      <section className="hero clinician-hero">
        <div>
          <p className="eyebrow">SIGNED IN · {user.specialty || "CLINICIAN"}</p>
          <h2>MarkCare Clinician Portal</h2>
          <p>
            Displays ONLY active permission-gated patient grants addressed to your verified doctor account. When a patient revokes access, records and messages disappear immediately.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-white" onClick={() => navigate("profile")}>
              Doctor Profile
            </button>
          </div>
        </div>
      </section>

      <div
        className="guest-account-bar"
        style={{ borderColor: "var(--emerald-border)", background: "var(--emerald-soft)" }}
      >
        <div>
          <strong>✓ Listed in Find a Doctor:</strong> Patients can search{" "}
          <strong>{user.fullName}</strong> ({user.specialty || "Internal Medicine"}
          {user.licenseNumber ? ` · Lic/NPI: ${user.licenseNumber}` : ""}
          {user.city || user.state
            ? ` · ${[user.city, user.state, user.zip].filter(Boolean).join(", ")}`
            : ""}
          {user.clinicName ? ` · ${user.clinicName}` : ""}) and send live messages.
        </div>
        <span className="badge badge-emerald">
          {totalActiveCount} Active {totalActiveCount === 1 ? "Patient" : "Patients"}
        </span>
      </div>

      {syncError && (
        <div className="callout callout-danger small" role="alert">
          <strong>Live Sync Error:</strong> {syncError}
        </div>
      )}

      {/* Firebase Verified Doctor: real-time Firestore grants + live messages */}
      {isFirebaseDoctor ? (
        cloudGrants.length === 0 ? (
          <section className="card">
            <div className="empty-state">
              <h2>No patient records currently shared.</h2>
              <p className="muted">
                When a patient selects <strong>{user.fullName}</strong> in <strong>Find a doctor</strong> or <strong>Messages &amp; access</strong> and grants access, their de-identified reports and live chat thread will appear here automatically.
              </p>
            </div>
          </section>
        ) : (
          cloudGrants.map((grant) => {
            const thread = mergeAndSortCareMessages([], cloudThreads[grant.id] ?? []);
            return (
              <section key={grant.id} className="card">
                <div className="card-head">
                  <div>
                    <p className="eyebrow">ACTIVE PATIENT GRANT · {grant.specialty}</p>
                    <h2>{grant.patientName}</h2>
                    <p className="card-subtitle">
                      {grant.patientEmail ? `${grant.patientEmail} · ` : ""}
                      Updated {new Date(grant.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="badge badge-emerald">● Live Cloud Active</span>
                </div>

                {grant.sharedReports.length > 0 ? (
                  grant.sharedReports.map((sr) => (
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

                      {sr.redFlags.length > 0 && (
                        <div className="callout callout-danger small">
                          <strong>Red Flags:</strong>{" "}
                          {sr.redFlags.map((rf) => `${rf.thresholdLabel} (${rf.value})`).join(" · ")}
                        </div>
                      )}

                      {Object.keys(sr.biomarkers || {}).length > 0 && (
                        <div className="small muted mb-2">
                          <strong>Core Biomarkers:</strong>{" "}
                          {Object.entries(sr.biomarkers)
                            .filter(([, v]) => typeof v === "number")
                            .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                            .join(" · ")}
                        </div>
                      )}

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
                      )}
                    </div>
                  ))
                ) : (
                  <div className="callout small muted">
                    No specific reviewed reports attached to this grant.
                  </div>
                )}

                {grant.sharedNutritionChart && (
                  <div className="day-card">
                    <h3 style={{ margin: "0 0 4px" }}>Shared Nutrition Chart Summary</h3>
                    <p className="small muted" style={{ margin: 0 }}>
                      {grant.sharedNutritionChart.daysRequested}-day{" "}
                      {grant.sharedNutritionChart.foodPreference} · Avg $
                      {grant.sharedNutritionChart.averageDailyCostUsd.toFixed(2)}/day (Budget $
                      {grant.sharedNutritionChart.dailyBudgetUsd.toFixed(2)}/day) · Excluded allergens:{" "}
                      {grant.sharedNutritionChart.excludedAllergens.length
                        ? grant.sharedNutritionChart.excludedAllergens.join(", ")
                        : "None"}
                    </p>
                  </div>
                )}

                <div className="day-card">
                  <div className="card-head">
                    <div>
                      <h3 style={{ margin: 0 }}>Two-Way Patient–Clinician Conversation</h3>
                      <p className="small muted" style={{ margin: 0 }}>
                        Real-time Firestore thread — replies appear immediately on the patient&apos;s device.
                      </p>
                    </div>
                    <span className="badge badge-neutral">
                      {thread.length} {thread.length === 1 ? "message" : "messages"}
                    </span>
                  </div>

                  <div className="chat-log" aria-label={`Conversation with ${grant.patientName}`}>
                    {thread.length === 0 ? (
                      <p className="small muted" style={{ margin: 0 }}>
                        No messages yet. Send a clinical follow-up note below!
                      </p>
                    ) : (
                      thread.map((msg) => (
                        <div
                          key={msg.id}
                          className={`care-msg-bubble ${
                            msg.senderRole === "doctor" ? "care-msg-patient" : "care-msg-doctor"
                          }`}
                        >
                          <div className="care-msg-meta">
                            <strong>{msg.senderName}</strong>
                            <span
                              className={`badge ${
                                msg.senderRole === "doctor" ? "badge-amber" : "badge-emerald"
                              }`}
                            >
                              {msg.senderRole === "doctor" ? "Doctor" : "Patient"}
                            </span>
                          </div>
                          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                            {msg.text}
                          </div>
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
                      void handleCloudReply(grant);
                    }}
                  >
                    <label className="field">
                      Reply as {user.fullName}
                      <textarea
                        value={replyDrafts[grant.id] || ""}
                        rows={2}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [grant.id]: e.target.value }))
                        }
                        placeholder="Write your clinical follow-up reply…"
                      />
                    </label>
                    <div className="btn-row mt-2">
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={!(replyDrafts[grant.id] || "").trim() || sendingGrantId === grant.id}
                      >
                        {sendingGrantId === grant.id ? "Sending…" : "Send Reply"}
                      </button>
                    </div>
                  </form>
                </div>
              </section>
            );
          })
        )
      ) : (
        // Local-only mode fallback (Vitest / offline dev without Firebase)
        localActivePerms.length === 0 ? (
          <section className="card">
            <div className="empty-state">
              <h2>No patient records currently shared.</h2>
              <p className="muted">
                No active patient grants are currently assigned in this local browser.
              </p>
            </div>
          </section>
        ) : (
          localActivePerms.map((perm) => {
            const localThread = (state.careMessages ?? []).filter((m) => m.grantId === perm.id);
            return (
              <section key={perm.id} className="card">
                <div className="card-head">
                  <div>
                    <p className="eyebrow">LOCAL GRANT · {perm.specialty}</p>
                    <h2>{perm.clinicianName}</h2>
                  </div>
                  <span className="badge badge-emerald">Active</span>
                </div>
                <div className="day-card">
                  <div className="chat-log">
                    {localThread.map((msg) => (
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
                        <div style={{ whiteSpace: "pre-wrap" }}>{msg.text}</div>
                        <div className="care-msg-foot">
                          <small>{new Date(msg.createdAt).toLocaleString()}</small>
                          <button type="button" className="care-msg-del" onClick={() => deleteCareMessage(msg.id)}>
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleLocalReply(perm.id, perm.clinicianId, perm.clinicianName);
                    }}
                  >
                    <label className="field">
                      Reply as {user.fullName}
                      <textarea
                        value={replyDrafts[perm.id] || ""}
                        rows={2}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [perm.id]: e.target.value }))
                        }
                      />
                    </label>
                    <div className="btn-row mt-2">
                      <button type="submit" className="btn btn-primary" disabled={!(replyDrafts[perm.id] || "").trim()}>
                        Send Reply
                      </button>
                    </div>
                  </form>
                </div>
              </section>
            );
          })
        )
      )}
    </>
  );
};
