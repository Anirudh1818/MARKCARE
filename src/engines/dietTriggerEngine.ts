import type { BiomarkerPanel, HealthFocus, TriggeredCondition } from "../types/mark2";

export interface TriggerEvaluation {
  triggeredConditions: TriggeredCondition[];
  primaryHealthFocus: HealthFocus;
  displayFocusLabel: string;
  diabetesReviewWarning: boolean;
  clinicianWarningMessages: string[];
  rationaleSummary: string[];
}

export const DIET_SOURCE_URLS = {
  bmi: "https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html",
  bp: "https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings",
  dash: "https://www.nhlbi.nih.gov/health/dash-eating-plan",
  glucose: "https://www.niddk.nih.gov/health-information/professionals/clinical-tools-patient-management/diabetes/diabetes-prediabetes",
  lipids: "https://www.heart.org/en/health-topics/cholesterol/about-cholesterol/what-your-cholesterol-levels-mean",
  usda: "https://fdc.nal.usda.gov/download-datasets/",
} as const;

/**
 * Deterministic report-to-diet trigger & multi-condition blending engine.
 * Compatible with the mark2_report_driven_diets-v2 schema rules.
 *
 * Per approved Phase-0 decision #2:
 * HbA1c >= 6.5% or Fasting glucose >= 126 mg/dL surfaces a prominent
 * clinician-review warning banner while STILL allowing educational meal chart generation.
 */
export function evaluateDietTriggers(biomarkers: BiomarkerPanel): TriggerEvaluation {
  const triggered: TriggeredCondition[] = [];
  const warnings: string[] = [];
  const rationale: string[] = [];

  // 1. Obesity & weight care
  const obRules: string[] = [];
  let obScore = 0;
  if (typeof biomarkers.bmi_kg_m2 === "number" && biomarkers.bmi_kg_m2 >= 30.0) {
    obRules.push(`bmi_kg_m2 (${biomarkers.bmi_kg_m2}) >= 30.0`);
    obScore += biomarkers.bmi_kg_m2 >= 35 ? 3 : 2;
  }
  if (typeof biomarkers.triglycerides_mg_dl === "number" && biomarkers.triglycerides_mg_dl >= 150) {
    obRules.push(`triglycerides_mg_dl (${biomarkers.triglycerides_mg_dl}) >= 150`);
    obScore += biomarkers.triglycerides_mg_dl >= 200 ? 2 : 1;
  }
  if (obRules.length > 0) {
    triggered.push({
      healthFocus: "Obesity & weight care",
      dietPlanId: "plan_obesity_weight_care",
      matchedRules: obRules,
      severityScore: obScore,
    });
    rationale.push(
      `Portion-aware, high-fiber, satiety-balanced meals prioritized because ${obRules.join(" and ")}.`
    );
  }

  // 2. High blood pressure
  const bpRules: string[] = [];
  let bpScore = 0;
  if (typeof biomarkers.systolic_mmhg === "number" && biomarkers.systolic_mmhg >= 130) {
    bpRules.push(`systolic_mmhg (${biomarkers.systolic_mmhg}) >= 130`);
    bpScore += biomarkers.systolic_mmhg >= 140 ? 3 : 2;
  }
  if (typeof biomarkers.diastolic_mmhg === "number" && biomarkers.diastolic_mmhg >= 80) {
    bpRules.push(`diastolic_mmhg (${biomarkers.diastolic_mmhg}) >= 80`);
    bpScore += biomarkers.diastolic_mmhg >= 90 ? 3 : 2;
  }
  if (bpRules.length > 0) {
    triggered.push({
      healthFocus: "High blood pressure",
      dietPlanId: "plan_high_blood_pressure",
      matchedRules: bpRules,
      severityScore: bpScore,
    });
    rationale.push(
      `DASH-aligned low-sodium (< 2,300 mg/day), potassium-rich vegetables, fruit & whole grains prioritized because ${bpRules.join(" and ")}.`
    );
  }

  // 3. Blood sugar & metabolic health
  const glRules: string[] = [];
  let glScore = 0;
  if (typeof biomarkers.fasting_glucose_mg_dl === "number" && biomarkers.fasting_glucose_mg_dl >= 100) {
    glRules.push(`fasting_glucose_mg_dl (${biomarkers.fasting_glucose_mg_dl}) >= 100`);
    glScore += biomarkers.fasting_glucose_mg_dl >= 126 ? 4 : 2;
  }
  if (typeof biomarkers.hba1c_percent === "number" && biomarkers.hba1c_percent >= 5.7) {
    glRules.push(`hba1c_percent (${biomarkers.hba1c_percent}) >= 5.7`);
    glScore += biomarkers.hba1c_percent >= 6.5 ? 4 : 2;
  }
  if (glRules.length > 0) {
    triggered.push({
      healthFocus: "Blood sugar & metabolic health",
      dietPlanId: "plan_blood_sugar_metabolic",
      matchedRules: glRules,
      severityScore: glScore,
    });
    rationale.push(
      `Low glycemic-load, soluble-fiber-rich meals paired with balanced protein prioritized because ${glRules.join(" and ")}.`
    );
  }

  // Diabetes screening warning (non-blocking educational notice per Phase 0 approval #2)
  const diabetesReviewWarning =
    (typeof biomarkers.hba1c_percent === "number" && biomarkers.hba1c_percent >= 6.5) ||
    (typeof biomarkers.fasting_glucose_mg_dl === "number" && biomarkers.fasting_glucose_mg_dl >= 126);

  if (diabetesReviewWarning) {
    const reasons: string[] = [];
    if (typeof biomarkers.hba1c_percent === "number" && biomarkers.hba1c_percent >= 6.5) {
      reasons.push(`HbA1c ${biomarkers.hba1c_percent}% (≥ 6.5%)`);
    }
    if (typeof biomarkers.fasting_glucose_mg_dl === "number" && biomarkers.fasting_glucose_mg_dl >= 126) {
      reasons.push(`Fasting glucose ${biomarkers.fasting_glucose_mg_dl} mg/dL (≥ 126 mg/dL)`);
    }
    warnings.push(
      `Clinician review recommended: ${reasons.join(" and ")} meets the adult diabetes screening cutoff. This educational meal chart is NOT a diagnosis or prescribed diabetes diet — review results with your healthcare provider.`
    );
  }

  // Sort highest severity first
  triggered.sort((a, b) => b.severityScore - a.severityScore);

  const primaryHealthFocus: HealthFocus =
    triggered[0]?.healthFocus ?? "Blood sugar & metabolic health";

  // Helper text for non-metabolic reports (prevents misleading "Blood sugar" label on CBC/Thyroid-only uploads)
  const displayFocusLabel =
    triggered.length > 0
      ? triggered[0].healthFocus
      : "Balanced Preventive & Metabolic Maintenance";

  if (triggered.length === 0) {
    rationale.push(
      "No elevated screening thresholds were triggered from the available biomarkers. Using balanced whole-food defaults (note: missing values are unknown, not assumed normal)."
    );
  } else if (triggered.length > 1) {
    rationale.unshift(
      `Multi-condition blending active: combining constraints for ${triggered.map((t) => t.healthFocus).join(" + ")}.`
    );
  }

  return {
    triggeredConditions: triggered,
    primaryHealthFocus,
    displayFocusLabel,
    diabetesReviewWarning,
    clinicianWarningMessages: warnings,
    rationaleSummary: rationale,
  };
}
