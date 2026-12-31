import React, { useState } from "react";
import { useAuth } from "../lib/authStore";

export const DoctorEmailVerificationGate: React.FC = () => {
  const { user, resendVerificationEmail, refreshEmailVerification, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const handleRefresh = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await refreshEmailVerification();
      setFeedback({ tone: res.verified ? "ok" : "err", text: res.message });
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await resendVerificationEmail();
      setFeedback({ tone: res.ok ? "ok" : "err", text: res.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="clinician-gate-card">
        <span className="badge badge-amber">Verification Required</span>
        <h2 style={{ margin: "6px 0 0" }}>Verify Your Clinician Email</h2>
        <p className="muted" style={{ maxWidth: 560, margin: 0 }}>
          To protect patient trust and prevent spoofed listings, Doctor accounts must verify{" "}
          <strong>{user?.email}</strong> before accessing the{" "}
          <strong>MarkCare Clinician Portal</strong>, <strong>Doctor Profile</strong>, or appearing in{" "}
          <strong>Find a doctor</strong>.
        </p>

        <div className="btn-row mt-2" style={{ justifyContent: "center" }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleRefresh()}
          >
            {busy ? "Checking…" : "I've Verified — Refresh Status"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => void handleResend()}
          >
            Resend Verification Email
          </button>
          <button type="button" className="btn btn-danger" onClick={signOut}>
            Sign out
          </button>
        </div>

        {feedback && (
          <p
            className="small mt-2"
            role="status"
            style={{
              color: feedback.tone === "ok" ? "var(--emerald)" : "var(--amber)",
              fontWeight: 700,
              marginBottom: 0,
            }}
          >
            {feedback.text}
          </p>
        )}

        <p className="small muted mt-2" style={{ marginBottom: 0 }}>
          Tip: If you don&apos;t see the email within 1–2 minutes, check your Spam / Promotions folder.
        </p>
      </div>
    </section>
  );
};
