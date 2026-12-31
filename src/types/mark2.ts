export type WorkspaceRoute =
  | "overview"
  | "profile"
  | "reports"
  | "nutrition"
  | "doctors"
  | "messages"
  | "assistant"
  | "clinician";

export type HealthFocus =
  | "Obesity & weight care"
  | "High blood pressure"
  | "Blood sugar & metabolic health";

export type DietPlanId =
  | "plan_obesity_weight_care"
  | "plan_high_blood_pressure"
  | "plan_blood_sugar_metabolic";

export type FoodPreference = "All foods" | "Vegetarian" | "Vegan" | "Pescatarian";

export type AllergenTag =
  | "milk"
  | "egg"
  | "wheat"
  | "soy"
  | "fish"
  | "tree nuts"
  | "peanuts"
  | "sesame"
  | "shellfish";

export type EmergencyRegion = "IN" | "US" | "UK" | "EU" | "CUSTOM";

export type ThemeMode = "light" | "dark" | "system";

export type RiskTier = "low" | "moderate" | "elevated" | "insufficient_data";

export interface PatientProfile {
  displayName: string;
  ageYears: number | null;
  biologicalSex?: "Male" | "Female";
  isAdult20PlusConfirmed: boolean;
  heightCm: number | null;
  weightKg: number | null;
  defaultFoodPreference: FoodPreference;
  defaultExcludedAllergens: AllergenTag[];
  emergencyRegion: EmergencyRegion;
  emergencyArea?: string;
  customEmergencyNumber?: string;
  themeMode: ThemeMode;
}

export interface BiomarkerPanel {
  bmi_kg_m2?: number;
  waist_circumference_cm?: number;
  systolic_mmhg?: number;
  diastolic_mmhg?: number;
  fasting_glucose_mg_dl?: number;
  post_prandial_glucose_mg_dl?: number;
  hba1c_percent?: number;
  triglycerides_mg_dl?: number;
  hdl_mg_dl?: number;
  ldl_mg_dl?: number;
  sodium_mmol_l?: number;
  potassium_mmol_l?: number;
}

export interface ReferenceComparison {
  low: number;
  high: number;
  unit: string;
  status: "below" | "within" | "above";
}

export interface ExtendedLabObservation {
  key: string;
  label: string;
  panel: string;
  value: number;
  displayValue?: string;
  valueType?: "numeric" | "qualitative";
  unit: string;
  observedUnit?: string;
  page?: number;
  reference?: ReferenceComparison | null;
  refText?: string;
  status?: "Normal" | "Borderline" | "Abnormal" | "Low" | "High" | "Critical";
  sourceLine?: string;
  isCalculated?: boolean;
}

export interface CrossPanelAdvisory {
  id: string;
  category: "cardiometabolic" | "renal_uric" | "thyroid" | "micronutrient" | "liver";
  severity: "info" | "warning" | "urgent";
  title: string;
  summary: string;
  triggeredBy: string[];
  nutritionNotes: string[];
  clinicianNote: string;
}

export interface DetailedReportExplanation {
  reportTypeLabel: string;
  totalDetectedMarkers: number;
  normalCount: number;
  flaggedCount: number;
  executiveOverview: string;
  patternInsights: Array<{ title: string; detail: string; tone: "ok" | "watch" | "urgent" }>;
  highRiskDeepAnalysis?: {
    correlations: string[];
    priorityRoadmap: string[];
  };
  looksGood: string[];
  needsAttention: string[];
  clinicianQuestions: string[];
  boundaryNote: string;
}

export interface TriggeredCondition {
  healthFocus: HealthFocus;
  dietPlanId: DietPlanId;
  matchedRules: string[];
  severityScore: number;
}

export interface RedFlagAlert {
  biomarker: keyof BiomarkerPanel;
  value: number;
  thresholdLabel: string;
  message: string;
  severity: "urgent" | "critical";
}

export interface NhanesContribution {
  label: string;
  unit: string;
  input: number;
  logOddsContribution: number;
}

export interface NhanesInferenceResult {
  modelVersion: string;
  endpoint: string;
  trainingCycle: string;
  holdoutCycle: string;
  probability: number;
  logit: number;
  intercept: number;
  outOfRangeWarnings: string[];
  contributions: NhanesContribution[];
  note: string;
}

export interface MlRiskSummary {
  obesityRiskTier: RiskTier;
  hypertensionRiskTier: RiskTier;
  metabolicGlucoseRiskTier: RiskTier;
  confidenceNote: string;
  modelVersion: string;
  nhanesInference?: NhanesInferenceResult | null;
  explanations: string[];
}

