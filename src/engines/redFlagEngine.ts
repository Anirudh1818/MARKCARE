import type { BiomarkerPanel, EmergencyRegion, RedFlagAlert } from "../types/mark2";
import { EMERGENCY_REGIONS, US_EMERGENCY_AREAS } from "../types/mark2";

export function getUsAreaName(code?: string): string {
  const found = US_EMERGENCY_AREAS.find((a) => a.code === code);
  return found ? found.name : "United States — Nationwide (All Areas)";
}

export function getEmergencyDisplay(
  region: EmergencyRegion = "US",
  customNumber?: string,
  emergencyArea?: string
): {
  label: string;
  primaryNumber: string;
  displayText: string;
  guidanceUrl: string;
} {
  if (region === "CUSTOM") {
    const cleaned = (customNumber || "").trim() || "911";
    return {
      label: `Custom (${cleaned})`,
      primaryNumber: cleaned.replace(/[^0-9+*#]/g, "") || "911",
      displayText: `Emergency · Call ${cleaned}`,
      guidanceUrl: "https://www.911.gov/calling-911/",
    };
  }
  const base = EMERGENCY_REGIONS[region] ?? EMERGENCY_REGIONS.US;
  if (region === "US") {
    const areaName = getUsAreaName(emergencyArea);
    return {
      ...base,
      label: emergencyArea && emergencyArea !== "US-ALL" ? `${areaName} (US · 911)` : base.label,
    };
  }
  return base;
}

/**
 * Deterministic urgent red-flag triage engine.
 * Never diagnoses; surfaces immediate clinical/emergency evaluation prompts.
 */
export function detectRedFlags(
  biomarkers: BiomarkerPanel,
  region: EmergencyRegion = "US",
  customEmergencyNumber?: string
): RedFlagAlert[] {
  const alerts: RedFlagAlert[] = [];
  const emergency = getEmergencyDisplay(region, customEmergencyNumber);

  const sbp = biomarkers.systolic_mmhg;
  const dbp = biomarkers.diastolic_mmhg;

  if (typeof sbp === "number" && sbp >= 180) {
    alerts.push({
      biomarker: "systolic_mmhg",
      value: sbp,
      thresholdLabel: "≥ 180 mmHg (Hypertensive Crisis Range)",
      severity: "critical",
      message: `Systolic blood pressure (${sbp} mmHg) is in the hypertensive crisis warning range. If accompanied by chest pain, shortness of breath, numbness, weakness, vision change, or trouble speaking, call ${emergency.primaryNumber} immediately. Otherwise contact a clinician urgently.`,
    });
  }

  if (typeof dbp === "number" && dbp >= 120) {
    alerts.push({
      biomarker: "diastolic_mmhg",
      value: dbp,
      thresholdLabel: "≥ 120 mmHg (Hypertensive Crisis Range)",
      severity: "critical",
      message: `Diastolic blood pressure (${dbp} mmHg) is in the hypertensive crisis warning range. Seek immediate emergency care (${emergency.primaryNumber}) if symptomatic, or prompt urgent clinical evaluation.`,
    });
  }

  const fpg = biomarkers.fasting_glucose_mg_dl;
  if (typeof fpg === "number" && fpg >= 300) {
    alerts.push({
      biomarker: "fasting_glucose_mg_dl",
      value: fpg,
      thresholdLabel: "≥ 300 mg/dL (Severe Hyperglycemia Warning)",
      severity: "critical",
      message: `Fasting glucose (${fpg} mg/dL) meets the severe hyperglycemia threshold. Seek prompt urgent medical evaluation; call ${emergency.primaryNumber} if experiencing vomiting, confusion, fruity breath, or shortness of breath.`,
    });
  } else if (typeof fpg === "number" && fpg < 54) {
    alerts.push({
      biomarker: "fasting_glucose_mg_dl",
      value: fpg,
      thresholdLabel: "< 54 mg/dL (Clinically Significant Hypoglycemia)",
      severity: "critical",
      message: `Fasting glucose (${fpg} mg/dL) is severely low. If this is a current reading, follow urgent hypoglycemia safety guidance and call ${emergency.primaryNumber} for severe symptoms (confusion, inability to swallow, loss of consciousness).`,
    });
  }

  const a1c = biomarkers.hba1c_percent;
  if (typeof a1c === "number" && a1c >= 10.0) {
    alerts.push({
      biomarker: "hba1c_percent",
      value: a1c,
      thresholdLabel: "≥ 10.0% (Urgent Glycemic Review Warning)",
      severity: "urgent",
      message: `HbA1c (${a1c}%) is markedly elevated and warrants urgent clinician review for confirmation and individualized care planning. This is not an automated diagnosis.`,
    });
  }

  return alerts;
}
