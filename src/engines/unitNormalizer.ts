import type { BiomarkerPanel } from "../types/mark2";

export const roundTo = (value: number, decimals = 2): number => {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
};

export interface NormalizationResult {
  biomarkers: BiomarkerPanel;
  conversionsApplied: string[];
}

export function normalizeUnitValue(
  field: keyof BiomarkerPanel,
  rawValue: number,
  rawUnit?: string
): { value: number; conversionNote?: string } {
  const unit = (rawUnit || "").trim().toLowerCase().replace(/\s+/g, "");

  if (field === "fasting_glucose_mg_dl" || field === "post_prandial_glucose_mg_dl") {
    if (unit === "mmol/l" || unit === "mmoll") {
      const converted = roundTo(rawValue * 18.0182, 1);
      const label = field === "fasting_glucose_mg_dl" ? "Fasting glucose" : "Post-prandial glucose";
      return {
        value: converted,
        conversionNote: `${label} converted from ${rawValue} mmol/L to ${converted} mg/dL (× 18.0182)`,
      };
    }
  }

  if (field === "triglycerides_mg_dl") {
    if (unit === "mmol/l" || unit === "mmoll") {
      const converted = roundTo(rawValue * 88.57, 1);
      return {
        value: converted,
        conversionNote: `Triglycerides converted from ${rawValue} mmol/L to ${converted} mg/dL (× 88.57)`,
      };
    }
  }

  if (field === "hdl_mg_dl" || field === "ldl_mg_dl") {
    if (unit === "mmol/l" || unit === "mmoll") {
      const converted = roundTo(rawValue * 38.67, 1);
      const label = field === "hdl_mg_dl" ? "HDL" : "LDL";
      return {
        value: converted,
        conversionNote: `${label} converted from ${rawValue} mmol/L to ${converted} mg/dL (× 38.67)`,
      };
    }
  }

  if (field === "waist_circumference_cm") {
    if (unit === "in" || unit === "inch" || unit === "inches" || unit === "\"") {
      const converted = roundTo(rawValue * 2.54, 1);
      return {
        value: converted,
        conversionNote: `Waist circumference converted from ${rawValue} in to ${converted} cm (× 2.54)`,
      };
    }
  }

  if (field === "hba1c_percent") {
    if (unit === "mmol/mol") {
      const converted = roundTo(rawValue * 0.09148 + 2.152, 2);
      return {
        value: converted,
        conversionNote: `HbA1c converted from ${rawValue} mmol/mol (IFCC) to ${converted}% (NGSP)`,
      };
    }
  }

  return { value: roundTo(rawValue, 2) };
}

export function convertWeightToKg(rawValue: number, rawUnit: string): { value: number; note?: string } {
  const unit = rawUnit.trim().toLowerCase();
  if (unit === "lb" || unit === "lbs" || unit === "pound" || unit === "pounds") {
    const kg = roundTo(rawValue * 0.45359237, 1);
    return { value: kg, note: `Weight converted from ${rawValue} lbs to ${kg} kg` };
  }
  return { value: roundTo(rawValue, 1) };
}

export function convertHeightToCm(rawValue: number, rawUnit: string): { value: number; note?: string } {
  const unit = rawUnit.trim().toLowerCase();
  if (unit === "in" || unit === "inch" || unit === "inches") {
    const cm = roundTo(rawValue * 2.54, 1);
    return { value: cm, note: `Height converted from ${rawValue} in to ${cm} cm` };
  }
  if (unit === "m" || unit === "meter" || unit === "meters") {
    const cm = roundTo(rawValue * 100, 1);
    return { value: cm, note: `Height converted from ${rawValue} m to ${cm} cm` };
  }
  return { value: roundTo(rawValue, 1) };
}

export function calculateBmiFromMetrics(heightCm: number | null, weightKg: number | null): number | null {
  if (!heightCm || !weightKg || heightCm < 50 || heightCm > 260 || weightKg < 20 || weightKg > 400) {
    return null;
  }
  const heightM = heightCm / 100;
  return roundTo(weightKg / (heightM * heightM), 1);
}