export interface ReviewedReport {
  id: string;
  title: string;
  sourceFileName: string;
  sourceType: "pdf" | "json" | "txt" | "csv" | "manual" | "sample" | "image";
  uploadedAtIso: string;
  reviewedAtIso: string;
  status: "draft_extracted" | "reviewed";
  rawExtractedTextPreview?: string;
  biomarkers: BiomarkerPanel;
  extendedLabs?: ExtendedLabObservation[];
  detectedAgeYears?: number;
  detectedSex?: "Male" | "Female";
  piiRedacted?: boolean;
  crossPanelAdvisories?: CrossPanelAdvisory[];
  detailedExplanation?: DetailedReportExplanation;
  unitConversionsApplied: string[];
  mlRiskSummary: MlRiskSummary;
  triggeredConditions: TriggeredCondition[];
  primaryHealthFocus: HealthFocus;
  redFlags: RedFlagAlert[];
  patientNotes?: string;
  clinicianReviewNotes?: string;
}

export type FoodGroup = "grain" | "protein" | "fruit" | "vegetable" | "fat" | "starch";
export type DietClass = "plant" | "dairy" | "egg" | "fish" | "shellfish" | "meat";
export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

export interface FoodCatalogItem {
  id: string;
  fdcId?: number;
  name: string;
  group: FoodGroup;
  dietClass: DietClass;
  defaultPricePer100gUsd: number;
  customPricePer100gUsd?: number;
  allergens: AllergenTag[];
  dietaryTags: {
    vegetarian: boolean;
    vegan: boolean;
    pescatarian: boolean;
  };
  mealSlots: MealSlot[];
  isExtendedStaple?: boolean;
  usdaSourceUrl?: string;
  nutritionPer100g: {
    kcal: number;
    proteinG: number;
    fiberG: number;
    carbsG: number;
    sugarsG: number | null;
    addedSugarsG: number | null;
    fatG: number;
    satFatG: number;
    sodiumMg: number;
    potassiumMg: number | null;
    glycemicLoad: "low" | "medium" | "high";
  };
}

export interface NutritionPreferences {
  selectedReportId: string | null;
  foodPreference: FoodPreference;
  days: 1 | 3 | 5 | 7;
  dailyBudgetUsd: number;
  excludedAllergens: AllergenTag[];
  excludedFoodIds: string[];
  includeExtendedStaples: boolean;
  hasComplexRestrictions: boolean;
  confirmsAdult20Plus: boolean;
  exploringGeneralMealIdeas: boolean;
}

export interface PlannedFoodPortion {
  foodId: string;
  name: string;
  grams: number;
  pricePer100gUsd: number;
  portionCostUsd: number;
  kcal: number;
  proteinG: number;
  fiberG: number;
  carbsG: number;
  sodiumMg: number;
  potassiumMg: number | null;
  satFatG: number;
  allergens: AllergenTag[];
  why: string;
}

export interface PlannedMeal {
  slot: MealSlot;
  templateId: string;
  name: string;
  note: string;
  foods: PlannedFoodPortion[];
  totalCostUsd: number;
  totalKcal: number;
  totalProteinG: number;
  totalFiberG: number;
  totalCarbsG: number;
  totalSodiumMg: number;
  totalPotassiumMg: number;
  totalSatFatG: number;
}

export interface PlannedDay {
  day: number;
  meals: PlannedMeal[];
  totalCostUsd: number;
  totalKcal: number;
  totalProteinG: number;
  totalFiberG: number;
  totalCarbsG: number;
  totalSodiumMg: number;
  totalPotassiumMg: number;
  totalSatFatG: number;
}

export interface NutritionChart {
  id: string;
  createdAtIso: string;
  reportId: string | null;
  reportTitle: string;
  primaryHealthFocus: HealthFocus;
  triggeredConditions: TriggeredCondition[];
  foodPreference: FoodPreference;
  excludedAllergens: AllergenTag[];
  excludedFoodIds: string[];
  daysRequested: 1 | 3 | 5 | 7;
  dailyBudgetUsd: number;
  days: PlannedDay[];
  averageDailyCostUsd: number;
  minimumFeasibleDailyCostUsd: number;
  diabetesReviewWarning: boolean;
  clinicianWarningMessages: string[];
  dietaryRationale: string[];
  limitSuggestions: Array<{ item: string; reason: string }>;
  verifiedZeroViolations: boolean;
  sourceUrls: string[];
}

export interface NutritionPlanResult {
  kind: "menu" | "paused" | "infeasible";
  chart?: NutritionChart;
  message: string;
  minimumFeasibleDailyCostUsd?: number;
  blockingReasons?: string[];
  relaxedSuggestions?: string[];
}

