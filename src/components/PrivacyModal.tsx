import React from "react";

export const PrivacyModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="priv-modal-title" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <div>
            <p className="eyebrow">MarkCare · Privacy Architecture</p>
            <h2 id="priv-modal-title">What runs in this browser vs. online</h2>
            <p className="small muted" style={{ margin: "2px 0 0" }}>
              <strong>MarkCare</strong> — <em>Metabolic Analysis, Reports &amp; Knowledge</em> · &ldquo;Know your biomarkers. Own your care.&rdquo;
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="callout callout-emerald">
          <strong>100% Client-Side Sensitive Execution</strong>
          <ul className="mt-1 small">
            <li>PDF / image / CSV / JSON / TXT report parsing runs locally using bundled PDF.js & Tesseract.js.</li>
            <li>Unit normalization, red-flag triage, and the NHANES L2 logistic regression model execute inside this tab.</li>
            <li>Report-driven nutrition planning, cost rounding, and allergen verification run strictly in-browser.</li>
            <li>Your profile, reviewed reports, charts, custom food prices, and access grants persist only in your browser (IndexedDB + localStorage).</li>
            <li>The MarkCare assistant keeps your uploaded lab files and personal identifiers strictly inside this browser.</li>
          </ul>
        </div>

        <div className="callout callout-amber">
          <strong>Not Enabled in This Prototype</strong>
          <ul className="mt-1 small">
            <li>No cloud medical-record upload or server-side health database.</li>
            <li>No live encrypted patient–clinician messaging or appointment booking.</li>
            <li>No automatic hospital contact, GPS sharing, or emergency dispatch.</li>
          </ul>
        </div>

        <p className="small muted">
          MarkCare · Metabolic Analysis, Reports &amp; Knowledge. Development-stage healthcare workspace — use only non-sensitive, de-identified data. Assessments require clinician verification.
        </p>
      </div>
    </div>
  );
};
