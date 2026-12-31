import { CBC_AND_INFLAMMATION_KB } from "./kbPanels/cbcAndInflammation";
import { METABOLIC_AND_LIPID_KB, type KbStatusKey, type MarkerKbTemplate } from "./kbPanels/metabolicAndLipids";
import { RENAL_LIVER_THYROID_KB } from "./kbPanels/renalLiverThyroid";
import { VITAMINS_UROLOGY_ONCOLOGY_KB } from "./kbPanels/vitaminsUrologyOncology";

/**
 * Structured, evidence-based clinician-grade educational deep-dive returned for any biomarker.
 * Aligned with major clinical guidelines (AHA/ACC, ADA, ATA, KDIGO, ASH, USPSTF, ACG, AUA, NIH MedlinePlus).
 */
export interface MarkerClinicalDeepDive {
  /** What this marker is biologically, where it originates, and its physiological function */
  biologicalRole: string;
  /** Plain-English interpretation of THIS exact status (High / Low / Borderline / Critical / Normal) */
  statusMeaning: string;
  /** 4–6 concrete clinical & lifestyle causes doctors evaluate when this marker is out of range */
  commonCauses: string[];
  /** Related biomarkers, exams, and symptoms a clinician checks alongside this marker */
  whatDoctorsCheckNext: string[];
  /** Concrete, evidence-based nutrition, hydration, exercise, lifestyle, and medical follow-up steps */
  howToImproveSafely: string[];
  /** Specific red-flag symptoms indicating prompt medical evaluation (or 911 for emergencies) */
  warningSignsToWatch: string[];
  /** Typical clinician follow-up & retesting timeframe (e.g., "4–8 weeks", "3 months") */
  typicalRetestWindow: string;
  /** Matching real clinical guideline or reference source */
  clinicalSource: string;
}

export const BIOMARKER_CLINICAL_KB: Record<string, MarkerKbTemplate> = {
  ...METABOLIC_AND_LIPID_KB,
  ...CBC_AND_INFLAMMATION_KB,
  ...RENAL_LIVER_THYROID_KB,
  ...VITAMINS_UROLOGY_ONCOLOGY_KB,
};

export function normalizeStatusKey(status?: string): KbStatusKey {
  const s = (status || "normal").trim().toLowerCase();
  if (s === "critical") return "critical";
  if (s === "low") return "low";
  if (s === "borderline") return "borderline";
  if (s === "high" || s === "elevated" || s === "abnormal") return "high";
  return "normal";
}

function formatMeasured(value?: number, displayValue?: string, unit?: string): string {
  if (displayValue) return unit && !displayValue.includes(unit) ? `${displayValue} ${unit}` : displayValue;
  if (value === undefined || !Number.isFinite(value)) return "your recorded value";
  const numStr = Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, "");
  if (!unit) return numStr;
  return unit === "%" ? `${numStr}%` : `${numStr} ${unit}`;
}

function interpolate(template: string, valStr: string, refStr: string): string {
  return template.replace(/\{val\}/g, valStr).replace(/\{ref\}/g, refStr);
}

function ensureAtLeastFourCauses(causes: string[] | undefined, fallbackCauses: string[]): string[] {
  const merged = [...(causes ?? [])];
  for (const fc of fallbackCauses) {
    if (merged.length >= 4) break;
    if (!merged.includes(fc)) merged.push(fc);
  }
  return merged.slice(0, 6);
}

