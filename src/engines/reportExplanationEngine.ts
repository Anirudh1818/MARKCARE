import {
  getMarkerClinicalDeepDive,
  isFlaggedStatus,
  type MarkerClinicalDeepDive,
} from "../data/clinicalKnowledgeBase";
import type {
  BiomarkerPanel,
  DetailedReportExplanation,
  ExtendedLabObservation,
} from "../types/mark2";
import { BIOMARKER_METADATA, classifyBiomarkerValue } from "./unitNormalizer";

export { getMarkerClinicalDeepDive, isFlaggedStatus, type MarkerClinicalDeepDive };

export interface MarkerRemarkContext {
  sex?: "Male" | "Female";
  wbcValue?: number | null;
  hbValue?: number | null;
  plateletValue?: number | null;
  tshValue?: number | null;
  fastingGlucose?: number | null;
  hba1c?: number | null;
  triglycerides?: number | null;
  creatinine?: number | null;
}

/**
 * Classifies what kind of report was uploaded based strictly on actually detected markers.
 */
function shortPanelName(panel: string): string {
  if (panel === "Core Metabolic & Glycemic") return "Core Metabolic";
  if (panel === "Kidney / Renal & Electrolytes") return "Kidney / Renal";
  if (panel === "Liver Function (CMP / LFT)") return "Liver Function";
  if (panel === "Vitamins, Minerals & Iron") return "Vitamins & Iron";
  if (panel === "Urology / PSA & Urinalysis") return "Urology & Urinalysis";
  if (panel === "Lipid & Cardiac Risk") return "Lipid & Cardiac";
  return panel;
}

function getProseReportType(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = []
): string {
  const coreCount = Object.values(biomarkers).filter((v) => typeof v === "number").length;
  const panelSet = new Set<string>();
  if (coreCount > 0) panelSet.add("Core Metabolic");
  for (const lab of extendedLabs) {
    panelSet.add(shortPanelName(lab.panel));
  }
  const panelList = [...panelSet];
  if (panelList.length === 0) return "lab report";
  if (panelList.length === 1) return `${panelList[0]} report`;
  if (panelList.length === 2) return `${panelList[0]} & ${panelList[1]} report`;
  if (panelList.length >= 4) return "full-body multi-panel checkup";
  return "multi-panel lab report";
}

export function classifyDetectedReportType(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = []
): string {
  const coreCount = Object.values(biomarkers).filter((v) => typeof v === "number").length;
  const panelCounts = new Map<string, number>();
  if (coreCount > 0) panelCounts.set("Core Metabolic", coreCount);
  for (const lab of extendedLabs) {
    const label = shortPanelName(lab.panel);
    panelCounts.set(label, (panelCounts.get(label) ?? 0) + 1);
  }
  const total = coreCount + extendedLabs.length;
  const panelList = [...panelCounts.keys()];

  if (total === 0) return "Unparsed / Manual Lab Entry (0 markers)";
  if (panelList.length === 1) {
    return `${panelList[0]} Panel (${total} marker${total === 1 ? "" : "s"})`;
  }
  if (panelList.length === 2) {
    return `${panelList[0]} & ${panelList[1]} (${total} markers)`;
  }
  if (panelList.length >= 4) {
    return `Full-Body Multi-Panel Checkup (${panelList.length} panels · ${total} markers)`;
  }
  return `Multi-Panel Lab Report (${panelList.length} panels · ${total} markers)`;
}

function fmtNum(v: number, unit?: string): string {
  const s = Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/\.?0+$/, "");
  if (!unit) return s;
  return unit === "%" ? `${s}%` : `${s} ${unit}`;
}

function plural(n: number, singular: string, pluralForm?: string): string {
  return `${n} ${n === 1 ? singular : pluralForm ?? `${singular}s`}`;
}

/** Strips trailing parenthetical subtitle so inline citations never double-nest parentheses. */
export function shortMarkerLabel(label: string): string {
  const stripped = label.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return stripped || label;
}

/**
 * Formats sex-specific reference ranges so when sex is known ONLY that single band is shown
 * (e.g. "13.0–17.7 g/dL for adult men" instead of "M: 13.0–17.7 · F: 11.6–15.9 g/dL for men").
 */
export function formatSexSpecificRef(
  key: string,
  refText?: string,
  sex?: "Male" | "Female"
): string {
  const fallback = refText || "standard adult reference range";
  if (key === "hemoglobin_g_dl") {
    if (sex === "Male") return "13.0–17.7 g/dL for adult men";
    if (sex === "Female") return "11.6–15.9 g/dL for adult women";
  }
  if (key === "esr_mm_hr") {
    if (sex === "Male") return "0–15 mm/hr for adult men";
    if (sex === "Female") return "0–20 mm/hr for adult women";
  }
  if (key === "creatinine_mg_dl") {
    if (sex === "Male") return "0.76–1.27 mg/dL for adult men";
    if (sex === "Female") return "0.57–1.00 mg/dL for adult women";
  }
  if (key === "uric_acid_mg_dl") {
    if (sex === "Male") return "3.5–7.2 mg/dL for adult men";
    if (sex === "Female") return "2.6–6.0 mg/dL for adult women";
  }
  if (key === "ferritin_ng_ml") {
    if (sex === "Male") return "30–400 ng/mL for adult men";
    if (sex === "Female") return "15–150 ng/mL for adult women";
  }
  if (key === "rbc_m_ul") {
    if (sex === "Male") return "4.14–5.80 M/µL for adult men";
    if (sex === "Female") return "3.77–5.28 M/µL for adult women";
  }
  if (key === "hematocrit_pct") {
    if (sex === "Male") return "37.5–51.0% for adult men";
    if (sex === "Female") return "34.0–46.6% for adult women";
  }
  return fallback;
}

/**
 * Generates a specific, value-citing, US-reference-band-aware clinical remark
 * for ANY core or extended catalog biomarker (85+ markers) plus intelligent catch-all fallback.
 */
export function generateMarkerRemark(params: {
  key: string;
  label: string;
  value: number;
  displayValue?: string;
  unit: string;
  refText?: string;
  status: string;
  ctx?: MarkerRemarkContext;
}): string {
  const raw = buildMarkerRemarkInner(params);
  return raw
    .replace(/\btypical US adult\b/gi, "standard adult")
    .replace(/\bUS adult\b/gi, "adult")
    .replace(/\bUS reference\b/gi, "reference")
    .replace(/\bUS normal\b/gi, "normal")
    .replace(/\bUS optimal\b/gi, "optimal")
    .replace(/\bUS desirable\b/gi, "desirable")
    .replace(/\bUS screening\b/gi, "screening")
    .replace(/\bUS lower limit\b/gi, "lower limit")
    .replace(/\bUS limits\b/gi, "limits")
    .replace(/\bUS band\b/gi, "range")
    .replace(/\bUS MPV band\b/gi, "MPV range")
    .replace(/\bUS serum\b/gi, "serum")
    .replace(/\bUS urine\b/gi, "urine")
    .replace(/\bUS fasting\b/gi, "fasting")
    .replace(/\bUS random\b/gi, "random")
    .replace(/\bUS AST\b/gi, "AST")
    .replace(/\bUS ALT\b/gi, "ALT")
    .replace(/\bUS ALP\b/gi, "ALP")
    .replace(/\bUS GGT\b/gi, "GGT")
    .replace(/\bUS Total\b/gi, "Total")
    .replace(/\bUS Vitamin\b/gi, "Vitamin")
    .replace(/\bUS healthy-weight\b/gi, "healthy-weight")
    .replace(/\bUS overweight\b/gi, "overweight")
    .replace(/\bUS obesity\b/gi, "obesity")
    .replace(/\bUS cardiometabolic\b/gi, "cardiometabolic")
    .replace(/\bUS high\b/gi, "high")
    .replace(/\bUS borderline-high\b/gi, "borderline-high")
    .replace(/\bUS iron-store\b/gi, "iron-store")
    .replace(/\bUS euthyroid\b/gi, "euthyroid")
    .replace(/\btypical US\b/gi, "standard");
}