export interface ClinicianListing {
  id: string;
  name: string;
  credential: string;
  specialty: string;
  careFocuses: HealthFocus[];
  consultationMode: "Telehealth" | "In-person" | "Both";
  city: string;
  state: string;
  zip?: string;
  address?: string;
  phone?: string;
  region: string;
  npi?: string;
  bio: string;
  isPrototypeListing: boolean;
  isRegistrySnapshot?: boolean;
  isRegisteredDoctor?: boolean;
  doctorUid?: string;
  doctorEmail?: string;
  sourceUrl?: string;
}

export interface AccessPermission {
  id: string;
  clinicianId: string;
  clinicianName: string;
  specialty: string;
  grantedReportIds: string[];
  includeActiveNutritionChart: boolean;
  grantedAtIso: string;
  status: "active" | "revoked";
}

export interface LocalMessage {
  id: string;
  clinicianId: string;
  sender: "patient" | "clinician_note";
  text: string;
  createdAtIso: string;
}

export interface CareMessage {
  id: string;
  grantId: string;
  clinicianId: string;
  senderRole: "patient" | "doctor";
  senderName: string;
  text: string;
  createdAt: string;
}

export interface AssistantCitation {
  label: string;
  kind: "report" | "nutrition" | "risk" | "evidence";
  url?: string;
}

export interface AssistantActionButton {
  label: string;
  kind: "navigate" | "download_diet_pdf" | "download_report_pdf" | "open_doctors" | "toggle_theme";
  target?: string;
  payload?: Record<string, string>;
}

export interface AssistantDietPreview {
  chartId: string;
  title: string;
  days: number;
  dailyCost: string;
  totalCost: string;
  dietType: string;
  avgFiberG: number;
  avgProteinG: number;
  avgSodiumMg: number;
  allergensExcluded: string[];
  sampleDays: Array<{ day: number; meals: string[] }>;
}

export interface AssistantDoctorCard {
  name: string;
  specialty: string;
  cityState: string;
  distanceLabel?: string;
  telehealth: boolean;
  acceptingNew?: boolean;
}

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: AssistantCitation[];
  kind?: "normal" | "safety_refusal" | "urgent" | "guidance";
  createdAtIso: string;
  suggestedActions?: Array<{ label: string; route: WorkspaceRoute }>;
  actionButtons?: AssistantActionButton[];
  dietPlanPreview?: AssistantDietPreview;
  doctorCards?: AssistantDoctorCard[];
  isEmergency?: boolean;
}

export interface WorkspaceState {
  schemaVersion: number;
  profile: PatientProfile;
  reports: ReviewedReport[];
  activeReportId: string | null;
  nutritionPreferences: NutritionPreferences;
  customFoodPrices: Record<string, number>;
  activeNutritionChart: NutritionChart | null;
  savedNutritionCharts: NutritionChart[];
  accessPermissions: AccessPermission[];
  localMessages: LocalMessage[];
  careMessages: CareMessage[];
  assistantMessages: AssistantMessage[];
  lastUpdatedIso: string;
}

export const ALL_ALLERGEN_TAGS: readonly AllergenTag[] = [
  "milk",
  "egg",
  "wheat",
  "soy",
  "fish",
  "tree nuts",
  "peanuts",
  "sesame",
  "shellfish",
] as const;

export const ALL_HEALTH_FOCUSES: readonly HealthFocus[] = [
  "Obesity & weight care",
  "High blood pressure",
  "Blood sugar & metabolic health",
] as const;

export const ALL_FOOD_PREFERENCES: readonly FoodPreference[] = [
  "All foods",
  "Vegetarian",
  "Vegan",
  "Pescatarian",
] as const;

export const EMERGENCY_REGIONS: Record<
  Exclude<EmergencyRegion, "CUSTOM">,
  { label: string; primaryNumber: string; displayText: string; guidanceUrl: string }
> = {
  US: {
    label: "United States — Nationwide (911)",
    primaryNumber: "911",
    displayText: "Emergency · Call 911",
    guidanceUrl: "https://www.911.gov/calling-911/",
  },
  IN: {
    label: "India (112 / 108)",
    primaryNumber: "112",
    displayText: "Emergency · Call 112 / 108",
    guidanceUrl: "https://112.gov.in/",
  },
  UK: {
    label: "United Kingdom (999)",
    primaryNumber: "999",
    displayText: "Emergency · Call 999",
    guidanceUrl: "https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/",
  },
  EU: {
    label: "European Union (112)",
    primaryNumber: "112",
    displayText: "Emergency · Call 112",
    guidanceUrl: "https://digital-strategy.ec.europa.eu/en/policies/112",
  },
};

