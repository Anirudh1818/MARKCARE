import type {
  BiomarkerPanel,
  CrossPanelAdvisory,
  ExtendedLabObservation,
} from "../types/mark2";

/**
 * Race-free CKD-EPI 2021 eGFR equation (mL/min/1.73m²).
 * Requires Serum Creatinine (mg/dL) and adult Age (years). Defaults to Female/Male factor when sex is known.
 */
export function calculateCkdEpi2021Egfr(
  creatinineMgDl: number,
  ageYears: number,
  sex: "Male" | "Female" = "Male"
): number | null {
  if (
    !Number.isFinite(creatinineMgDl) ||
    creatinineMgDl <= 0.1 ||
    !Number.isFinite(ageYears) ||
    ageYears < 18 ||
    ageYears > 120
  ) {
    return null;
  }
  const kappa = sex === "Female" ? 0.7 : 0.9;
  const alpha = sex === "Female" ? -0.241 : -0.302;
  const sexFactor = sex === "Female" ? 1.012 : 1.0;
  const ratio = creatinineMgDl / kappa;
  const egfr =
    142 *
    Math.pow(Math.min(ratio, 1), alpha) *
    Math.pow(Math.max(ratio, 1), -1.2) *
    Math.pow(0.9938, ageYears) *
    sexFactor;
  return Math.round(egfr * 10) / 10;
}

/**
 * ADA Estimated Average Glucose (eAG) from HbA1c (%): 28.7 × HbA1c − 46.7
 */
export function calculateEagFromA1c(hba1cPct: number): number | null {
  if (!Number.isFinite(hba1cPct) || hba1cPct < 3 || hba1cPct > 20) return null;
  return Math.round((28.7 * hba1cPct - 46.7) * 10) / 10;
}

function getExtValue(labs: ExtendedLabObservation[], key: string): number | null {
  const found = labs.find((l) => l.key === key && l.valueType !== "qualitative");
  return found ? found.value : null;
}

function getExtText(labs: ExtendedLabObservation[], key: string): string | null {
  const found = labs.find((l) => l.key === key);
  return found ? (found.displayValue ?? String(found.value)) : null;
}

/**
 * Generates cross-panel metabolic, renal/uric-acid, thyroid, micronutrient & liver
 * clinical context cards bridging extended lab panels directly into Mark2's 3 pillars.
 */