function buildMarkerRemarkInner(params: {
  key: string;
  label: string;
  value: number;
  displayValue?: string;
  unit: string;
  refText?: string;
  status: string;
  ctx?: MarkerRemarkContext;
}): string {
  const { key, label, value, displayValue, unit, refText, status, ctx } = params;
  const valStr = displayValue ? `${displayValue}${unit ? " " + unit : ""}` : fmtNum(value, unit);
  const ref = formatSexSpecificRef(key, refText, ctx?.sex);
  const isNormal = status === "Normal";
  const isLow = status === "Low";
  const isHigh = status === "High" || status === "Elevated" || status === "Abnormal" || status === "Critical";

  switch (key) {
    // === CORE METABOLIC & GLYCEMIC ===
    case "bmi_kg_m2":
      if (value < 18.5) return `${valStr} is below the US healthy-weight threshold (18.5–24.9 kg/m²). Review nutrition and unintentional weight loss with a clinician.`;
      if (value < 25) return `${valStr} falls within the US healthy-weight BMI band (18.5–24.9 kg/m²). BMI is a screening metric alongside waist size and labs.`;
      if (value < 30) return `${valStr} is in the US overweight BMI screening band (25.0–29.9 kg/m²). Discuss body composition, waist circumference, and metabolic labs with your clinician.`;
      return `${valStr} meets the US obesity screening threshold (≥30.0 kg/m²), associated with higher cardiometabolic risk. Fiber-rich, portion-aware meals and clinical follow-up are commonly recommended.`;

    case "waist_circumference_cm":
      if (value >= 102) return `${valStr} exceeds the US cardiometabolic risk cutoff (≥102 cm / 40 in for men; ≥88 cm / 35 in for women), indicating elevated central adiposity.`;
      if (value >= 88) return `${valStr} is in the borderline central-adiposity zone (elevated for most women at ≥88 cm; below 102 cm for men). Interpret with sex-specific guidance and BMI.`;
      return `${valStr} is below typical US high-risk central-adiposity cutoffs (<88 cm women / <102 cm men).`;

    case "systolic_mmhg":
      if (value >= 180) return `${valStr} is in the AHA hypertensive crisis range (≥180 mmHg). Seek urgent medical evaluation; call 911 immediately if experiencing chest pain, shortness of breath, numbness, or vision changes.`;
      if (value >= 140) return `${valStr} is in the AHA Stage 2 hypertension band (≥140 mmHg). Confirm with repeated seated home readings and consult a clinician.`;
      if (value >= 130) return `${valStr} is in the AHA Stage 1 hypertension band (130–139 mmHg). Lower-sodium DASH eating patterns and repeat readings are commonly recommended.`;
      if (value >= 120) return `${valStr} sits in the AHA Elevated BP band (120–129 mmHg). Monitoring and lifestyle habits help keep BP in range.`;
      if (value < 90) return `${valStr} is below typical resting adult levels (<90 mmHg). Discuss with a clinician especially if accompanied by dizziness or fatigue.`;
      return `${valStr} sits within the AHA normal systolic BP band (<120 mmHg).`;

    case "diastolic_mmhg":
      if (value >= 120) return `${valStr} is in the AHA hypertensive crisis range (≥120 mmHg). Seek urgent medical evaluation immediately; call 911 if symptomatic.`;
      if (value >= 90) return `${valStr} is in the AHA Stage 2 diastolic hypertension band (≥90 mmHg). Confirm with repeated resting measurements and clinician follow-up.`;
      if (value >= 80) return `${valStr} sits in the AHA Stage 1 diastolic band (80–89 mmHg). Low-sodium nutrition and regular monitoring support heart health.`;
      if (value < 60) return `${valStr} is below 60 mmHg. Often benign in healthy adults, though worth noting if you feel lightheaded.`;
      return `${valStr} is within the AHA normal diastolic BP band (<80 mmHg).`;

    case "fasting_glucose_mg_dl":
      if (value >= 300) return `${valStr} meets the severe hyperglycemia threshold (≥300 mg/dL). Seek prompt medical evaluation; call 911 if experiencing vomiting, confusion, or shortness of breath.`;
      if (value < 54) return `${valStr} is in the clinically significant hypoglycemia range (<54 mg/dL). Follow urgent low-sugar safety protocol and call 911 for severe symptoms.`;
      if (value >= 126) return `${valStr} meets the ADA diabetes fasting screening cutoff (≥126 mg/dL). A single reading requires clinician confirmation on repeat lab testing.`;
      if (value >= 100) return `${valStr} falls in the ADA prediabetes fasting range (100–125 mg/dL). Low-glycemic, fiber-rich meals and repeat monitoring are typically discussed.`;
      if (value < 70) return `${valStr} is below the low blood sugar threshold (<70 mg/dL). Confirm timing/sample handling with your clinician.`;
      return `${valStr} sits within the ADA normal fasting glucose range (70–99 mg/dL).`;

    case "post_prandial_glucose_mg_dl":
      if (value >= 200) return `${valStr} exceeds 200 mg/dL after a meal, warranting prompt clinician review and diabetes screening confirmation.`;
      if (value >= 140) return `${valStr} is in the mildly elevated post-meal band (140–199 mg/dL). Balanced protein/fiber pairing and walking after meals are commonly discussed.`;
      return `${valStr} sits within the typical post-prandial target (<140 mg/dL).`;

    case "random_glucose_mg_dl":
      if (value >= 200) return `${valStr} is elevated for a random sample (≥200 mg/dL). Discuss confirmation with fasting glucose or HbA1c with your clinician.`;
      if (value < 70) return `${valStr} is below 70 mg/dL; confirm sample integrity and note any hypoglycemia symptoms.`;
      return `${valStr} is within the typical US random glucose range (70–139 mg/dL).`;

    case "hba1c_percent":
      if (value >= 10) return `${valStr} is markedly elevated (≥10.0%) and requires urgent clinician review for individualized glycemic management.`;
      if (value >= 6.5) return `${valStr} meets the ADA diabetes screening cutoff (≥6.5%), reflecting higher ~3-month average blood glucose. Confirm with your clinician.`;
      if (value >= 5.7) return `${valStr} sits in the ADA prediabetes screening band (5.7–6.4%), reflecting borderline 3-month blood sugar levels.`;
      return `${valStr} sits below the ADA prediabetes threshold (<5.7%), indicating normal 3-month average glycemic control.`;

    case "eag_mg_dl":
      return isNormal
        ? `${valStr} corresponds to an HbA1c below 5.7%, consistent with normal average blood sugar over the past 2–3 months.`
        : `${valStr} translates your HbA1c into an elevated 3-month average glucose estimate (<117 mg/dL optimal). Review alongside fasting glucose with your clinician.`;

    case "fasting_insulin_uiu_ml":
      return isHigh
        ? `${valStr} is above typical US fasting levels (${ref}), which can reflect insulin resistance. Discuss with your clinician alongside glucose and triglycerides.`
        : `${valStr} is within the typical US fasting insulin range (${ref}).`;

    // === LIPIDS & CARDIAC ===
    case "total_cholesterol_mg_dl":
      return isHigh
        ? `${valStr} exceeds the US desirable cutoff (<200 mg/dL). Evaluate the breakdown of LDL, HDL, Non-HDL, and triglycerides with your clinician.`
        : `${valStr} sits within the US desirable Total Cholesterol range (<200 mg/dL).`;

    case "triglycerides_mg_dl":
      if (value >= 500) return `Triglycerides transport circulating lipid energy in VLDL lipoproteins and chylomicrons. At ${valStr} (≥500 mg/dL), prompt clinician evaluation is recommended due to pancreatitis and cardiovascular risk.`;
      if (value >= 200) return `Triglycerides represent circulating lipid energy transported in VLDL lipoproteins after meals and hepatic synthesis. At ${valStr} (reference <150 mg/dL), levels are elevated, which can reflect excess dietary simple carbohydrates, insulin resistance, or metabolic lipid turnover.`;
      if (value >= 150) return `Triglycerides transport dietary and liver-synthesized fats in VLDL particles. At ${valStr} (borderline-high 150–199 mg/dL), note whether the sample was strictly fasting.`;
      return `Triglycerides transport lipid energy in circulating lipoproteins. At ${valStr} (reference <150 mg/dL), fasting lipid clearance looks healthy and optimal.`;

    case "hdl_mg_dl":
      if (value < 40) return `${valStr} is below the US desirable HDL cutoff (≥40 mg/dL men / ≥50 mg/dL women). Lower HDL is associated with increased cardiovascular risk.`;
      if (value >= 60) return `${valStr} is in the protective HDL band (≥60 mg/dL).`;
      return `${valStr} sits in the acceptable HDL range (${ref}). Regular aerobic activity and unsaturated fats support HDL.`;

    case "ldl_mg_dl":
      if (value >= 190) return `${valStr} is very high (≥190 mg/dL), warranting prompt clinician assessment for lipid-lowering care.`;
      if (value >= 160) return `${valStr} sits in the US high LDL band (160–189 mg/dL). Discuss overall cardiovascular risk with your clinician.`;
      if (value >= 130) return `${valStr} is in the US borderline-high LDL band (130–159 mg/dL). Soluble fiber (oats, legumes) and reduced saturated fat help lower LDL.`;
      if (value >= 100) return `${valStr} is near-optimal (100–129 mg/dL); optimal is typically <100 mg/dL depending on personal heart risk.`;
      return `${valStr} sits within the US optimal LDL band (<100 mg/dL).`;

    case "non_hdl_mg_dl":
      return isHigh
        ? `${valStr} exceeds the US Non-HDL goal (<130 mg/dL), capturing total atherogenic cholesterol particles beyond LDL alone.`
        : `${valStr} sits within the US optimal Non-HDL cholesterol goal (<130 mg/dL).`;

    case "hs_crp_mg_l":
      if (value > 10) return `${valStr} is markedly elevated (>10 mg/L), which often points to acute infection, injury, or systemic inflammation rather than chronic heart risk alone — repeat when well with your clinician.`;
      if (value > 3.0) return `${valStr} is in the AHA high vascular inflammation band (>3.0 mg/L). Review alongside lipids, blood pressure, and any recent illness.`;
      if (value >= 1.0) return `${valStr} sits in the average cardiovascular inflammation band (1.0–3.0 mg/L).`;
      return `${valStr} is in the low cardiovascular inflammation band (<1.0 mg/L).`;

    // === CBC & INFLAMMATION ===
    case "hemoglobin_g_dl":
      if (isLow) return `Hemoglobin is the iron-containing metalloprotein in red blood cells responsible for oxygen transport from the lungs to tissues. At ${valStr} (below ${ref}), oxygen-carrying capacity is reduced—review MCV, ferritin, and B12 with your clinician.`;
      if (isHigh) return `Hemoglobin carries oxygen inside red blood cells. At ${valStr} (above ${ref}), hydration status, altitude, smoking, or increased erythropoiesis can raise Hb—discuss with your care team.`;
      return `Hemoglobin is the iron-containing metalloprotein in red blood cells responsible for oxygen transport from the lungs to tissues. At ${valStr} (within ${ref}), oxygen-carrying capacity looks healthy with no evidence of anemia.`;

    case "rbc_m_ul":
      return isNormal
        ? `${valStr} is within the US adult reference range (${ref}), supporting healthy red-cell production.`
        : `${valStr} falls ${isLow ? "below" : "above"} the US reference band (${ref}). Interpret alongside Hemoglobin, Hematocrit, and MCV.`;

    case "hematocrit_pct":
      return isNormal
        ? `${valStr} is within the typical US adult range (${ref}), matching normal red-cell volume proportion.`
        : `${valStr} is ${isLow ? "below" : "above"} the US reference range (${ref}). Hydration and hemoglobin levels help explain HCT shifts.`;

    case "mcv_fl":
      if (isLow) return `${valStr} is below 79 fL (microcytic pattern), commonly evaluated for iron deficiency or thalassemia trait alongside ferritin and Mentzer index.`;
      if (isHigh) return `${valStr} is above 97 fL (macrocytic pattern), often reviewed alongside Vitamin B12, folate, thyroid, and liver labs.`;
      return `${valStr} sits in the normocytic range (79–97 fL), indicating normal average red blood cell size.`;

    case "mch_pg":
      return isNormal
        ? `${valStr} is within the typical US band (${ref}), reflecting normal average hemoglobin per red cell.`
        : `${valStr} is ${isLow ? "low" : "elevated"} (${ref}); review together with MCV and hemoglobin.`;

    case "mchc_g_dl":
      return isNormal
        ? `${valStr} is within the US reference range (${ref}), reflecting normal hemoglobin concentration inside red blood cells.`
        : `${valStr} is ${isLow ? "below" : "above"} ${ref}; confirm value against original report and review alongside MCV/RDW.`;

    case "rdw_cv_pct":
      return isHigh
        ? `${valStr} is above the typical US upper limit (11.6–15.0%), indicating greater red-cell size variation (anisocytosis). Often evaluated with iron/ferritin, Vitamin B12, or folate.`
        : `${valStr} sits within ${ref}, indicating uniform red blood cell size.`;

    case "wbc_k_ul":
      if (isHigh) return `${valStr} is above typical US limits (3.4–10.8 K/µL), which can reflect infection, inflammation, stress, or medications. Review the differential counts with your clinician.`;
      if (isLow) return `${valStr} is below 3.4 K/µL (leukopenia range). Often mild or post-viral, though persistent low WBC merits clinician review.`;
      return `${valStr} sits cleanly within the US normal white blood cell range (3.4–10.8 K/µL), showing no acute elevated WBC signal.`;

    case "platelets_k_ul":
      if (value < 100) return `${valStr} is notably below normal (150–450 K/µL). Repeat CBC and prompt clinician review are important (especially if easy bruising/bleeding occurs).`;
      if (isLow) return `${valStr} is mildly below 150 K/µL. Mild thrombocytopenia can be transient or lab-clumping related — discuss repeat testing with your doctor.`;
      if (isHigh) return `${valStr} is above 450 K/µL (thrombocytosis range), often reactive to inflammation or iron deficiency. Review with your clinician.`;
      return `${valStr} is within the US normal platelet range (150–450 K/µL), supporting normal clotting capacity.`;

    case "mpv_fl":
      return isHigh
        ? `${valStr} is above the typical US adult upper limit (7.5–12.5 fL). Mildly larger platelets alone are common when platelet count is normal, though chronic elevations warrant clinician context.`
        : `${valStr} sits within the typical US MPV band (${ref}).`;

    case "esr_mm_hr":
      if (isHigh) {
        const wbcNote =
          ctx?.wbcValue !== undefined && ctx?.wbcValue !== null && ctx.wbcValue <= 10.8
            ? `, while your WBC count is normal (${fmtNum(ctx.wbcValue, "K/µL")})`
            : "";
        return `${valStr} is above the reference upper limit (${ref})${wbcNote}. ESR is a non-specific inflammation marker and can vary with age, lab assay, or mild transient inflammation — review with your clinician.`;
      }
      return `${valStr} sits within the ESR reference range (${ref}), showing no elevated sedimentation-rate signal.`;

    // === KIDNEY / RENAL & ELECTROLYTES ===
    case "creatinine_mg_dl":
      return isHigh
        ? `${valStr} is above the reference range (${ref}). Review hydration, muscle mass, recent exercise, and calculated eGFR with your clinician.`
        : `${valStr} sits within the reference range (${ref}), supporting normal kidney filtration.`;

    case "egfr_ml_min":
      if (value < 60) return `${valStr} is below 60 mL/min/1.73m² on the race-free CKD-EPI 2021 equation. Reduced eGFR warrants clinician follow-up before changing protein, sodium, or potassium intake.`;
      return `${valStr} (CKD-EPI 2021) is ≥60 mL/min/1.73m², indicating normal estimated kidney filtration rate.`;

    case "uric_acid_mg_dl":
      return isHigh
        ? `${valStr} is slightly above the reference upper limit (${ref}). Persistently elevated uric acid can raise gout or uric-acid kidney stone risk — review hydration and purine intake with your clinician.`
        : `${valStr} sits within the reference range (${ref}).`;

    case "sodium_mmol_l":
      return isNormal
        ? `${valStr} sits within the normal US serum sodium range (136–145 mmol/L).`
        : `${valStr} is ${isLow ? "below" : "above"} the US reference band (136–145 mmol/L). Discuss fluid/electrolyte balance with your clinician.`;

    case "potassium_mmol_l":
      if (value > 5.5) return `${valStr} is significantly elevated (>5.5 mmol/L). Contact a clinician promptly to rule out sample hemolysis or true hyperkalemia before consuming high-potassium foods.`;
      if (isHigh) return `${valStr} is above the typical US upper limit (5.1 mmol/L). Confirm with your clinician prior to high-potassium dietary changes.`;
      if (isLow) return `${valStr} is below 3.5 mmol/L (mild hypokalemia). Discuss medications, hydration, and potassium-rich foods with your doctor.`;
      return `${valStr} sits within the normal US serum potassium range (3.5–5.1 mmol/L).`;

    // === LIVER (LFT) ===
    case "ast_u_l":
      return isHigh
        ? `${valStr} exceeds typical US adult AST limits (0–40 U/L). Liver enzymes can rise with metabolic fatty liver, medications, alcohol, or recent heavy workouts — review with your clinician.`
        : `${valStr} sits within the normal US AST range (0–40 U/L).`;

    case "alt_u_l":
      return isHigh
        ? `${valStr} is above typical US ALT limits (0–44 U/L). ALT is relatively liver-specific; discuss repeat testing and metabolic health (triglycerides/BMI) with your clinician.`
        : `${valStr} sits within the normal US ALT range (0–44 U/L).`;

    case "alp_u_l":
      return isHigh
        ? `${valStr} exceeds typical US ALP limits (44–121 U/L). ALP reflects both liver/biliary and bone activity — GGT or repeat testing helps clarify the source.`
        : `${valStr} sits within the normal US ALP range (44–121 U/L).`;

    case "ggt_u_l":
      return isHigh
        ? `${valStr} is above typical US GGT limits (0–65 U/L), supporting evaluation of biliary/liver health and alcohol/medication exposure.`
        : `${valStr} sits within the normal US GGT range (0–65 U/L).`;

    // === THYROID ===
    case "tsh_miu_l":
      if (value > 4.5) return `TSH (thyroid-stimulating hormone) is released by the pituitary gland to regulate thyroid hormone output along the hypothalamic-pituitary-thyroid (HPT) axis. At ${valStr} (above the 0.40–4.50 mIU/L reference range), your pituitary is signaling slightly harder than typical—a pattern clinicians often evaluate alongside Free T4 and Total T4 for subclinical hypothyroidism.`;
      if (value < 0.4) return `TSH is secreted by the anterior pituitary to govern thyroid hormone synthesis via negative feedback. At ${valStr} (below 0.40 mIU/L), pituitary suppression suggests increased circulating thyroid hormone—review Free T4 and T3 with your clinician.`;
      return `TSH (thyroid-stimulating hormone) directs thyroid hormone release through the hypothalamic-pituitary-thyroid (HPT) axis. At ${valStr} (within 0.40–4.50 mIU/L), pituitary-thyroid signaling sits in the euthyroid reference range.`;

    case "total_t3_ng_dl":
      return isNormal
        ? `Triiodothyronine (T3) is the biologically active thyroid hormone driving cellular metabolic rate, thermogenesis, and lipid turnover. Your level of ${valStr} sits comfortably inside the 71–180 ng/dL reference range.`
        : `Triiodothyronine (T3) is the metabolically active thyroid hormone regulating cellular energy expenditure. At ${valStr} (reference 71–180 ng/dL), interpret alongside TSH and T4 to clarify overall HPT-axis balance.`;

    case "total_t4_ug_dl":
      return isNormal
        ? `Thyroxine (T4) is the primary hormone synthesized by the thyroid gland and later converted in peripheral tissues into metabolically active T3. Your level of ${valStr} sits comfortably inside the 4.5–12.0 µg/dL reference range, showing steady circulating hormone reserve.`
        : `Thyroxine (T4) is the main prohormone produced by the thyroid gland before peripheral conversion to active T3. At ${valStr} (reference 4.5–12.0 µg/dL), review with your care team alongside TSH and Free T4.`;

    // === VITAMINS & IRON ===
    case "vitamin_d_ng_ml":
      if (value < 20) return `25-hydroxyvitamin D reflects your body's primary vitamin D storage pool, essential for intestinal calcium absorption, bone mineralization, and immune modulation. At ${valStr} (below 20 ng/mL), levels fall in the deficiency range and merit clinician-guided repletion.`;
      if (value < 30) return `25-hydroxyvitamin D tracks your vitamin D storage pool supporting calcium absorption and immune regulation. At ${valStr} (20–29 ng/mL insufficiency band), discuss moderate supplementation with your clinician.`;
      return `25-hydroxyvitamin D reflects your main vitamin D reservoir supporting bone mineralization and immune regulation. At ${valStr} (30–100 ng/mL), status is sufficient.`;

    case "vitamin_b12_pg_ml":
      if (value < 200) return `Vitamin B12 (cobalamin) is an essential cofactor for DNA synthesis, red blood cell maturation (erythropoiesis), and myelin nerve maintenance. At ${valStr} (below 200 pg/mL), discuss evaluation and repletion with your clinician.`;
      if (value < 300) return `Vitamin B12 supports nerve insulation and healthy red blood cell production. At ${valStr} (low-normal 200–299 pg/mL), monitoring dietary intake is especially valuable on Vegetarian or Vegan patterns.`;
      return `Vitamin B12 (cobalamin) supports neurologic health and normal red blood cell maturation. At ${valStr} (within 200–900 pg/mL), levels appear adequate.`;

    case "ferritin_ng_ml":
      if (isLow) return `${valStr} is below typical US iron-store thresholds (${ref}), consistent with depleted iron stores even before hemoglobin drops.`;
      if (isHigh) return `${valStr} is elevated above ${ref}; ferritin rises with both iron overload and systemic inflammation.`;
      return `${valStr} indicates normal iron stores (${ref}).`;

    // === UROLOGY & URINALYSIS ===
    case "psa_ng_ml":
      if (value > 4.0) return `${valStr} exceeds the typical US screening threshold (0–4.0 ng/mL). Benign enlargement, infection, and recent cycling/activity can raise PSA — review with your clinician or urologist.`;
      return `${valStr} sits within the typical US adult PSA range (0.0–4.0 ng/mL).`;

    case "urine_protein":
      if (isNormal) return `Result (${displayValue ?? "Negative"}) shows no detected dipstick protein/albuminuria — a reassuring kidney screening finding.`;
      return `${displayValue ?? "Elevated"} protein was noted on dipstick urinalysis. Transient trace protein can occur with dehydration, exercise, or mild irritation, while persistent proteinuria warrants repeat urinalysis or urine albumin-to-creatinine ratio (uACR) with a clinician.`;

    case "urine_ph":
      return isNormal
        ? `${valStr} sits within the typical US urine pH band (5.0–8.0).`
        : `${valStr} falls outside 5.0–8.0; diet, hydration, and urinary conditions influence urine acidity.`;

    case "urine_specific_gravity":
      return isNormal
        ? `${valStr} reflects normal urine concentration/hydration (1.005–1.030).`
        : `${valStr} sits ${value > 1.03 ? "above 1.030 (concentrated — consider hydration)" : "below 1.005 (very dilute)"}.`;

    // === ONCOLOGY & SCREENING MARKERS (SILENT AUTO-DETECTION — NON-DIAGNOSTIC GUARDRAIL) ===
    case "cea_ng_ml":
      return isHigh
        ? `Carcinoembryonic antigen (CEA) is a glycoprotein used alongside clinical care for colorectal/GI screening follow-up. At ${valStr} (above <3.0 non-smoker / <5.0 smoker ng/mL), remember CEA alone cannot diagnose cancer — smoking, GI inflammation, or benign liver conditions frequently raise it. Prompt evaluation with a physician is recommended.`
        : `Carcinoembryonic antigen (CEA) is a glycoprotein screening marker. At ${valStr} (within ${ref}), levels are normal — note that screening markers alone cannot rule out disease.`;

    case "fit_fobt":
      return isNormal
        ? `Fecal immunochemical / occult blood result (${displayValue ?? "Negative"}) found no hidden blood in the sample. Continue routine preventive colorectal screening as advised by your doctor.`
        : `FIT / FOBT returned ${displayValue ?? "Positive"}, meaning trace blood was detected in the stool sample. Blood can come from benign causes (hemorrhoids, polyps, ulcers) or GI lesions — this alone does not diagnose cancer, and prompt GI/colonoscopy follow-up with your doctor is important.`;

    case "afp_ng_ml":
      return isHigh
        ? `Alpha-fetoprotein (AFP) is a plasma glycoprotein measured during liver surveillance. At ${valStr} (above <8.4 ng/mL), elevations can occur with chronic liver inflammation, fatty liver regeneration, or liver tumors — AFP alone cannot diagnose cancer and merits prompt physician/hepatology follow-up.`
        : `Alpha-fetoprotein (AFP) sits within the reference range (${ref}). Screening markers alone should always be interpreted alongside imaging and clinical history.`;

    case "ca19_9_u_ml":
      return isHigh
        ? `CA 19-9 is a carbohydrate antigen linked to pancreatic/biliary epithelium. At ${valStr} (above <37.0 U/mL), benign gallstones, pancreatitis, cholestasis, or liver inflammation often cause elevations — CA 19-9 alone cannot diagnose cancer; discuss specialist evaluation with your doctor.`
        : `CA 19-9 sits within the reference range (${ref}).`;

    case "ca125_u_ml":
      return isHigh
        ? `CA-125 is a glycoprotein expressed on pelvic/ovarian and serosal tissues. At ${valStr} (above <35.0 U/mL), benign conditions like fibroids, endometriosis, menstruation, or pelvic inflammation commonly raise CA-125 — it cannot diagnose cancer alone; follow up with your physician or OB/GYN.`
        : `CA-125 sits within the reference range (${ref}).`;

    case "he4_pmol_l":
      return isHigh
        ? `HE4 (human epididymis protein 4) is a glycoprotein often reviewed alongside CA-125. At ${valStr} (above ${ref}), renal function and benign factors can raise HE4 — it cannot diagnose cancer alone; review with your physician.`
        : `HE4 sits within the reference range (${ref}).`;

    case "ca15_3_u_ml":
    case "ca27_29_u_ml":
      return isHigh
        ? `${label} is a mucin-associated glycoprotein marker. At ${valStr} (above ${ref}), benign breast or liver conditions can cause mild rises — tumor markers alone cannot diagnose cancer; consult your physician alongside imaging and clinical exam.`
        : `${label} sits within the reference range (${ref}).`;

    case "thyroglobulin_ng_ml":
      return isHigh
        ? `Thyroglobulin is a protein produced strictly by thyroid follicular cells. At ${valStr} (above ${ref}), benign nodules, thyroiditis, or enlargement often elevate levels — discuss evaluation with your endocrinologist.`
        : `Thyroglobulin sits within the reference range (${ref}).`;

    case "calcitonin_pg_ml":
      return isHigh
        ? `Calcitonin is a hormone secreted by thyroid C-cells. At ${valStr} (above <10.0 pg/mL), renal impairment, medications, or benign C-cell changes can raise calcitonin — review promptly with an endocrinologist.`
        : `Calcitonin sits within the reference range (${ref}).`;

    case "ldh_u_l":
      return isHigh
        ? `Lactate dehydrogenase (LDH) is an intracellular enzyme reflecting broad cellular turnover and metabolic activity. At ${valStr} (above 120–246 U/L), vigorous exercise, sample hemolysis, liver/muscle injury, or systemic inflammation commonly elevate LDH — review in clinical context with your doctor.`
        : `Lactate dehydrogenase (LDH) sits within the reference range (120–246 U/L).`;

    case "b2m_mg_l":
      return isHigh
        ? `Beta-2 microglobulin reflects immune cell turnover and kidney filtration. At ${valStr} (above 0.8–2.4 mg/L), reduced kidney clearance or chronic inflammation can raise levels — it cannot diagnose hematologic malignancy alone; discuss with your clinician.`
        : `Beta-2 microglobulin sits within the reference range (0.8–2.4 mg/L).`;

    case "spep_m_protein":
      return isNormal
        ? `Serum protein electrophoresis (${displayValue ?? "Not Detected"}) showed no monoclonal M-protein spike.`
        : `Serum protein electrophoresis noted ${displayValue ?? "Detected"} monoclonal protein. This finding alone is not a cancer diagnosis (benign MGUS is common), and warrants hematology/primary care follow-up.`;

    default:
      if (isNormal) {
        return `${label} (${valStr}) falls within the standard adult reference range (${ref}).`;
      }
      if (isLow) {
        return `${label} (${valStr}) is below the standard adult reference range (${ref}). Confirm against the original report and discuss with your clinician.`;
      }
      if (status === "Borderline") {
        return `${label} (${valStr}) is borderline relative to ${ref}. Monitoring or repeat testing with your clinician may be helpful.`;
      }
      return `${label} (${valStr}) is outside/above the standard adult reference range (${ref}). Review this result alongside related panel markers with your clinician.`;
  }
}