export interface BiomarkerMetadata {
  key: keyof BiomarkerPanel;
  label: string;
  unit: string;
  refLow: number;
  refHigh: number;
  borderlineHigh?: number;
  min: number;
  max: number;
  step: string;
}

export const BIOMARKER_METADATA: BiomarkerMetadata[] = [
  { key: "bmi_kg_m2", label: "BMI", unit: "kg/m²", refLow: 18.5, refHigh: 24.9, borderlineHigh: 29.9, min: 10, max: 80, step: "0.1" },
  { key: "waist_circumference_cm", label: "Waist circumference", unit: "cm", refLow: 60, refHigh: 94, borderlineHigh: 102, min: 40, max: 200, step: "0.1" },
  { key: "systolic_mmhg", label: "Systolic BP", unit: "mmHg", refLow: 90, refHigh: 119, borderlineHigh: 129, min: 40, max: 350, step: "1" },
  { key: "diastolic_mmhg", label: "Diastolic BP", unit: "mmHg", refLow: 60, refHigh: 79, borderlineHigh: 89, min: 20, max: 250, step: "1" },
  { key: "fasting_glucose_mg_dl", label: "Fasting glucose", unit: "mg/dL", refLow: 70, refHigh: 99, borderlineHigh: 125, min: 10, max: 1000, step: "0.1" },
  { key: "post_prandial_glucose_mg_dl", label: "Post-prandial glucose", unit: "mg/dL", refLow: 70, refHigh: 139, borderlineHigh: 199, min: 10, max: 1000, step: "0.1" },
  { key: "hba1c_percent", label: "HbA1c", unit: "%", refLow: 4.0, refHigh: 5.6, borderlineHigh: 6.4, min: 2, max: 25, step: "0.1" },
  { key: "triglycerides_mg_dl", label: "Triglycerides", unit: "mg/dL", refLow: 40, refHigh: 149, borderlineHigh: 199, min: 10, max: 5000, step: "1" },
  { key: "hdl_mg_dl", label: "HDL cholesterol", unit: "mg/dL", refLow: 40, refHigh: 100, min: 5, max: 200, step: "1" },
  { key: "ldl_mg_dl", label: "LDL cholesterol", unit: "mg/dL", refLow: 50, refHigh: 99, borderlineHigh: 159, min: 5, max: 500, step: "1" },
  { key: "sodium_mmol_l", label: "Sodium (serum)", unit: "mmol/L", refLow: 136, refHigh: 145, min: 90, max: 200, step: "0.1" },
  { key: "potassium_mmol_l", label: "Potassium (serum)", unit: "mmol/L", refLow: 3.5, refHigh: 5.1, min: 1, max: 12, step: "0.1" },
];

export type BiomarkerStatus = "Normal" | "Borderline" | "Elevated" | "Critical" | "Low";

export function classifyBiomarkerValue(
  key: keyof BiomarkerPanel,
  value: number
): BiomarkerStatus {
  if (key === "systolic_mmhg") {
    if (value >= 180) return "Critical";
    if (value >= 140) return "Elevated";
    if (value >= 120) return "Borderline";
    if (value < 90) return "Low";
    return "Normal";
  }
  if (key === "diastolic_mmhg") {
    if (value >= 120) return "Critical";
    if (value >= 90) return "Elevated";
    if (value >= 80) return "Borderline";
    if (value < 60) return "Low";
    return "Normal";
  }
  if (key === "fasting_glucose_mg_dl") {
    if (value >= 300 || value < 54) return "Critical";
    if (value >= 126) return "Elevated";
    if (value >= 100) return "Borderline";
    if (value < 70) return "Low";
    return "Normal";
  }
  if (key === "hba1c_percent") {
    if (value >= 10.0) return "Critical";
    if (value >= 6.5) return "Elevated";
    if (value >= 5.7) return "Borderline";
    return "Normal";
  }
  if (key === "hdl_mg_dl") {
    if (value < 40) return "Low";
    return "Normal";
  }
  const meta = BIOMARKER_METADATA.find((m) => m.key === key);
  if (!meta) return "Normal";
  if (value < meta.refLow) return "Low";
  if (meta.borderlineHigh !== undefined && value > meta.borderlineHigh) return "Elevated";
  if (value > meta.refHigh) return "Borderline";
  return "Normal";
}