export function buildCrossPanelAdvisories(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = []
): CrossPanelAdvisory[] {
  const advisories: CrossPanelAdvisory[] = [];

  // 1. Cardiometabolic Lipid & Inflammation Synergy
  const tc = getExtValue(extendedLabs, "total_cholesterol_mg_dl");
  const ldl = biomarkers.ldl_mg_dl;
  const tg = biomarkers.triglycerides_mg_dl;
  const hsCrp = getExtValue(extendedLabs, "hs_crp_mg_l");
  const lipidTriggers: string[] = [];
  if (tc !== null && tc >= 200) lipidTriggers.push(`Total Cholesterol ${tc} mg/dL`);
  if (typeof ldl === "number" && ldl >= 130) lipidTriggers.push(`LDL ${ldl} mg/dL`);
  if (typeof tg === "number" && tg >= 150) lipidTriggers.push(`Triglycerides ${tg} mg/dL`);
  if (hsCrp !== null && hsCrp > 3.0) lipidTriggers.push(`hs-CRP ${hsCrp} mg/L (high inflammation band)`);

  if (lipidTriggers.length > 0) {
    advisories.push({
      id: "adv-cardiometabolic",
      category: "cardiometabolic",
      severity: hsCrp !== null && hsCrp > 3.0 ? "warning" : "info",
      title: "Cardiometabolic Heart & Inflammation Insight",
      summary: `Elevated lipid/inflammation marker(s) detected: ${lipidTriggers.join(", ")}. Addressing heart health alongside your core metabolic plan is recommended.`,
      triggeredBy: lipidTriggers,
      nutritionNotes: [
        "Emphasize soluble fiber (oats, lentils, black beans, chickpeas, apples).",
        "Favor unsaturated fats (olive oil, avocado, almonds) and omega-3s (salmon) while limiting saturated fats and refined sugars.",
      ],
      clinicianNote: "Discuss lipid targets and inflammatory markers with your primary care clinician or cardiologist.",
    });
  }

  // 2. Kidney, Uric Acid & Stone-Prevention Safety Advisory
  const uric = getExtValue(extendedLabs, "uric_acid_mg_dl");
  const egfr = getExtValue(extendedLabs, "egfr_ml_min");
  const creat = getExtValue(extendedLabs, "creatinine_mg_dl");
  const urineProt = getExtText(extendedLabs, "urine_protein");
  const urineCryst = getExtText(extendedLabs, "urine_crystals");
  const potas = biomarkers.potassium_mmol_l;

  const renalTriggers: string[] = [];
  const stoneRisk = (uric !== null && uric > 7.0) || (urineCryst !== null && !/^(nil|negative|absent|none)$/i.test(urineCryst));
  const kidneyRisk =
    (egfr !== null && egfr < 60) ||
    (creat !== null && creat > 1.27) ||
    (typeof potas === "number" && potas > 5.1) ||
    (urineProt !== null && /trace|present|positive|1\+|2\+|3\+|4\+/i.test(urineProt));

  if (uric !== null && uric > 7.0) renalTriggers.push(`Uric Acid ${uric} mg/dL`);
  if (urineCryst && !/^(nil|negative|absent|none)$/i.test(urineCryst)) renalTriggers.push(`Urine Crystals (${urineCryst})`);
  if (urineProt && /trace|present|positive|1\+|2\+|3\+|4\+/i.test(urineProt)) renalTriggers.push(`Urine Protein/Albumin (${urineProt})`);
  if (creat !== null && creat > 1.27) renalTriggers.push(`Creatinine ${creat} mg/dL`);
  if (egfr !== null && egfr < 60) renalTriggers.push(`eGFR ${egfr} mL/min/1.73m²`);
  if (typeof potas === "number" && potas > 5.1) renalTriggers.push(`Potassium ${potas} mmol/L`);

  if (stoneRisk || kidneyRisk) {
    const notes: string[] = [];
    if (stoneRisk) {
      notes.push("Discuss generous hydration (typically 2–3 L/day unless fluid-restricted by a doctor).");
      notes.push("Moderate high-purine/high-oxalate triggers (excess spinach, organ meats, sugary/carbonated drinks, excess salt) and emphasize fiber & citrate-rich foods (lemon, oats, balanced fruits).");
    }
    if (kidneyRisk) {
      notes.push("Because eGFR, creatinine, potassium, or urine protein is flagged, potassium/sodium/protein limits need medical supervision — consider checking the 'complex restrictions' box in Nutrition Plan if diagnosed with kidney disease.");
    }
    advisories.push({
      id: "adv-renal-uric",
      category: "renal_uric",
      severity: kidneyRisk ? "urgent" : "warning",
      title: kidneyRisk
        ? "Renal & Kidney Safety Review Notice"
        : "Uric Acid & Stone-Prevention Nutrition Advisory",
      summary: `Flagged renal/urology marker(s): ${renalTriggers.join(", ")}.`,
      triggeredBy: renalTriggers,
      nutritionNotes: notes,
      clinicianNote: "Review hydration, sodium, potassium, and protein goals with a clinician, urologist, or renal dietitian.",
    });
  }

  // 3. Thyroid & Metabolic Context
  const tsh = getExtValue(extendedLabs, "tsh_miu_l");
  if (tsh !== null && (tsh < 0.4 || tsh > 4.5)) {
    advisories.push({
      id: "adv-thyroid",
      category: "thyroid",
      severity: "warning",
      title: "Thyroid-Metabolic Link Note",
      summary: `TSH (${tsh} mIU/L) is outside the standard adult reference range (0.40–4.50 mIU/L). Thyroid hormones directly influence weight, cholesterol, heart rate, and blood pressure.`,
      triggeredBy: [`TSH ${tsh} mIU/L`],
      nutritionNotes: [
        "Avoid self-prescribing high-dose iodine or kelp supplements; pair lifestyle/nutrition changes with clinician thyroid follow-up.",
      ],
      clinicianNote: "Discuss repeat TSH / Free T4 testing and metabolic overlap with your healthcare provider.",
    });
  }

  // 4. Micronutrient Gap Awareness (Vitamin D / B12)
  const vitD = getExtValue(extendedLabs, "vitamin_d_ng_ml");
  const vitB12 = getExtValue(extendedLabs, "vitamin_b12_pg_ml");
  const microTriggers: string[] = [];
  const microNotes: string[] = [];
  if (vitD !== null && vitD < 30) {
    microTriggers.push(`Vitamin D ${vitD} ng/mL (${vitD < 20 ? "Deficient" : "Insufficient"})`);
    microNotes.push("Discuss clinician-guided Vitamin D evaluation/supplementation and fortified food options.");
  }
  if (vitB12 !== null && vitB12 < 250) {
    microTriggers.push(`Vitamin B12 ${vitB12} pg/mL (${vitB12 < 200 ? "Low" : "Low-borderline"})`);
    microNotes.push("Especially important if selecting Vegetarian or Vegan plans — discuss B12-fortified foods or clinician-guided supplementation.");
  }
  if (microTriggers.length > 0) {
    advisories.push({
      id: "adv-micronutrient",
      category: "micronutrient",
      severity: (vitD !== null && vitD < 20) || (vitB12 !== null && vitB12 < 200) ? "warning" : "info",
      title: "Micronutrient Gap Note (Vitamins)",
      summary: `Below-optimal vitamin level(s) detected: ${microTriggers.join(", ")}.`,
      triggeredBy: microTriggers,
      nutritionNotes: microNotes,
      clinicianNote: "Confirm dosing and follow-up timing with your clinician before starting high-dose supplements.",
    });
  }

  // 5. Metabolic Liver Context
  const ast = getExtValue(extendedLabs, "ast_u_l");
  const alt = getExtValue(extendedLabs, "alt_u_l");
  const alp = getExtValue(extendedLabs, "alp_u_l");
  const ggt = getExtValue(extendedLabs, "ggt_u_l");
  const liverTriggers: string[] = [];
  if (ast !== null && ast > 40) liverTriggers.push(`AST ${ast} U/L`);
  if (alt !== null && alt > 44) liverTriggers.push(`ALT ${alt} U/L`);
  if (alp !== null && alp > 121) liverTriggers.push(`ALP ${alp} U/L`);
  if (ggt !== null && ggt > 65) liverTriggers.push(`GGT ${ggt} U/L`);
  if (liverTriggers.length > 0) {
    advisories.push({
      id: "adv-liver",
      category: "liver",
      severity: "warning",
      title: "Metabolic Liver Context Note",
      summary: `Elevated liver enzyme(s) detected: ${liverTriggers.join(", ")}. Elevated liver enzymes alongside high triglycerides or BMI often warrant metabolic liver review.`,
      triggeredBy: liverTriggers,
      nutritionNotes: [
        "Limit alcohol, sugary beverages, and ultra-processed refined carbs; emphasize vegetables and high-fiber whole foods.",
      ],
      clinicianNote: "Discuss repeat liver panel or metabolic liver (MASLD) evaluation with your clinician.",
    });
  }

  return advisories;
}