/**
 * Generates a full report-level English clinical explanation synthesizing
 * ALL markers actually present on THIS specific report.
 */
export function generateDetailedReportExplanation(params: {
  biomarkers: BiomarkerPanel;
  extendedLabs?: ExtendedLabObservation[];
  sex?: "Male" | "Female";
  ageYears?: number;
}): DetailedReportExplanation {
  const { biomarkers, extendedLabs = [], sex } = params;
  const reportTypeLabel = classifyDetectedReportType(biomarkers, extendedLabs);

  const wbc = extendedLabs.find((x) => x.key === "wbc_k_ul")?.value ?? null;
  const hb = extendedLabs.find((x) => x.key === "hemoglobin_g_dl")?.value ?? null;
  const plt = extendedLabs.find((x) => x.key === "platelets_k_ul")?.value ?? null;
  const esr = extendedLabs.find((x) => x.key === "esr_mm_hr");
  const rdw = extendedLabs.find((x) => x.key === "rdw_cv_pct");
  const mpv = extendedLabs.find((x) => x.key === "mpv_fl");
  const tsh = extendedLabs.find((x) => x.key === "tsh_miu_l");
  const t3 = extendedLabs.find((x) => x.key === "total_t3_ng_dl");
  const t4 = extendedLabs.find((x) => x.key === "total_t4_ug_dl");
  const creat = extendedLabs.find((x) => x.key === "creatinine_mg_dl");
  const egfr = extendedLabs.find((x) => x.key === "egfr_ml_min");
  const uric = extendedLabs.find((x) => x.key === "uric_acid_mg_dl");
  const uProt = extendedLabs.find((x) => x.key === "urine_protein");
  const hsCrp = extendedLabs.find((x) => x.key === "hs_crp_mg_l");
  const tc = extendedLabs.find((x) => x.key === "total_cholesterol_mg_dl");
  const nonHdl = extendedLabs.find((x) => x.key === "non_hdl_mg_dl");
  const ast = extendedLabs.find((x) => x.key === "ast_u_l");
  const alt = extendedLabs.find((x) => x.key === "alt_u_l");
  const alp = extendedLabs.find((x) => x.key === "alp_u_l");
  const ggt = extendedLabs.find((x) => x.key === "ggt_u_l");
  const vitD = extendedLabs.find((x) => x.key === "vitamin_d_ng_ml");
  const vitB12 = extendedLabs.find((x) => x.key === "vitamin_b12_pg_ml");
  const psa = extendedLabs.find((x) => x.key === "psa_ng_ml");

  const looksGood: string[] = [];
  const needsAttention: string[] = [];
  const flaggedLabels: string[] = [];

  for (const meta of BIOMARKER_METADATA) {
    const val = biomarkers[meta.key];
    if (typeof val !== "number") continue;
    const status = classifyBiomarkerValue(meta.key, val);
    const labelStr = `${meta.label}: ${fmtNum(val, meta.unit)}`;
    if (status === "Normal") looksGood.push(labelStr);
    else {
      needsAttention.push(`${labelStr} (${status})`);
      flaggedLabels.push(`${meta.label} (${fmtNum(val, meta.unit)})`);
    }
  }

  for (const ex of extendedLabs) {
    const labelStr = `${ex.label}: ${ex.displayValue ?? ex.value}${ex.unit ? " " + ex.unit : ""}`;
    if (!ex.status || ex.status === "Normal") looksGood.push(labelStr);
    else {
      needsAttention.push(`${labelStr} (${ex.status})`);
      flaggedLabels.push(`${shortMarkerLabel(ex.label)} (${ex.displayValue ?? ex.value}${ex.unit ? " " + ex.unit : ""})`);
    }
  }

  const totalDetectedMarkers = looksGood.length + needsAttention.length;
  const proseType = getProseReportType(biomarkers, extendedLabs);
  const allNormalPhrase =
    totalDetectedMarkers === 1
      ? "it sits within standard adult reference ranges."
      : totalDetectedMarkers === 2
      ? "both sit within standard adult reference ranges."
      : `all ${totalDetectedMarkers} sit within standard adult reference ranges.`;
  const executiveOverview =
    totalDetectedMarkers === 0
      ? "No numeric or qualitative lab markers were extracted yet. Add values manually or re-scan a clearer/rotated copy to generate a tailored summary."
      : needsAttention.length === 0
      ? `This ${proseType} contains ${totalDetectedMarkers} detected marker${totalDetectedMarkers === 1 ? "" : "s"}, and ${allNormalPhrase} This is a reassuring snapshot for routine preventive follow-up.`
      : `This ${proseType} contains ${totalDetectedMarkers} detected marker${totalDetectedMarkers === 1 ? "" : "s"}: ${looksGood.length} within standard adult reference ranges and ${needsAttention.length} flagged for attention (${flaggedLabels.slice(0, 6).join(", ")}${flaggedLabels.length > 6 ? `, and ${flaggedLabels.length - 6} more` : ""}).`;

  // === Smart Cross-Marker Pattern Synthesis (ONLY include patterns present on THIS report) ===
  const patternInsights: DetailedReportExplanation["patternInsights"] = [];

  // 1. CBC / Hematology synthesis
  const cbcPresent = extendedLabs.filter((x) => x.panel === "CBC & Inflammation");
  if (cbcPresent.length >= 2) {
    const redFlags: string[] = [];
    if (rdw?.status && rdw.status !== "Normal") redFlags.push(`RDW-CV ${rdw.value}% (${rdw.status})`);
    if (mpv?.status && mpv.status !== "Normal") redFlags.push(`MPV ${mpv.value} fL (${mpv.status})`);
    if (esr?.status && esr.status !== "Normal") redFlags.push(`ESR ${esr.value} mm/hr (${esr.status})`);

    if (hb !== null && hb >= (sex === "Female" ? 11.6 : 13.0) && wbc !== null && wbc <= 10.8 && plt !== null && plt >= 150) {
      patternInsights.push({
        title: "CBC & Hematology Pattern",
        tone: redFlags.length > 0 ? "watch" : "ok",
        detail: `Core blood counts look reassuring — Hemoglobin (${hb} g/dL), WBC (${wbc} K/µL), and Platelets (${plt} K/µL) are all in normal ranges, showing no anemia or acute elevated-WBC infection pattern.${
          redFlags.length
            ? ` Subtle size/inflammation ${redFlags.length === 1 ? "note" : "notes"} to discuss: ${redFlags.join(", ")}${esr?.status === "High" ? " (ESR is non-specific when WBC is normal)" : ""}.`
            : ""
        }`,
      });
    } else if (redFlags.length > 0 || cbcPresent.some((c) => c.status !== "Normal")) {
      const flaggedCbc = cbcPresent.filter((c) => c.status !== "Normal").map((c) => `${shortMarkerLabel(c.label)} ${c.value} ${c.unit}`).join(", ");
      patternInsights.push({
        title: "CBC & Hematology Pattern",
        tone: "watch",
        detail: `One or more blood-count or inflammation values fall outside standard ranges: ${flaggedCbc}. Review red-cell indices, WBC differential, and inflammation context together with your clinician.`,
      });
    } else {
      patternInsights.push({
        title: "CBC & Hematology Pattern",
        tone: "ok",
        detail: `All ${cbcPresent.length} detected CBC/inflammation ${cbcPresent.length === 1 ? "marker sits" : "markers sit"} within standard reference ranges.`,
      });
    }
  }

  // 2. Glycemic / Diabetes synthesis (includes Random Blood Glucose even without FPG / HbA1c)
  const fpg = biomarkers.fasting_glucose_mg_dl;
  const a1c = biomarkers.hba1c_percent;
  const ppg = biomarkers.post_prandial_glucose_mg_dl;
  const rbs = extendedLabs.find((x) => x.key === "random_glucose_mg_dl");
  if (typeof fpg === "number" || typeof a1c === "number" || typeof ppg === "number" || rbs) {
    const fpgHigh = typeof fpg === "number" && fpg >= 100;
    const a1cHigh = typeof a1c === "number" && a1c >= 5.7;
    const rbsHigh = Boolean(rbs && rbs.value >= 140);
    if (fpgHigh && a1cHigh) {
      patternInsights.push({
        title: "Glycemic / Blood Sugar Pattern",
        tone: (a1c! >= 6.5 || fpg! >= 126) ? "urgent" : "watch",
        detail: `Both short-term fasting glucose (${fpg} mg/dL) and 3-month HbA1c (${a1c}%) are above normal cutoffs, showing consistent glycemic elevation. Discuss confirmation and low-glycemic nutrition with your clinician.`,
      });
    } else if (fpgHigh || a1cHigh || rbsHigh) {
      const parts = [
        typeof fpg === "number" ? `Fasting glucose ${fpg} mg/dL` : null,
        typeof a1c === "number" ? `HbA1c ${a1c}%` : null,
        rbs ? `Random glucose ${rbs.value} mg/dL` : null,
      ].filter(Boolean);
      patternInsights.push({
        title: "Glycemic / Blood Sugar Pattern",
        tone: rbs && rbs.value >= 200 ? "urgent" : "watch",
        detail: `Elevated or mildly discordant glycemic signal (${parts.join(", ")}). Repeat fasting plasma glucose or HbA1c helps clarify true baseline.`,
      });
    } else {
      const parts = [
        typeof fpg === "number" ? `FPG ${fpg} mg/dL` : null,
        typeof a1c === "number" ? `HbA1c ${a1c}%` : null,
        rbs ? `Random glucose ${rbs.value} mg/dL` : null,
      ].filter(Boolean);
      patternInsights.push({
        title: "Glycemic / Blood Sugar Pattern",
        tone: "ok",
        detail: `Available blood-sugar ${parts.length === 1 ? "marker" : "markers"} (${parts.join(", ")}) sit within reassuring screening ranges${rbs && typeof fpg !== "number" && typeof a1c !== "number" ? " (a random draw cannot replace fasting/HbA1c screening if risk factors exist)" : ""}.`,
      });
    }
  }

  // 3. Lipid & Cardiovascular synthesis
  const ldl = biomarkers.ldl_mg_dl;
  const tg = biomarkers.triglycerides_mg_dl;
  const hdl = biomarkers.hdl_mg_dl;
  if (tc || typeof ldl === "number" || typeof tg === "number" || hsCrp) {
    const hits = [
      tc && tc.value >= 200 ? `Total Chol ${tc.value}` : null,
      typeof ldl === "number" && ldl >= 130 ? `LDL ${ldl}` : null,
      typeof tg === "number" && tg >= 150 ? `TG ${tg}` : null,
      nonHdl && nonHdl.value >= 130 ? `Non-HDL ${nonHdl.value}` : null,
      hsCrp && hsCrp.value > 3.0 ? `hs-CRP ${hsCrp.value} mg/L` : null,
    ].filter(Boolean);
    patternInsights.push({
      title: "Lipid & Cardiovascular Risk Pattern",
      tone: hits.length >= 2 ? "watch" : hits.length === 1 ? "watch" : "ok",
      detail: hits.length
        ? `Cardiometabolic watchout: ${hits.join(", ")} above US optimal targets${typeof hdl === "number" ? ` (HDL ${hdl} mg/dL)` : ""}. Emphasizing soluble fiber, healthy fats, and clinician lipid review helps reduce long-term risk.`
        : `Detected lipid/cardiac markers sit within US optimal/desirable ranges.`,
    });
  }

  // 4. Renal & Urology synthesis
  const bun = extendedLabs.find((x) => x.key === "bun_mg_dl");
  const bloodUrea = extendedLabs.find((x) => x.key === "blood_urea_mg_dl");
  if (creat || egfr || uric || uProt || psa || bun || bloodUrea) {
    const renalHits = [
      egfr && egfr.value < 60 ? `eGFR ${egfr.value}` : null,
      creat?.status === "High" ? `Creatinine ${creat.value} ${creat.unit}` : null,
      bun?.status === "High" ? `BUN ${bun.value} ${bun.unit}` : null,
      bloodUrea?.status === "High" ? `Blood Urea ${bloodUrea.value} ${bloodUrea.unit}` : null,
      uric?.status === "High" ? `Uric Acid ${uric.value} mg/dL` : null,
      uProt && uProt.status !== "Normal" ? `Urine Protein: ${uProt.displayValue}` : null,
      psa?.status === "High" ? `PSA ${psa.value} ng/mL` : null,
    ].filter(Boolean);
    const renalDetected = [
      egfr ? `eGFR ${egfr.value}` : null,
      creat ? `Creatinine ${creat.value} ${creat.unit}`.trim() : null,
      bun ? `BUN ${bun.value} ${bun.unit}`.trim() : null,
      bloodUrea ? `Blood Urea ${bloodUrea.value} ${bloodUrea.unit}`.trim() : null,
      uric ? `Uric Acid ${uric.value} ${uric.unit}`.trim() : null,
      uProt ? `Urine Protein ${uProt.displayValue ?? uProt.value}` : null,
      psa ? `PSA ${psa.value} ${psa.unit}`.trim() : null,
    ].filter(Boolean);
    patternInsights.push({
      title: "Kidney, Uric Acid & Urology Pattern",
      tone: renalHits.length ? "watch" : "ok",
      detail: renalHits.length
        ? `Flagged renal/urology ${renalHits.length === 1 ? "item" : "items"}: ${renalHits.join(", ")}. Review hydration, dietary purines/sodium, and repeat confirmation (such as uACR for urine protein) with your clinician.`
        : renalDetected.length > 0
        ? `Kidney filtration & urology markers (${renalDetected.join(", ")}) look reassuring.`
        : "Detected kidney filtration & urology markers look reassuring.",
    });
  }

  // 5. Liver synthesis
  const lftFlagged = [ast, alt, alp, ggt].filter((x) => x && x.status === "High");
  if (ast || alt || alp || ggt) {
    patternInsights.push({
      title: "Liver Function (LFT) Pattern",
      tone: lftFlagged.length ? "watch" : "ok",
      detail: lftFlagged.length
        ? `Elevated liver ${lftFlagged.length === 1 ? "enzyme" : "enzymes"}: ${lftFlagged.map((x) => `${shortMarkerLabel(x!.label)} ${x!.value} ${x!.unit}`).join(", ")}.${typeof tg === "number" && tg >= 150 ? ` Combined with elevated triglycerides (${tg} mg/dL), clinicians often evaluate metabolic fatty liver (MASLD).` : ""}`
        : `Detected liver enzymes sit within standard adult reference ranges.`,
    });
  }

  // 6. Thyroid synthesis
  if (tsh) {
    let thyText = `TSH (${tsh.value} mIU/L) sits in the euthyroid reference range (0.40–4.50 mIU/L).`;
    let tone: "ok" | "watch" = "ok";
    if (tsh.value > 4.5) {
      const normalT4 = !t4 || t4.status === "Normal";
      const normalT3 = !t3 || t3.status === "Normal";
      thyText = `TSH is elevated (${tsh.value} mIU/L)${normalT4 && normalT3 && (t3 || t4) ? " while T3/T4 remain normal — a pattern consistent with possible subclinical hypothyroidism" : ""}. Thyroid changes can affect weight, energy, and cholesterol.`;
      tone = "watch";
    } else if (tsh.value < 0.4) {
      thyText = `TSH is suppressed (${tsh.value} mIU/L). Review Free T4/T3 with your clinician to rule out hyperthyroidism or medication over-replacement.`;
      tone = "watch";
    }
    patternInsights.push({ title: "Thyroid Pattern", tone, detail: thyText });
  }

  // 7. Vitamins / Iron synthesis
  if (vitD || vitB12) {
    const lowV = [
      vitD && vitD.value < 30 ? `Vitamin D ${vitD.value} ng/mL (${vitD.value < 20 ? "deficient" : "insufficient"})` : null,
      vitB12 && vitB12.value < 250 ? `Vitamin B12 ${vitB12.value} pg/mL` : null,
    ].filter(Boolean);
    patternInsights.push({
      title: "Micronutrient / Vitamin Pattern",
      tone: lowV.length ? "watch" : "ok",
      detail: lowV.length
        ? `${lowV.length === 1 ? "Gap" : "Gaps"} detected: ${lowV.join(" and ")}. Discuss fortified foods and clinician-guided supplementation (especially if eating Vegetarian/Vegan).`
        : `Vitamin levels sit in sufficient reference ranges.`,
    });
  }

  // 8. Oncology & Screening Markers (ONLY shown when detected on this report)
  const oncMarkers = extendedLabs.filter((x) => x.panel === "Oncology & Screening Markers");
  if (oncMarkers.length > 0) {
    const flaggedOnc = oncMarkers.filter((x) => x.status && x.status !== "Normal");
    const hasMetabolicOverlap =
      (typeof biomarkers.bmi_kg_m2 === "number" && biomarkers.bmi_kg_m2 >= 30) ||
      (typeof biomarkers.triglycerides_mg_dl === "number" && biomarkers.triglycerides_mg_dl >= 150) ||
      Boolean(hsCrp && hsCrp.value > 3.0) ||
      Boolean(alt && alt.status === "High");
    patternInsights.push({
      title: "Preventive Screening & Tumor Marker Context",
      tone: flaggedOnc.length > 0 ? "urgent" : "ok",
      detail: flaggedOnc.length > 0
        ? `Elevated or positive screening ${flaggedOnc.length === 1 ? "marker" : "markers"}: ${flaggedOnc.map((x) => `${shortMarkerLabel(x.label)} (${x.displayValue ?? x.value}${x.unit ? " " + x.unit : ""})`).join(", ")}. Tumor and screening markers alone CANNOT diagnose or rule out cancer — benign inflammation, liver conditions, smoking, cysts, or kidney changes frequently cause elevations. Schedule prompt evaluation with a physician or specialist.${hasMetabolicOverlap ? " Note: Concurrent elevated metabolic/inflammatory markers (BMI, triglycerides, hs-CRP, or liver enzymes) highlight the value of comprehensive preventive screening." : ""}`
        : `All ${oncMarkers.length} detected screening ${oncMarkers.length === 1 ? "marker sits" : "markers sit"} within reference ranges. Remember that lab markers alone cannot rule out disease — follow routine preventive screening schedules.`,
    });
  }

  // === Tailored Clinician Questions ===
  const clinicianQuestions: string[] = [];
  if (oncMarkers.some((x) => x.status && x.status !== "Normal")) {
    const flaggedOncNames = oncMarkers.filter((x) => x.status !== "Normal").map((x) => shortMarkerLabel(x.label));
    clinicianQuestions.push(`An oncology/screening marker (${flaggedOncNames.join(", ")}) was flagged — what imaging, repeat testing, or specialist referral do you recommend next?`);
  }
  if (esr?.status === "High" && wbc !== null && wbc <= 10.8) {
    clinicianQuestions.push(`My ESR is mildly elevated (${esr.value} mm/hr) while my WBC count is normal (${wbc} K/µL) — should we recheck or look at hs-CRP/other inflammation context?`);
  }
  if (typeof a1c === "number" && a1c >= 5.7) {
    clinicianQuestions.push(`My HbA1c is ${a1c}% — what repeat testing interval and glycemic target do you recommend for me?`);
  }
  if ((tc && tc.value >= 200) || (typeof ldl === "number" && ldl >= 130) || (typeof tg === "number" && tg >= 150)) {
    clinicianQuestions.push(`Given my lipid pattern (${flaggedLabels.filter((x) => /chol|ldl|triglyceride|hs-crp/i.test(x)).join(", ")}), how does this affect my 10-year heart risk?`);
  }
  if (uric?.status === "High") {
    clinicianQuestions.push(`My Uric Acid is ${uric.value} mg/dL — should I adjust hydration, high-purine foods, or monitor for gout/kidney stones?`);
  }
  if (uProt && uProt.status !== "Normal") {
    clinicianQuestions.push(`My dipstick showed ${uProt.displayValue} urine protein — should we confirm with a repeat urinalysis or urine albumin-to-creatinine ratio (uACR)?`);
  }
  if (tsh && tsh.status !== "Normal") {
    clinicianQuestions.push(`My TSH is ${tsh.value} mIU/L — should we repeat TSH along with Free T4 / thyroid antibodies?`);
  }
  if (vitD && vitD.value < 30) {
    clinicianQuestions.push(`My 25-OH Vitamin D is ${vitD.value} ng/mL — what dose and recheck timeframe do you recommend?`);
  }
  if (vitB12 && vitB12.value < 250) {
    clinicianQuestions.push(`My Vitamin B12 is ${vitB12.value} pg/mL — should we check dietary intake or discuss supplementation?`);
  }
  if (clinicianQuestions.length === 0) {
    if (totalDetectedMarkers === 0) {
      clinicianQuestions.push("No markers were automatically detected — try Rotate Left/Right, upload a clearer high-contrast photo, or add values manually.");
    } else if (needsAttention.length > 0) {
      const fCount = flaggedLabels.length;
      clinicianQuestions.push(`Which of these ${plural(fCount, "flagged marker")} (${flaggedLabels.slice(0, 3).join(", ")}) ${fCount === 1 ? "warrants" : "warrant"} repeat testing vs. routine monitoring?`);
      clinicianQuestions.push("Are there any nutrition, hydration, or lifestyle adjustments you recommend based on this report?");
    } else {
      clinicianQuestions.push("Since all detected markers are within standard adult reference ranges, when is my next routine preventive screening due?");
      clinicianQuestions.push("Are there additional metabolic screening markers (e.g., lipid panel, HbA1c, or BP check) I should consider next time?");
    }
  }

  // === High-Risk & Flagged Marker Deep Analysis (only when 1+ markers are flagged) ===
  let highRiskDeepAnalysis: DetailedReportExplanation["highRiskDeepAnalysis"];
  if (needsAttention.length > 0) {
    const correlations: string[] = [];
    if (esr?.status === "High" && hb !== null && hb >= (sex === "Female" ? 11.6 : 13.0)) {
      correlations.push(`Normal Hemoglobin (${hb} g/dL) makes anemia less likely as the primary driver of elevated ESR (${esr.value} mm/hr).`);
    }
    if (esr?.status === "High" && wbc !== null && wbc <= 10.8) {
      correlations.push(`Normal WBC (${wbc} K/µL) alongside elevated ESR (${esr.value} mm/hr) points more toward mild, non-specific inflammation or lab variation than an acute bacterial infection.`);
    }
    if ((mpv?.status === "High" || rdw?.status === "High") && (plt === null || plt >= 150) && (hb === null || hb >= (sex === "Female" ? 11.6 : 13.0))) {
      const sz = [rdw?.status === "High" ? `RDW-CV ${rdw.value}%` : null, mpv?.status === "High" ? `MPV ${mpv.value} fL` : null].filter(Boolean).join(" and ");
      correlations.push(`Mild ${sz} variation appears without overt anemia or low platelets, often reflecting early micronutrient shifts or normal turnover.`);
    }
    if ((typeof a1c === "number" && a1c >= 5.7 || typeof fpg === "number" && fpg >= 100) && typeof tg === "number" && tg >= 150) {
      correlations.push(`Concurrent glycemic elevation with elevated triglycerides (${tg} mg/dL) reflects a classic insulin-resistance cardiometabolic pattern.`);
    }
    if (tsh && tsh.value > 4.5 && (!t4 || t4.status === "Normal") && (!t3 || t3.status === "Normal") && (t3 || t4)) {
      correlations.push(`Elevated TSH (${tsh.value} mIU/L) paired with normal circulating thyroid hormone suggests possible subclinical hypothyroidism—repeat TSH with Free T4 helps confirm.`);
    }
    if ((alt?.status === "High" || ast?.status === "High") && (typeof tg === "number" && tg >= 150 || typeof biomarkers.bmi_kg_m2 === "number" && biomarkers.bmi_kg_m2 >= 27)) {
      correlations.push(`Elevated liver enzymes alongside metabolic risk indicators often overlap with metabolic fatty liver (MASLD), which responds strongly to weight and sugar reduction.`);
    }
    if (oncMarkers.some((x) => x.status && x.status !== "Normal")) {
      correlations.push(`Flagged oncology/screening markers require imaging and physician follow-up rather than lab-only interpretation—benign causes are common.`);
    }
    if (correlations.length === 0) {
      correlations.push(`Out of ${plural(totalDetectedMarkers, "detected marker")}, ${plural(looksGood.length, "marker sits", "markers sit")} within normal reference ranges alongside ${plural(needsAttention.length, "flagged finding")} (${flaggedLabels.slice(0, 3).join(", ")}). Interpreting flagged values against your full panel helps separate temporary swings from persistent trends.`);
    }

    const flaggedInsights = getHighRiskDeepDiveInsights(biomarkers, extendedLabs);
    const roadmapSet = new Set<string>();
    const priorityRoadmap: string[] = [];
    for (const fi of flaggedInsights) {
      for (const step of fi.deepDive.howToImproveSafely) {
        if (roadmapSet.has(step)) continue;
        roadmapSet.add(step);
        priorityRoadmap.push(`${shortMarkerLabel(fi.label)}: ${step}`);
        if (priorityRoadmap.length >= 5) break;
      }
      if (priorityRoadmap.length >= 5) break;
    }
    highRiskDeepAnalysis = { correlations, priorityRoadmap };
  }

  const cleanText = (s: string) =>
    s
      .replace(/\btypical US adult\b/gi, "standard adult")
      .replace(/\bUS adult\b/gi, "adult")
      .replace(/\bUS reference\b/gi, "reference")
      .replace(/\bUS normal\b/gi, "normal")
      .replace(/\bUS optimal\b/gi, "optimal")
      .replace(/\btypical US\b/gi, "standard")
      .replace(/\bUS euthyroid\b/gi, "euthyroid")
      .replace(/\bUS screening\b/gi, "screening");

  return {
    reportTypeLabel,
    totalDetectedMarkers,
    normalCount: looksGood.length,
    flaggedCount: needsAttention.length,
    executiveOverview: cleanText(executiveOverview),
    patternInsights: patternInsights.map((p) => ({ ...p, detail: cleanText(p.detail) })),
    highRiskDeepAnalysis,
    looksGood,
    needsAttention,
    clinicianQuestions: clinicianQuestions.slice(0, 5),
    boundaryNote:
      "Educational summary generated locally from your uploaded report values. This is not a medical diagnosis or treatment plan — review all findings with a licensed healthcare provider.",
  };
}