export interface UsEmergencyArea {
  code: string;
  name: string;
  kind: "nationwide" | "state" | "district" | "territory";
}

export const US_EMERGENCY_AREAS: readonly UsEmergencyArea[] = [
  { code: "US-ALL", name: "United States — Nationwide (All Areas)", kind: "nationwide" },
  { code: "AL", name: "Alabama", kind: "state" },
  { code: "AK", name: "Alaska", kind: "state" },
  { code: "AZ", name: "Arizona", kind: "state" },
  { code: "AR", name: "Arkansas", kind: "state" },
  { code: "CA", name: "California", kind: "state" },
  { code: "CO", name: "Colorado", kind: "state" },
  { code: "CT", name: "Connecticut", kind: "state" },
  { code: "DE", name: "Delaware", kind: "state" },
  { code: "DC", name: "Washington, D.C.", kind: "district" },
  { code: "FL", name: "Florida", kind: "state" },
  { code: "GA", name: "Georgia", kind: "state" },
  { code: "HI", name: "Hawaii", kind: "state" },
  { code: "ID", name: "Idaho", kind: "state" },
  { code: "IL", name: "Illinois", kind: "state" },
  { code: "IN", name: "Indiana", kind: "state" },
  { code: "IA", name: "Iowa", kind: "state" },
  { code: "KS", name: "Kansas", kind: "state" },
  { code: "KY", name: "Kentucky", kind: "state" },
  { code: "LA", name: "Louisiana", kind: "state" },
  { code: "ME", name: "Maine", kind: "state" },
  { code: "MD", name: "Maryland", kind: "state" },
  { code: "MA", name: "Massachusetts", kind: "state" },
  { code: "MI", name: "Michigan", kind: "state" },
  { code: "MN", name: "Minnesota", kind: "state" },
  { code: "MS", name: "Mississippi", kind: "state" },
  { code: "MO", name: "Missouri", kind: "state" },
  { code: "MT", name: "Montana", kind: "state" },
  { code: "NE", name: "Nebraska", kind: "state" },
  { code: "NV", name: "Nevada", kind: "state" },
  { code: "NH", name: "New Hampshire", kind: "state" },
  { code: "NJ", name: "New Jersey", kind: "state" },
  { code: "NM", name: "New Mexico", kind: "state" },
  { code: "NY", name: "New York", kind: "state" },
  { code: "NC", name: "North Carolina", kind: "state" },
  { code: "ND", name: "North Dakota", kind: "state" },
  { code: "OH", name: "Ohio", kind: "state" },
  { code: "OK", name: "Oklahoma", kind: "state" },
  { code: "OR", name: "Oregon", kind: "state" },
  { code: "PA", name: "Pennsylvania", kind: "state" },
  { code: "RI", name: "Rhode Island", kind: "state" },
  { code: "SC", name: "South Carolina", kind: "state" },
  { code: "SD", name: "South Dakota", kind: "state" },
  { code: "TN", name: "Tennessee", kind: "state" },
  { code: "TX", name: "Texas", kind: "state" },
  { code: "UT", name: "Utah", kind: "state" },
  { code: "VT", name: "Vermont", kind: "state" },
  { code: "VA", name: "Virginia", kind: "state" },
  { code: "WA", name: "Washington", kind: "state" },
  { code: "WV", name: "West Virginia", kind: "state" },
  { code: "WI", name: "Wisconsin", kind: "state" },
  { code: "WY", name: "Wyoming", kind: "state" },
  { code: "PR", name: "Puerto Rico (US Territory)", kind: "territory" },
  { code: "VI", name: "U.S. Virgin Islands (US Territory)", kind: "territory" },
  { code: "GU", name: "Guam (US Territory)", kind: "territory" },
  { code: "AS", name: "American Samoa (US Territory)", kind: "territory" },
  { code: "MP", name: "Northern Mariana Islands (US Territory)", kind: "territory" },
] as const;

export const US_NATIONAL_HELPLINES = [
  {
    number: "911",
    tel: "911",
    name: "Immediate Medical / Life-Threatening Emergency",
    detail: "All 50 US states, Washington D.C. & US territories (Text-to-911 available where locally supported).",
  },
  {
    number: "988",
    tel: "988",
    name: "Suicide & Crisis Lifeline",
    detail: "Call or text 988 · Free, confidential, 24/7 US nationwide.",
  },
  {
    number: "1-800-222-1222",
    tel: "18002221222",
    name: "America's Poison Centers",
    detail: "24/7 US nationwide poison emergency helpline.",
  },
  {
    number: "211",
    tel: "211",
    name: "211 Community Health & Care Resources",
    detail: "Local US food, clinic, housing & support referrals.",
  },
] as const;
