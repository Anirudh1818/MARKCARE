import { classifyDetectedReportType } from "../engines/reportExplanationEngine";
import type { AccessPermission, ReviewedReport, WorkspaceState } from "../types/mark2";

/**
 * Returns an accurate display focus label for a reviewed report.
 * Never labels CBC-only / non-glycemic reports as "Blood sugar & metabolic health".
 */
export function getAccurateReportFocusLabel(report: ReviewedReport): string {
  const hasGlycemic =
    typeof report.biomarkers.fasting_glucose_mg_dl === "number" ||
    typeof report.biomarkers.post_prandial_glucose_mg_dl === "number" ||
    typeof report.biomarkers.hba1c_percent === "number";
  const hasCore = Object.values(report.biomarkers).some((v) => typeof v === "number");
  const hasExtended = (report.extendedLabs?.length ?? 0) > 0;
  if (
    (!hasCore && hasExtended) ||
    (!hasGlycemic && report.primaryHealthFocus === "Blood sugar & metabolic health")
  ) {
    return classifyDetectedReportType(report.biomarkers, report.extendedLabs)
      .replace(/\s*\([^)]*\)\s*$/, "")
      .trim();
  }
  return report.primaryHealthFocus;
}

export function selectActiveReport(state: WorkspaceState): ReviewedReport | null {
  const targetId = state.activeReportId ?? state.nutritionPreferences.selectedReportId;
  if (targetId) {
    const found = state.reports.find((r) => r.id === targetId);
    if (found) return found;
  }
  return state.reports.length > 0 ? state.reports[state.reports.length - 1] : null;
}

export function selectActivePermissions(state: WorkspaceState): AccessPermission[] {
  return state.accessPermissions.filter((p) => p.status === "active");
}

export function selectOverviewKpis(state: WorkspaceState) {
  const activeReport = selectActiveReport(state);
  const activePermissions = selectActivePermissions(state);
  const lastReportDate =
    state.reports.length > 0
      ? new Date(state.reports[state.reports.length - 1].reviewedAtIso).toLocaleDateString()
      : null;

  return {
    reviewedReportsCount: state.reports.length,
    lastReportDate,
    activeHealthFocus: activeReport ? getAccurateReportFocusLabel(activeReport) : "No report selected",
    activeNutritionChart: state.activeNutritionChart,
    activePermissionsCount: activePermissions.length,
    hasAnyRedFlags: Boolean(activeReport && activeReport.redFlags.length > 0),
  };
}

export function selectPipelineSteps(state: WorkspaceState) {
  const hasReport = state.reports.length > 0;
  const activeReport = selectActiveReport(state);
  const hasRisk = Boolean(activeReport?.mlRiskSummary);
  const hasChart = Boolean(state.activeNutritionChart);
  const hasSharedOrChat =
    selectActivePermissions(state).length > 0 || state.assistantMessages.length > 0;

  return [
    {
      step: 1,
      title: "Upload & Review Report",
      subtitle: hasReport ? `${state.reports.length} report(s) saved` : "PDF, JSON, CSV, TXT or demo",
      done: hasReport,
      current: !hasReport,
      route: "reports" as const,
    },
    {
      step: 2,
      title: "Check Risk & Biomarkers",
      subtitle: hasRisk && activeReport ? getAccurateReportFocusLabel(activeReport) : "ML tiers & red-flag triage",
      done: hasRisk,
      current: hasReport && !hasRisk,
      route: "reports" as const,
    },
    {
      step: 3,
      title: "Build Nutrition Chart",
      subtitle: hasChart && state.activeNutritionChart
        ? `${state.activeNutritionChart.daysRequested}d · $${state.activeNutritionChart.averageDailyCostUsd.toFixed(2)}/day`
        : "26-food budget planner",
      done: hasChart,
      current: hasReport && !hasChart,
      route: "nutrition" as const,
    },
    {
      step: 4,
      title: "Ask Assistant / Share",
      subtitle: hasSharedOrChat
        ? `${selectActivePermissions(state).length} grant(s) · ${state.assistantMessages.length} msg(s)`
        : "Citations & clinician portal",
      done: hasSharedOrChat,
      current: hasChart && !hasSharedOrChat,
      route: "assistant" as const,
    },
  ];
}
