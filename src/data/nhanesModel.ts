/**
 * Real preserved L2-regularized logistic regression artifact migrated verbatim
 * from Mark2-V11/dist/data/nhanes-model.json (NHANES 2017–2018 train -> Aug 2021–Aug 2023 holdout).
 */
export interface NhanesModelArtifact {
  modelVersion: string;
  endpoint: string;
  trainingCycle: string;
  holdoutCycle: string;
  features: Array<{ key: "age" | "bmi" | "waist"; source: string; label: string; unit: string }>;
  parameters: {
    mean: [number, number, number];
    scale: [number, number, number];
    coef: [number, number, number];
    intercept: number;
  };
  trainFeatureRange: {
    RIDAGEYR: { min: number; max: number };
    BMXBMI: { min: number; max: number };
    BMXWAIST: { min: number; max: number };
  };
}

export const NHANES_BASELINE_MODEL: NhanesModelArtifact = {
  modelVersion: "mark2-nhanes-lab-baseline-v1",
  endpoint: "Measured HbA1c ≥ 5.7% on the same survey cycle (cross-sectional)",
  trainingCycle: "2017–2018",
  holdoutCycle: "Aug 2021–Aug 2023",
  features: [
    { key: "age", source: "RIDAGEYR", label: "Age", unit: "years" },
    { key: "bmi", source: "BMXBMI", label: "Measured BMI", unit: "kg/m²" },
    { key: "waist", source: "BMXWAIST", label: "Measured waist circumference", unit: "cm" },
  ],
  parameters: {
    mean: [49.38328792007266, 29.892892824704813, 100.81021798365123],
    scale: [16.299138030671955, 7.23298572851579, 17.181295673616585],
    coef: [0.968435668806344, 0.26605736306929584, 0.30026155752640876],
    intercept: -0.3166502299429797,
  },
  trainFeatureRange: {
    RIDAGEYR: { min: 20.0, max: 79.0 },
    BMXBMI: { min: 14.8, max: 67.7 },
    BMXWAIST: { min: 57.9, max: 169.5 },
  },
};