function buildFallbackDeepDive(
  label: string,
  valStr: string,
  refStr: string,
  statusKey: KbStatusKey
): MarkerClinicalDeepDive {
  const statusMeaning =
    statusKey === "critical"
      ? `${label} (${valStr}) is flagged in a critical/markedly abnormal range relative to ${refStr}. Prompt evaluation with a licensed healthcare provider is strongly recommended.`
      : statusKey === "high"
      ? `${label} (${valStr}) is above the listed reference range (${refStr}). Single out-of-range lab values are often influenced by temporary factors, hydration, or assay differences—review in context with related panel markers.`
      : statusKey === "low"
      ? `${label} (${valStr}) is below the listed reference range (${refStr}). Discuss whether repeat testing or paired follow-up labs are helpful with your clinician.`
      : statusKey === "borderline"
      ? `${label} (${valStr}) sits near the edge of ${refStr}. Tracking trends over time helps clarify whether this represents normal variation or an early shift.`
      : `${label} (${valStr}) falls within the listed reference range (${refStr}). Continue routine preventive follow-up as recommended by your care team.`;

  return {
    biologicalRole: `${label} is a clinical laboratory measurement listed on your report. Compare its numeric or qualitative result directly against the performing lab's specific reference range (${refStr}) and surrounding panel context.`,
    statusMeaning,
    commonCauses: [
      "Normal day-to-day biological or fasting/hydration variation",
      "Recent acute illness, physical exertion, or stress before the blood draw",
      "Medications or over-the-counter supplements affecting assay levels",
      "Underlying organ-system or metabolic changes evaluated alongside paired labs",
    ],
    whatDoctorsCheckNext: [
      "Comparison with your original lab printout and prior historical results",
      "Related markers in the same clinical panel",
      "Personal medical history, current symptoms, and medication list",
    ],
    howToImproveSafely: [
      "Verify the exact extracted value and units against your original lab report",
      "Repeat testing under standardized fasting/hydration conditions if advised",
      "Avoid starting supplements or changing medications without clinician input",
      "Support baseline health with whole-food nutrition, sleep, hydration, and regular movement",
    ],
    warningSignsToWatch: [
      "New severe symptoms (chest pain, difficulty breathing, confusion, or fainting) — call 911 immediately",
      "Persistent fever, unexplained weight loss, or rapidly worsening fatigue",
    ],
    typicalRetestWindow: statusKey === "normal" ? "Routine annual physical or as advised" : "4–8 weeks (or sooner if symptomatic)",
    clinicalSource: "NIH MedlinePlus Lab Test Directory",
  };
}

export function getMarkerClinicalDeepDive(params: {
  key: string;
  label: string;
  value?: number;
  displayValue?: string;
  unit?: string;
  refText?: string;
  status?: string;
}): MarkerClinicalDeepDive {
  const { key, label, value, displayValue, unit, refText, status } = params;
  const statusKey = normalizeStatusKey(status);
  const valStr = formatMeasured(value, displayValue, unit);
  const refStr = refText || "the standard adult reference range";

  const entry = BIOMARKER_CLINICAL_KB[key];
  if (!entry) {
    return buildFallbackDeepDive(label, valStr, refStr, statusKey);
  }

  let statusTemplate = entry.normalMeaning;
  if (statusKey === "critical") {
    statusTemplate = entry.criticalMeaning ?? entry.highMeaning;
  } else if (statusKey === "high") {
    statusTemplate = entry.highMeaning;
  } else if (statusKey === "low") {
    statusTemplate = entry.lowMeaning ?? entry.highMeaning;
  } else if (statusKey === "borderline") {
    statusTemplate = entry.borderlineMeaning ?? entry.highMeaning;
  }

  const defaultCauses = [
    "Temporary biological, fasting, or hydration variation before testing",
    "Recent acute illness, stress, or intense exercise",
    "Medication or supplement effects",
    "Lab assay or specimen-handling differences",
  ];

  const chosenCauses =
    statusKey === "low"
      ? ensureAtLeastFourCauses(entry.causesLow, defaultCauses)
      : ensureAtLeastFourCauses(entry.causesHigh, defaultCauses);

  return {
    biologicalRole: entry.biologicalRole,
    statusMeaning: interpolate(statusTemplate, valStr, refStr),
    commonCauses: chosenCauses,
    whatDoctorsCheckNext: entry.whatDoctorsCheckNext,
    howToImproveSafely: entry.howToImproveSafely,
    warningSignsToWatch: entry.warningSignsToWatch,
    typicalRetestWindow: entry.typicalRetestWindow,
    clinicalSource: entry.clinicalSource,
  };
}

export function isFlaggedStatus(status?: string): boolean {
  const k = normalizeStatusKey(status);
  return k !== "normal";
}