export interface SpecialistRecommendation {
  specialty: string;
  secondarySpecialty?: string;
  careFocus: "Obesity & weight care" | "High blood pressure" | "Blood sugar & metabolic health" | "All";
  reason: string;
}

/**
 * Smart report-driven specialty recommender bridging Test reports -> Find a doctor.
 */
export function recommendSpecialistForReport(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = []
): SpecialistRecommendation {
  const oncFlagged = extendedLabs.some(
    (x) => x.panel === "Oncology & Screening Markers" && x.status && x.status !== "Normal"
  );
  if (oncFlagged) {
    return {
      specialty: "Oncology",
      secondarySpecialty: "Gastroenterology",
      careFocus: "All",
      reason: "Elevated or positive oncology/screening marker(s) detected — prompt specialist & primary care evaluation recommended.",
    };
  }

  const liverFlagged = extendedLabs.some(
    (x) => x.panel === "Liver Function (CMP / LFT)" && x.status === "High"
  );
  if (liverFlagged) {
    return {
      specialty: "Gastroenterology",
      secondarySpecialty: "Internal Medicine",
      careFocus: "Obesity & weight care",
      reason: "Elevated liver enzyme(s) detected — review metabolic liver health with Gastroenterology or Internal Medicine.",
    };
  }

  const renalFlagged = extendedLabs.some(
    (x) =>
      (x.key === "creatinine_mg_dl" || x.key === "egfr_ml_min" || x.key === "uric_acid_mg_dl" || x.key === "psa_ng_ml" || x.key === "urine_protein") &&
      x.status &&
      x.status !== "Normal"
  );
  if (renalFlagged) {
    return {
      specialty: "Nephrology",
      secondarySpecialty: "Urology",
      careFocus: "High blood pressure",
      reason: "Flagged kidney, uric acid, PSA, or urinalysis marker(s) — follow up with Nephrology/Urology or Primary Care.",
    };
  }

  const endoFlagged =
    (typeof biomarkers.hba1c_percent === "number" && biomarkers.hba1c_percent >= 5.7) ||
    (typeof biomarkers.fasting_glucose_mg_dl === "number" && biomarkers.fasting_glucose_mg_dl >= 100) ||
    extendedLabs.some((x) => x.panel === "Thyroid Function" && x.status && x.status !== "Normal");
  if (endoFlagged) {
    return {
      specialty: "Endocrinology",
      secondarySpecialty: "Internal Medicine",
      careFocus: "Blood sugar & metabolic health",
      reason: "Glycemic or thyroid marker(s) flagged — Endocrinology or Internal Medicine evaluation recommended.",
    };
  }

  const cardioFlagged =
    (typeof biomarkers.systolic_mmhg === "number" && biomarkers.systolic_mmhg >= 130) ||
    (typeof biomarkers.diastolic_mmhg === "number" && biomarkers.diastolic_mmhg >= 80) ||
    (typeof biomarkers.ldl_mg_dl === "number" && biomarkers.ldl_mg_dl >= 130) ||
    (typeof biomarkers.triglycerides_mg_dl === "number" && biomarkers.triglycerides_mg_dl >= 150) ||
    extendedLabs.some((x) => (x.key === "total_cholesterol_mg_dl" || x.key === "hs_crp_mg_l") && x.status === "High");
  if (cardioFlagged) {
    return {
      specialty: "Cardiology",
      secondarySpecialty: "Preventive Metabolic Care",
      careFocus: "High blood pressure",
      reason: "Elevated blood pressure, lipid, or inflammatory markers detected — Cardiology or Preventive Care review recommended.",
    };
  }

  const cbcFlagged = extendedLabs.some(
    (x) => x.panel === "CBC & Inflammation" && x.status && x.status !== "Normal"
  );
  if (cbcFlagged) {
    return {
      specialty: "Internal Medicine",
      secondarySpecialty: "Hematology",
      careFocus: "All",
      reason: "Flagged CBC or inflammation marker(s) — Internal Medicine or Hematology review recommended.",
    };
  }

  return {
    specialty: "Internal Medicine",
    secondarySpecialty: "Registered Dietitian",
    careFocus: "All",
    reason: "Routine preventive check-in and ongoing metabolic wellness planning.",
  };
}

