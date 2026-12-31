import { NHANES_BASELINE_MODEL } from "../data/nhanesModel";
import type { BiomarkerPanel, MlRiskSummary, NhanesInferenceResult, RiskTier } from "../types/mark2";

/**
 * Runs the real preserved NHANES L2-regularized logistic regression artifact
 * (`mark2-nhanes-lab-baseline-v1`) on arbitrary reviewed patient inputs —
 * upgrading the old fixture-only ml-core.mjs limitation.
 */
export function runNhanesLogisticModel(
  ageYears: number | null | undefined,
  bmiKgM2: number | undefined,
  waistCm: number | undefined
): NhanesInferenceResult | null {
  if (
    typeof ageYears !== "number" ||
    !Number.isFinite(ageYears) ||
    typeof bmiKgM2 !== "number" ||
    !Number.isFinite(bmiKgM2) ||
    typeof waistCm !== "number" ||
    !Number.isFinite(waistCm)
  ) {
    return null;
  }

  const { mean, scale, coef, intercept } = NHANES_BASELINE_MODEL.parameters;
  const raw: [number, number, number] = [ageYears, bmiKgM2, waistCm];
  const ranges = [
    NHANES_BASELINE_MODEL.trainFeatureRange.RIDAGEYR,
    NHANES_BASELINE_MODEL.trainFeatureRange.BMXBMI,
    NHANES_BASELINE_MODEL.trainFeatureRange.BMXWAIST,
  ];

  const outOfRangeWarnings: string[] = [];
  const contributions = raw.map((val, i) => {
    const feat = NHANES_BASELINE_MODEL.features[i];
    if (val < ranges[i].min || val > ranges[i].max) {
      outOfRangeWarnings.push(
        `${feat.label} (${val} ${feat.unit}) falls outside training range ${ranges[i].min}–${ranges[i].max} ${feat.unit}.`
      );
    }
    const z = (val - mean[i]) / scale[i];
    return {
      label: feat.label,
      unit: feat.unit,
      input: val,
      logOddsContribution: Math.round(z * coef[i] * 1000) / 1000,
    };
  });

  const logit = intercept + contributions.reduce((acc, c) => acc + c.logOddsContribution, 0);
  const probability = 1 / (1 + Math.exp(-logit));

  return {
    modelVersion: NHANES_BASELINE_MODEL.modelVersion,
    endpoint: NHANES_BASELINE_MODEL.endpoint,
    trainingCycle: NHANES_BASELINE_MODEL.trainingCycle,
    holdoutCycle: NHANES_BASELINE_MODEL.holdoutCycle,
    probability: Math.round(probability * 1000) / 1000,
    logit: Math.round(logit * 1000) / 1000,
    intercept: Math.round(intercept * 1000) / 1000,
    outOfRangeWarnings,
    contributions,
    note: "Cross-sectional research score from public NHANES survey data (2017–2018 train → 2021–2023 holdout). Not an individual clinical diagnosis or future disease probability.",
  };
}

