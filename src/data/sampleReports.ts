import type { BiomarkerPanel, ExtendedLabObservation } from "../types/mark2";

export interface SampleReportDefinition {
  id: string;
  code: "A" | "B" | "C" | "D" | "E" | "F";
  title: string;
  subtitle: string;
  fileName: string;
  expectedFocusHint: string;
  biomarkers: BiomarkerPanel;
  ageYears?: number;
  sex?: "Male" | "Female";
  extendedLabs?: ExtendedLabObservation[];
}

/**
 * 6 built-in de-identified demo sample reports:
 * Samples A–D cover Mark2's core metabolic pillars (preserved verbatim).
 * Samples E–F showcase the Universal Multi-Panel US Reader & Cross-Panel Intelligence.
 */
export const SAMPLE_REPORTS: SampleReportDefinition[] = [
  {
    id: "sample-obesity",
    code: "A",
    title: "Sample A — Obesity & Weight Care",
    subtitle: "BMI 31.4 · Waist 102 cm · Triglycerides 185 · HDL 38 · LDL 135 · FPG 98 · HbA1c 5.6% · BP 124/80",
    fileName: "sample-a-obesity-weight-care.json",
    expectedFocusHint: "Obesity & weight care",
    ageYears: 42,
    sex: "Male",
    biomarkers: {
      bmi_kg_m2: 31.4,
      waist_circumference_cm: 102,
      triglycerides_mg_dl: 185,
      hdl_mg_dl: 38,
      ldl_mg_dl: 135,
      fasting_glucose_mg_dl: 98,
      hba1c_percent: 5.6,
      systolic_mmhg: 124,
      diastolic_mmhg: 80,
    },
  },
  {
    id: "sample-hypertension",
    code: "B",
    title: "Sample B — High Blood Pressure",
    subtitle: "BP 148/94 · Sodium 144 · Potassium 3.6 · BMI 26.2 · FPG 94 · HbA1c 5.4%",
    fileName: "sample-b-high-blood-pressure.json",
    expectedFocusHint: "High blood pressure",
    ageYears: 51,
    sex: "Female",
    biomarkers: {
      systolic_mmhg: 148,
      diastolic_mmhg: 94,
      sodium_mmol_l: 144,
      potassium_mmol_l: 3.6,
      bmi_kg_m2: 26.2,
      fasting_glucose_mg_dl: 94,
      hba1c_percent: 5.4,
    },
  },
  {
    id: "sample-metabolic",
    code: "C",
    title: "Sample C — Blood Sugar & Metabolic Health",
    subtitle: "FPG 134 · Post-Prandial 196 · HbA1c 6.4% · Triglycerides 172 · BMI 27.5 · BP 126/82",
    fileName: "sample-c-blood-sugar-metabolic.json",
    expectedFocusHint: "Blood sugar & metabolic health",
    ageYears: 47,
    sex: "Male",
    biomarkers: {
      fasting_glucose_mg_dl: 134,
      post_prandial_glucose_mg_dl: 196,
      hba1c_percent: 6.4,
      triglycerides_mg_dl: 172,
      bmi_kg_m2: 27.5,
      systolic_mmhg: 126,
      diastolic_mmhg: 82,
    },
  },
  {
    id: "sample-multicondition",
    code: "D",
    title: "Sample D — Multi-Condition Overlap",
    subtitle: "BMI 32.1 · BP 144/92 · HbA1c 6.3% · FPG 128 · Triglycerides 210",
    fileName: "sample-d-multi-condition-overlap.json",
    expectedFocusHint: "All 3 pillars blended",
    ageYears: 56,
    sex: "Female",
    biomarkers: {
      bmi_kg_m2: 32.1,
      waist_circumference_cm: 108,
      systolic_mmhg: 144,
      diastolic_mmhg: 92,
      hba1c_percent: 6.3,
      fasting_glucose_mg_dl: 128,
      triglycerides_mg_dl: 210,
    },
  },
  {
    id: "sample-executive-panel",
    code: "E",
    title: "Sample E — Annual Comprehensive Metabolic & Executive Panel",
    subtitle: "Comprehensive Lab Panel · TC 232 · TG 226 · hs-CRP 7.0 · AST 37.4 · ALP 153 · Uric Acid 7.3 · Vit D 11.6 · B12 188 · CBC + Urinalysis",
    fileName: "sample-e-us-executive-annual-panel.pdf",
    expectedFocusHint: "Multi-Panel (8 Panels)",
    ageYears: 38,
    sex: "Male",
    biomarkers: {
      triglycerides_mg_dl: 226,
      ldl_mg_dl: 145,
      hdl_mg_dl: 41,
      fasting_glucose_mg_dl: 90,
      hba1c_percent: 5.5,
      sodium_mmol_l: 144,
      potassium_mmol_l: 4.6,
    },
    extendedLabs: [
      { key: "total_cholesterol_mg_dl", label: "Total Cholesterol", panel: "Lipid & Cardiac Risk", value: 232, valueType: "numeric", unit: "mg/dL", refText: "<200 mg/dL", status: "High" },
      { key: "non_hdl_mg_dl", label: "Non-HDL Cholesterol (Calculated)", panel: "Lipid & Cardiac Risk", value: 191, valueType: "numeric", unit: "mg/dL", refText: "<130 mg/dL", status: "High", isCalculated: true },
      { key: "hs_crp_mg_l", label: "hs-CRP (High-Sensitivity CRP)", panel: "Lipid & Cardiac Risk", value: 7.0, valueType: "numeric", unit: "mg/L", refText: "<1.0 Low · 1.0–3.0 Avg · >3.0 High", status: "High" },
      { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14.1, valueType: "numeric", unit: "g/dL", refText: "13.0–17.7 g/dL", status: "Normal" },
      { key: "rdw_cv_pct", label: "RDW-CV", panel: "CBC & Inflammation", value: 15.6, valueType: "numeric", unit: "%", refText: "11.6–15.0%", status: "High" },
      { key: "mpv_fl", label: "MPV (Mean Platelet Volume)", panel: "CBC & Inflammation", value: 14.4, valueType: "numeric", unit: "fL", refText: "7.5–12.5 fL", status: "High" },
      { key: "ast_u_l", label: "AST (SGOT)", panel: "Liver Function (CMP / LFT)", value: 37.4, valueType: "numeric", unit: "U/L", refText: "0–40 U/L", status: "Normal" },
      { key: "alt_u_l", label: "ALT (SGPT)", panel: "Liver Function (CMP / LFT)", value: 53.9, valueType: "numeric", unit: "U/L", refText: "0–44 U/L", status: "High" },
      { key: "alp_u_l", label: "Alkaline Phosphatase (ALP)", panel: "Liver Function (CMP / LFT)", value: 153, valueType: "numeric", unit: "U/L", refText: "44–121 U/L", status: "High" },
      { key: "creatinine_mg_dl", label: "Serum Creatinine", panel: "Kidney / Renal & Electrolytes", value: 0.9, valueType: "numeric", unit: "mg/dL", refText: "0.76–1.27 mg/dL", status: "Normal" },
      { key: "egfr_ml_min", label: "eGFR (CKD-EPI 2021, Calculated)", panel: "Kidney / Renal & Electrolytes", value: 112.4, valueType: "numeric", unit: "mL/min/1.73m²", refText: "≥60 mL/min/1.73m²", status: "Normal", isCalculated: true },
      { key: "uric_acid_mg_dl", label: "Uric Acid", panel: "Kidney / Renal & Electrolytes", value: 7.3, valueType: "numeric", unit: "mg/dL", refText: "3.5–7.2 mg/dL", status: "High" },
      { key: "tsh_miu_l", label: "TSH (Ultrasensitive / 3rd Gen)", panel: "Thyroid Function", value: 2.82, valueType: "numeric", unit: "mIU/L", refText: "0.40–4.50 mIU/L", status: "Normal" },
      { key: "vitamin_d_ng_ml", label: "Vitamin D, 25-Hydroxy", panel: "Vitamins, Minerals & Iron", value: 11.6, valueType: "numeric", unit: "ng/mL", refText: "30–100 ng/mL", status: "Low" },
      { key: "vitamin_b12_pg_ml", label: "Vitamin B12", panel: "Vitamins, Minerals & Iron", value: 188, valueType: "numeric", unit: "pg/mL", refText: "200–900 pg/mL", status: "Low" },
      { key: "urine_ph", label: "Urine pH / Reaction", panel: "Urology / PSA & Urinalysis", value: 6.0, valueType: "numeric", unit: "", refText: "5.0–8.0", status: "Normal" },
      { key: "urine_specific_gravity", label: "Urine Specific Gravity", panel: "Urology / PSA & Urinalysis", value: 1.025, valueType: "numeric", unit: "", refText: "1.005–1.030", status: "Normal" },
      { key: "urine_protein", label: "Urine Protein / Albumin", panel: "Urology / PSA & Urinalysis", value: 0, displayValue: "Negative", valueType: "qualitative", unit: "", refText: "Negative / Nil", status: "Normal" },
    ],
  },
  {
    id: "sample-urology-thyroid",
    code: "F",
    title: "Sample F — Renal, Thyroid & Preventive Urology Panel",
    subtitle: "Thyroid + Renal + PSA · TSH 5.44 · Total T3 119 · Total T4 9.26 · PSA 0.38 · Uric Acid 7.4 · Creatinine 1.28 · Urine Albumin: Trace",
    fileName: "sample-f-us-urology-renal-thyroid.pdf",
    expectedFocusHint: "Renal + Thyroid + PSA",
    ageYears: 46,
    sex: "Male",
    biomarkers: {
      fasting_glucose_mg_dl: 92,
    },
    extendedLabs: [
      { key: "random_glucose_mg_dl", label: "Random Blood Glucose", panel: "Core Metabolic & Glycemic", value: 92, valueType: "numeric", unit: "mg/dL", refText: "70–139 mg/dL", status: "Normal" },
      { key: "tsh_miu_l", label: "TSH (Ultrasensitive / 3rd Gen)", panel: "Thyroid Function", value: 5.44, valueType: "numeric", unit: "mIU/L", refText: "0.40–4.50 mIU/L", status: "High" },
      { key: "total_t3_ng_dl", label: "Total T3", panel: "Thyroid Function", value: 119, valueType: "numeric", unit: "ng/dL", refText: "71–180 ng/dL", status: "Normal" },
      { key: "total_t4_ug_dl", label: "Total T4", panel: "Thyroid Function", value: 9.26, valueType: "numeric", unit: "µg/dL", refText: "4.5–12.0 µg/dL", status: "Normal" },
      { key: "psa_ng_ml", label: "PSA (Prostate-Specific Antigen)", panel: "Urology / PSA & Urinalysis", value: 0.38, valueType: "numeric", unit: "ng/mL", refText: "0.0–4.0 ng/mL", status: "Normal" },
      { key: "uric_acid_mg_dl", label: "Uric Acid", panel: "Kidney / Renal & Electrolytes", value: 7.4, valueType: "numeric", unit: "mg/dL", refText: "3.5–7.2 mg/dL", status: "High" },
      { key: "creatinine_mg_dl", label: "Serum Creatinine", panel: "Kidney / Renal & Electrolytes", value: 1.28, valueType: "numeric", unit: "mg/dL", refText: "0.76–1.27 mg/dL", status: "High" },
      { key: "egfr_ml_min", label: "eGFR (CKD-EPI 2021, Calculated)", panel: "Kidney / Renal & Electrolytes", value: 68.7, valueType: "numeric", unit: "mL/min/1.73m²", refText: "≥60 mL/min/1.73m²", status: "Normal", isCalculated: true },
      { key: "urine_protein", label: "Urine Protein / Albumin", panel: "Urology / PSA & Urinalysis", value: 0, displayValue: "Trace", valueType: "qualitative", unit: "", refText: "Negative / Nil", status: "Borderline" },
      { key: "urine_ph", label: "Urine pH / Reaction", panel: "Urology / PSA & Urinalysis", value: 6.0, valueType: "numeric", unit: "", refText: "5.0–8.0", status: "Normal" },
    ],
  },
];