export interface FlaggedDeepDiveItem {
  key: string;
  label: string;
  panel: string;
  valueText: string;
  status: string;
  deepDive: MarkerClinicalDeepDive;
}

/**
 * Returns clinician-grade deep-dive briefings for every High / Low / Borderline / Critical
 * marker present on a report, ordered by urgency (Critical -> High/Low -> Borderline).
 */
export function getHighRiskDeepDiveInsights(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = []
): FlaggedDeepDiveItem[] {
  const rank = (status: string): number => {
    const s = status.toLowerCase();
    if (s === "critical") return 0;
    if (s === "high" || s === "elevated" || s === "abnormal") return 1;
    if (s === "low") return 2;
    if (s === "borderline") return 3;
    return 4;
  };

  const items: FlaggedDeepDiveItem[] = [];

  for (const meta of BIOMARKER_METADATA) {
    const val = biomarkers[meta.key];
    if (typeof val !== "number") continue;
    const status = classifyBiomarkerValue(meta.key, val);
    if (!isFlaggedStatus(status)) continue;
    const refText = `${meta.refLow}–${meta.refHigh} ${meta.unit}`;
    items.push({
      key: meta.key,
      label: meta.label,
      panel: "Core Metabolic",
      valueText: meta.unit === "%" ? `${val}%` : `${val} ${meta.unit}`,
      status,
      deepDive: getMarkerClinicalDeepDive({
        key: meta.key,
        label: meta.label,
        value: val,
        unit: meta.unit,
        refText,
        status,
      }),
    });
  }

  for (const ex of extendedLabs) {
    const status = ex.status || "Normal";
    if (!isFlaggedStatus(status)) continue;
    items.push({
      key: ex.key,
      label: ex.label,
      panel: ex.panel,
      valueText: `${ex.displayValue ?? ex.value}${ex.unit ? " " + ex.unit : ""}`,
      status,
      deepDive: getMarkerClinicalDeepDive({
        key: ex.key,
        label: ex.label,
        value: ex.value,
        displayValue: ex.displayValue,
        unit: ex.unit,
        refText: ex.refText,
        status,
      }),
    });
  }

  return items.sort((a, b) => rank(a.status) - rank(b.status));
}