export function computeMlRiskSummary(
  biomarkers: BiomarkerPanel,
  ageYears?: number | null
): MlRiskSummary {
  const explanations: string[] = [];

  // Obesity risk tier
  let obesityRiskTier: RiskTier = "insufficient_data";
  if (typeof biomarkers.bmi_kg_m2 === "number" || typeof biomarkers.waist_circumference_cm === "number") {
    const bmi = biomarkers.bmi_kg_m2;
    const waist = biomarkers.waist_circumference_cm;
    const tg = biomarkers.triglycerides_mg_dl;
    if ((typeof bmi === "number" && bmi >= 30) || (typeof waist === "number" && waist >= 102)) {
      obesityRiskTier = "elevated";
      explanations.push(
        `Obesity & weight tier is elevated based on ${[
          bmi !== undefined ? `BMI ${bmi} kg/m²` : null,
          waist !== undefined ? `waist ${waist} cm` : null,
        ].filter(Boolean).join(" and ")}.`
      );
    } else if ((typeof bmi === "number" && bmi >= 25) || (typeof tg === "number" && tg >= 150)) {
      obesityRiskTier = "moderate";
      explanations.push(
        `Obesity & weight tier is moderate based on ${[
          bmi !== undefined ? `BMI ${bmi} kg/m²` : null,
          tg !== undefined ? `triglycerides ${tg} mg/dL` : null,
        ].filter(Boolean).join(" and ")}.`
      );
    } else {
      obesityRiskTier = "low";
      explanations.push("Obesity & weight screening markers are below adult overweight/elevated cutoffs.");
    }
  }

  // Hypertension risk tier
  let hypertensionRiskTier: RiskTier = "insufficient_data";
  if (typeof biomarkers.systolic_mmhg === "number" || typeof biomarkers.diastolic_mmhg === "number") {
    const sbp = biomarkers.systolic_mmhg ?? 0;
    const dbp = biomarkers.diastolic_mmhg ?? 0;
    if (sbp >= 140 || dbp >= 90) {
      hypertensionRiskTier = "elevated";
      explanations.push(`Blood pressure tier is elevated (${sbp || "?"}/${dbp || "?"} mmHg ≥ 140/90 screening band).`);
    } else if (sbp >= 120 || dbp >= 80) {
      hypertensionRiskTier = "moderate";
      explanations.push(`Blood pressure tier is moderate (${sbp || "?"}/${dbp || "?"} mmHg in elevated/stage-1 band).`);
    } else {
      hypertensionRiskTier = "low";
      explanations.push(`Blood pressure reading (${sbp || "?"}/${dbp || "?"} mmHg) is below 120/80 mmHg.`);
    }
  }

  // Metabolic / glucose risk tier
  let metabolicGlucoseRiskTier: RiskTier = "insufficient_data";
  if (
    typeof biomarkers.hba1c_percent === "number" ||
    typeof biomarkers.fasting_glucose_mg_dl === "number" ||
    typeof biomarkers.post_prandial_glucose_mg_dl === "number"
  ) {
    const a1c = biomarkers.hba1c_percent;
    const fpg = biomarkers.fasting_glucose_mg_dl;
    const ppg = biomarkers.post_prandial_glucose_mg_dl;
    if ((a1c !== undefined && a1c >= 6.5) || (fpg !== undefined && fpg >= 126) || (ppg !== undefined && ppg >= 200)) {
      metabolicGlucoseRiskTier = "elevated";
      explanations.push(
        `Metabolic/glucose tier is elevated (${[
          fpg !== undefined ? `FPG ${fpg} mg/dL` : null,
          a1c !== undefined ? `HbA1c ${a1c}%` : null,
          ppg !== undefined ? `PP glucose ${ppg} mg/dL` : null,
        ].filter(Boolean).join(", ")}).`
      );
    } else if ((a1c !== undefined && a1c >= 5.7) || (fpg !== undefined && fpg >= 100) || (ppg !== undefined && ppg >= 140)) {
      metabolicGlucoseRiskTier = "moderate";
      explanations.push("Metabolic/glucose markers fall in the prediabetes/borderline screening band.");
    } else {
      metabolicGlucoseRiskTier = "low";
      explanations.push("Available glycemic markers are below prediabetes screening cutoffs.");
    }
  }

  const nhanesInference = runNhanesLogisticModel(
    ageYears,
    biomarkers.bmi_kg_m2,
    biomarkers.waist_circumference_cm
  );

  const populatedCount = Object.values(biomarkers).filter((v) => typeof v === "number").length;
  const confidenceNote = nhanesInference
    ? `Client-side NHANES L2 logistic model computed cross-sectional score (${(nhanesInference.probability * 100).toFixed(1)}%) using age, BMI & waist, plus deterministic AHA/NIDDK/CDC screening bands across ${populatedCount} biomarkers. Assessments require clinician verification.`
    : `Deterministic AHA/NIDDK/CDC screening bands computed from ${populatedCount} reviewed biomarkers. Supply age, BMI & waist to also run the NHANES L2 logistic regression model. Assessments require clinician verification.`;

  return {
    obesityRiskTier,
    hypertensionRiskTier,
    metabolicGlucoseRiskTier,
    confidenceNote,
    modelVersion: `${NHANES_BASELINE_MODEL.modelVersion} + deterministic-screening-v2`,
    nhanesInference,
    explanations,
  };
}
