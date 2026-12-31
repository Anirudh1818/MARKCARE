import React from "react";
import { SAMPLE_REPORTS } from "../data/sampleReports";
import { buildCrossPanelAdvisories } from "../engines/crossPanelEngine";
import { evaluateDietTriggers } from "../engines/dietTriggerEngine";
import { detectRedFlags } from "../engines/redFlagEngine";
import { computeMlRiskSummary } from "../engines/riskEngine";
import { selectOverviewKpis, selectPipelineSteps } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { ReviewedReport, WorkspaceRoute } from "../types/mark2";

export const OverviewPage: React.FC<{ navigate: (route: WorkspaceRoute) => void }> = ({
  navigate,
}) => {
  const { state, addReport } = useWorkspace();
  const kpis = selectOverviewKpis(state);
  const steps = selectPipelineSteps(state);

  const loadSample = (sampleId: string) => {
    const def = SAMPLE_REPORTS.find((s) => s.id === sampleId);
    if (!def) return;
    const now = new Date().toISOString();
    const trigger = evaluateDietTriggers(def.biomarkers);
    const report: ReviewedReport = {
      id: `demo-${def.id}-${Date.now()}`,
      title: def.title,
      sourceFileName: def.fileName,
      sourceType: "sample",
      uploadedAtIso: now,
      reviewedAtIso: now,
      status: "reviewed",
      biomarkers: { ...def.biomarkers },
      extendedLabs: def.extendedLabs ? def.extendedLabs.map((x) => ({ ...x })) : undefined,
      detectedAgeYears: def.ageYears,
      detectedSex: def.sex,
      crossPanelAdvisories: buildCrossPanelAdvisories(def.biomarkers, def.extendedLabs),
      unitConversionsApplied: [],
      mlRiskSummary: computeMlRiskSummary(def.biomarkers, def.ageYears ?? state.profile.ageYears),
      triggeredConditions: trigger.triggeredConditions,
      primaryHealthFocus: trigger.primaryHealthFocus,
      redFlags: detectRedFlags(
        def.biomarkers,
        state.profile.emergencyRegion,
        state.profile.customEmergencyNumber
      ),
    };
    addReport(report);
    navigate("reports");
  };

  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">MARKCARE · METABOLIC ANALYSIS, REPORTS &amp; KNOWLEDGE</p>
          <h2>Know your biomarkers. Own your care.</h2>
          <p>
            Review lab reports privately in your browser, generate report-driven budget nutrition charts, explore risk tiers, and share scoped views with clinicians on your terms.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-white" onClick={() => navigate("reports")}>
              Review a report
            </button>
            <button type="button" className="btn btn-ghost-white" onClick={() => navigate("nutrition")}>
              Build nutrition chart
            </button>
          </div>
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <svg viewBox="0 0 250 185" fill="none">
            <circle cx="132" cy="92" r="76" stroke="#ffffff30" />
            <circle cx="132" cy="92" r="58" stroke="#ffffff50" strokeDasharray="3 6" />
            <rect x="76" y="30" width="112" height="122" rx="18" fill="#ffffff1f" stroke="#ffffff75" />
            <path d="M100 60h56M100 72h38M94 116h20l10-24 12 36 14-24h16" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="182" cy="138" r="21" fill="#c2f1df" />
            <path d="m172 138 6 6 12-13" stroke="#134e3e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <small>ZERO-UPLOAD · LOCAL-FIRST</small>
        </div>
      </section>

      {kpis.hasAnyRedFlags && (
        <div className="callout callout-danger" role="alert">
          <strong>Urgent lab red-flag detected</strong> on your active reviewed report. Review the warning banner in{" "}
          <button type="button" className="btn btn-danger btn-sm" onClick={() => navigate("reports")}>
            Open Test reports
          </button>
        </div>
      )}

      <section className="kpi-grid" aria-label="Workspace key metrics">
        <button type="button" className="kpi-card" onClick={() => navigate("reports")}>
          <span className="kpi-label">Reviewed reports</span>
          <strong className="kpi-value">{kpis.reviewedReportsCount}</strong>
          <span className="kpi-meta">
            {kpis.lastReportDate ? `Last reviewed ${kpis.lastReportDate}` : "No saved reports yet"}
          </span>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("nutrition")}>
          <span className="kpi-label">Active health focus</span>
          <strong className="kpi-value" style={{ fontSize: "1.12rem" }}>
            {kpis.activeHealthFocus}
          </strong>
          <span className="kpi-meta">Derived live from active report</span>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("nutrition")}>
          <span className="kpi-label">Active nutrition chart</span>
          <strong className="kpi-value" style={{ fontSize: "1.2rem" }}>
            {kpis.activeNutritionChart
              ? `${kpis.activeNutritionChart.daysRequested}d · $${kpis.activeNutritionChart.averageDailyCostUsd.toFixed(2)}/d`
              : "Not built"}
          </strong>
          <span className="kpi-meta">
            {kpis.activeNutritionChart
              ? `Budget $${kpis.activeNutritionChart.dailyBudgetUsd.toFixed(2)} · ${kpis.activeNutritionChart.excludedAllergens.length} allergen ${kpis.activeNutritionChart.excludedAllergens.length === 1 ? "filter" : "filters"}`
              : "Click to build chart"}
          </span>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("messages")}>
          <span className="kpi-label">Access permissions</span>
          <strong className="kpi-value">{kpis.activePermissionsCount}</strong>
          <span className="kpi-meta">Active clinician grants</span>
        </button>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Active Care Pipeline</h2>
            <p className="card-subtitle">Live progress synced across every module in your local store.</p>
          </div>
          <span className="badge badge-emerald">Reactive store synced</span>
        </div>

        <div className="stepper">
          {steps.map((s) => (
            <button
              key={s.step}
              type="button"
              className={`step-item ${s.done ? "done" : s.current ? "current" : ""}`}
              onClick={() => navigate(s.route)}
            >
              <span className="step-num">
                {s.done ? `✓ Step ${s.step}` : `Step ${s.step}`}
              </span>
              <strong>{s.title}</strong>
              <span className="small muted">{s.subtitle}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Quick Start with Built-In Demo Reports</h2>
            <p className="card-subtitle">Load a realistic de-identified lab report in one click to test every rule branch immediately.</p>
          </div>
          <span className="badge">Zero upload</span>
        </div>

        <div className="sample-grid">
          {SAMPLE_REPORTS.map((sample) => (
            <div key={sample.id} className="mini-card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                <strong>{sample.title}</strong>
                <span className="badge">{sample.expectedFocusHint}</span>
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                {sample.subtitle}
              </p>
              <div className="btn-row mt-1">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => loadSample(sample.id)}
                >
                  Load &amp; review →
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="btn-row mt-3">
          <button type="button" className="btn btn-primary" onClick={() => navigate("reports")}>
            Upload or enter report
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate("assistant")}>
            Ask MarkCare assistant
          </button>
        </div>
      </section>
    </>
  );
};
