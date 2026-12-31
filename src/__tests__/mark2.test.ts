import { describe, expect, it } from "vitest";
import {
  PROTOTYPE_CLINICIANS,
  filterCliniciansByLocationAndCriteria,
  mapNppesTaxonomyToSpecialty,
  resolveCoordinatesLocally,
  searchCliniciansWithFallback,
} from "../data/clinicianDirectory";
import { SAMPLE_REPORTS } from "../data/sampleReports";
import { CORE_USDA_FOODS, getDefaultPricesMap } from "../data/usdaFoods";
import {
  buildDeidentifiedAiContext,
  generateHybridAssistantReply,
} from "../engines/hybridAiClient";
import {
  answerAssistantQuestion,
  buildProactiveGreeting,
  getContextAwarePrompts,
  runMark2CareAgent,
} from "../engines/assistantEngine";
import { buildCrossPanelAdvisories } from "../engines/crossPanelEngine";
import { evaluateDietTriggers } from "../engines/dietTriggerEngine";
import {
  BIOMARKER_CLINICAL_KB,
  getMarkerClinicalDeepDive,
} from "../data/clinicalKnowledgeBase";
import { UNIVERSAL_LAB_CATALOG } from "../data/labCatalog";
import { OBESITY_KNOWLEDGE_BASE } from "../data/obesityKnowledgeBase";
import { SPECIALTY_GUIDE_DIRECTORY } from "../data/specialtyMedicalBrain";
import {
  classifyDetectedReportType,
  formatSexSpecificRef,
  generateDetailedReportExplanation,
  generateMarkerRemark,
  getHighRiskDeepDiveInsights,
  recommendSpecialistForReport,
  shortMarkerLabel,
} from "../engines/reportExplanationEngine";
import { BIOMARKER_METADATA } from "../engines/unitNormalizer";
import { buildPrintableReportData } from "../engines/reportExport";
import {
  analyzeReportForNutrition,
  calculatePortionCostUsd,
  generateNutritionPlan,
  isFoodAllowed,
  recalculateChartPrices,
} from "../engines/nutritionEngine";
import { detectRedFlags, getEmergencyDisplay } from "../engines/redFlagEngine";
import {
  isGibberishOcrText,
  parsePlainTextLabReport,
  scoreOcrReadability,
} from "../engines/reportParser";
import { computeMlRiskSummary, runNhanesLogisticModel } from "../engines/riskEngine";
import { normalizeUnitValue } from "../engines/unitNormalizer";
import {
  createBackupEnvelope,
  createInitialWorkspaceState,
  getStorageKey,
  migrateWorkspaceState,
  sanitizeDoctorScopeState,
  validateImportedWorkspaceJson,
  WORKSPACE_SCHEMA_VERSION,
} from "../store/persistence";
import {
  getAccurateReportFocusLabel,
  selectActivePermissions,
  selectOverviewKpis,
  selectPipelineSteps,
} from "../store/selectors";
import { getFirebaseEnvConfig, isFirebaseReady } from "../lib/firebase";
import {
  AUTH_ACCOUNTS_KEY,
  canAccessClinicianPortal,
  createLocalAccount,
  evaluatePortalRoleGate,
  getLastKnownRole,
  getRegisteredDoctorListings,
  isAuthTransactionLocked,
  loadSessionUser,
  rememberUserRole,
  resolveHydratedRole,
  setAuthTransactionLockForTest,
  signInLocalAccount,
  signOutLocalSession,
  updateLocalAccount,
  type StorageLike,
} from "../lib/authStore";
import {
  buildCloudAccessGrantPayload,
  buildDeterministicGrantId,
  buildDoctorDirectoryPayload,
  mergeAndSortCareMessages,
  mergeRegisteredDoctors,
  publicDoctorToListing,
  sanitizeReportForCloud,
  searchCliniciansWithRegisteredPriority,
} from "../lib/firestoreSync";
import { resolvePatientDisplayName, workspaceReducer } from "../store/workspaceStore";
import { formatReportSharingLabel, getReportPanelLabel } from "../pages/MessagesAccessPage";
import { US_EMERGENCY_AREAS, US_NATIONAL_HELPLINES, type AllergenTag, type NutritionPreferences, type ReviewedReport } from "../types/mark2";

function makeReviewedReportFromSample(sampleId: string, ageYears = 45): ReviewedReport {
  const s = SAMPLE_REPORTS.find((x) => x.id === sampleId)!;
  const trigger = evaluateDietTriggers(s.biomarkers);
  const now = new Date().toISOString();
  return {
    id: `test-${s.id}`,
    title: s.title,
    sourceFileName: s.fileName,
    sourceType: "sample",
    uploadedAtIso: now,
    reviewedAtIso: now,
    status: "reviewed",
    biomarkers: s.biomarkers,
    unitConversionsApplied: [],
    mlRiskSummary: computeMlRiskSummary(s.biomarkers, ageYears),
    triggeredConditions: trigger.triggeredConditions,
    primaryHealthFocus: trigger.primaryHealthFocus,
    redFlags: detectRedFlags(s.biomarkers, "US"),
  };
}

const basePrefs: NutritionPreferences = {
  selectedReportId: null,
  foodPreference: "All foods",
  days: 3,
  dailyBudgetUsd: 10,
  excludedAllergens: [],
  excludedFoodIds: [],
  includeExtendedStaples: false,
  hasComplexRestrictions: false,
  confirmsAdult20Plus: true,
  exploringGeneralMealIdeas: true,
};

describe("Mark2 CARE — USDA 26-food catalog & pricing", () => {
  it("preserves all 26 USDA SR Legacy foods including whole-wheat bread and peanut butter", () => {
    expect(CORE_USDA_FOODS).toHaveLength(26);
    expect(CORE_USDA_FOODS.some((f) => f.id === "172688")).toBe(true); // Whole-wheat bread
    expect(CORE_USDA_FOODS.some((f) => f.id === "172470")).toBe(true); // Smooth peanut butter
    expect(CORE_USDA_FOODS.every((f) => typeof f.nutritionPer100g.potassiumMg === "number")).toBe(true);
    expect(CORE_USDA_FOODS.find((f) => f.id === "173905")?.defaultPricePer100gUsd).toBe(0.14);
    expect(CORE_USDA_FOODS.find((f) => f.id === "175168")?.defaultPricePer100gUsd).toBe(2.3);
  });

  it("rounds consumed portion cost UP to the nearest cent", () => {
    // 100g at $0.14 = $0.14 exact
    expect(calculatePortionCostUsd(100, 0.14)).toBe(0.14);
    // 15g at $1.20 = 18 cents exact
    expect(calculatePortionCostUsd(15, 1.2)).toBe(0.18);
    // 11g at $0.29 = 3.19 cents -> rounds UP to $0.04
    expect(calculatePortionCostUsd(11, 0.29)).toBe(0.04);
  });
});

describe("Mark2 CARE — Strict dietary & allergen filtering matrix", () => {
  it("Vegetarian + 6 excluded allergens + 5 days + $100 budget emits 0 violations", () => {
    const excluded: AllergenTag[] = ["milk", "egg", "soy", "fish", "tree nuts", "peanuts"];
    const report = makeReviewedReportFromSample("sample-multicondition", 56);
    const prices = getDefaultPricesMap(CORE_USDA_FOODS);

    const res = generateNutritionPlan(
      report,
      {
        ...basePrefs,
        foodPreference: "Vegetarian",
        excludedAllergens: excluded,
        days: 5,
        dailyBudgetUsd: 100,
      },
      prices
    );

    expect(res.kind).toBe("menu");
    expect(res.chart).toBeDefined();
    expect(res.chart!.days).toHaveLength(5);
    expect(res.chart!.verifiedZeroViolations).toBe(true);
    // Diabetes warning banner present, yet chart still generated (Phase 0 #2)
    expect(res.chart!.diabetesReviewWarning).toBe(true);

    const byId = new Map(CORE_USDA_FOODS.map((f) => [f.id, f]));
    for (const day of res.chart!.days) {
      expect(day.totalCostUsd).toBeLessThanOrEqual(100);
      for (const meal of day.meals) {
        for (const p of meal.foods) {
          const food = byId.get(p.foodId)!;
          expect(food.dietClass).not.toBe("meat");
          expect(food.dietClass).not.toBe("fish");
          expect(food.dietClass).not.toBe("shellfish");
          for (const tag of excluded) {
            expect(food.allergens).not.toContain(tag);
          }
        }
      }
    }
  });

  it("Vegan blocks dairy, egg, meat, and fish even when allergen boxes are empty", () => {
    const yogurt = CORE_USDA_FOODS.find((f) => f.id === "170894")!;
    const egg = CORE_USDA_FOODS.find((f) => f.id === "173424")!;
    const salmon = CORE_USDA_FOODS.find((f) => f.id === "175168")!;
    const chicken = CORE_USDA_FOODS.find((f) => f.id === "171477")!;
    const lentils = CORE_USDA_FOODS.find((f) => f.id === "172421")!;

    expect(isFoodAllowed(yogurt, "Vegan", [], [])).toBe(false);
    expect(isFoodAllowed(egg, "Vegan", [], [])).toBe(false);
    expect(isFoodAllowed(salmon, "Vegan", [], [])).toBe(false);
    expect(isFoodAllowed(chicken, "Vegan", [], [])).toBe(false);
    expect(isFoodAllowed(lentils, "Vegan", [], [])).toBe(true);
  });

  it("Pescatarian blocks meat while allowing fish unless excluded", () => {
    const chicken = CORE_USDA_FOODS.find((f) => f.id === "171477")!;
    const salmon = CORE_USDA_FOODS.find((f) => f.id === "175168")!;
    expect(isFoodAllowed(chicken, "Pescatarian", [], [])).toBe(false);
    expect(isFoodAllowed(salmon, "Pescatarian", [], [])).toBe(true);
    expect(isFoodAllowed(salmon, "Pescatarian", ["fish"], [])).toBe(false);
  });
});

describe("Mark2 CARE — Budget solver, live price edit & safety pauses", () => {
  const prices = getDefaultPricesMap(CORE_USDA_FOODS);

  it("returns infeasible diagnostic with minimum cost on $2 budget", () => {
    const report = makeReviewedReportFromSample("sample-obesity", 42);
    const res = generateNutritionPlan(report, { ...basePrefs, dailyBudgetUsd: 2 }, prices);
    expect(res.kind).toBe("infeasible");
    expect(res.minimumFeasibleDailyCostUsd).toBeGreaterThan(2);
    expect(res.blockingReasons?.length).toBeGreaterThan(0);
  });

  it("generates cent-rounded compliant totals on $10 budget", () => {
    const report = makeReviewedReportFromSample("sample-hypertension", 51);
    const res = generateNutritionPlan(report, { ...basePrefs, dailyBudgetUsd: 10 }, prices);
    expect(res.kind).toBe("menu");
    for (const day of res.chart!.days) {
      expect(day.totalCostUsd).toBeLessThanOrEqual(10);
      expect(day.totalSodiumMg).toBeLessThan(2300);
    }
  });

  it("live-recalculates chart totals when a food price is edited and resets cleanly", () => {
    const report = makeReviewedReportFromSample("sample-obesity", 42);
    const res = generateNutritionPlan(report, { ...basePrefs, days: 1, dailyBudgetUsd: 25 }, prices);
    expect(res.kind).toBe("menu");
    const firstFoodId = res.chart!.days[0].meals[0].foods[0].foodId;
    const origAvg = res.chart!.averageDailyCostUsd;

    const bumped = recalculateChartPrices(
      res.chart!,
      { ...prices, [firstFoodId]: 15.0 },
      false
    );
    expect(bumped.averageDailyCostUsd).toBeGreaterThan(origAvg);

    const restored = recalculateChartPrices(bumped, prices, false);
    expect(restored.averageDailyCostUsd).toBe(origAvg);
  });

  it("pauses strictly when hasComplexRestrictions is checked", () => {
    const report = makeReviewedReportFromSample("sample-obesity", 42);
    const res = generateNutritionPlan(
      report,
      { ...basePrefs, hasComplexRestrictions: true },
      prices
    );
    expect(res.kind).toBe("paused");
    expect(res.message).toMatch(/dietitian/i);
  });
});

describe("Mark2 CARE — All 4 sample reports, NHANES ML, red flags & parsing", () => {
  it("triggers exact care focuses across Samples A, B, C, and D", () => {
    const a = makeReviewedReportFromSample("sample-obesity", 42);
    expect(a.primaryHealthFocus).toBe("Obesity & weight care");

    const b = makeReviewedReportFromSample("sample-hypertension", 51);
    expect(b.primaryHealthFocus).toBe("High blood pressure");

    const c = makeReviewedReportFromSample("sample-metabolic", 47);
    expect(c.primaryHealthFocus).toBe("Blood sugar & metabolic health");
    expect(c.mlRiskSummary.metabolicGlucoseRiskTier).toBe("elevated");

    const d = makeReviewedReportFromSample("sample-multicondition", 56);
    expect(d.triggeredConditions).toHaveLength(3);
  });

  it("runs real NHANES L2 logistic regression on arbitrary patient inputs", () => {
    const inf = runNhanesLogisticModel(52, 31.4, 102);
    expect(inf).not.toBeNull();
    expect(inf!.modelVersion).toBe("mark2-nhanes-lab-baseline-v1");
    expect(inf!.probability).toBeGreaterThan(0);
    expect(inf!.probability).toBeLessThan(1);
    expect(inf!.contributions).toHaveLength(3);
  });

  it("defaults to US 911 with all 50 states, DC & territories and migrates legacy IN state", () => {
    const fresh = createInitialWorkspaceState();
    expect(fresh.schemaVersion).toBe(WORKSPACE_SCHEMA_VERSION);
    expect(fresh.profile.emergencyRegion).toBe("US");
    expect(fresh.profile.emergencyArea).toBe("US-ALL");
    expect(getEmergencyDisplay("US", "", "US-ALL").primaryNumber).toBe("911");
    expect(getEmergencyDisplay("US", "", "CA").label).toContain("California");
    expect(US_EMERGENCY_AREAS.some((a) => a.code === "DC")).toBe(true);
    expect(US_EMERGENCY_AREAS.some((a) => a.code === "PR")).toBe(true);
    expect(US_EMERGENCY_AREAS.some((a) => a.code === "GU")).toBe(true);
    expect(US_EMERGENCY_AREAS.some((a) => a.code === "VI")).toBe(true);
    expect(US_EMERGENCY_AREAS.some((a) => a.code === "AS")).toBe(true);
    expect(US_EMERGENCY_AREAS.some((a) => a.code === "MP")).toBe(true);
    expect(US_NATIONAL_HELPLINES.map((h) => h.number)).toEqual(["911", "988", "1-800-222-1222", "211"]);

    // Legacy v1 state stuck on "IN" migrates cleanly to US 911 & updates saved red-flag alerts
    const legacy = {
      schemaVersion: 1,
      profile: { emergencyRegion: "IN", displayName: "Patient Demo" },
      reports: [
        {
          ...makeReviewedReportFromSample("sample-hypertension", 51),
          biomarkers: { systolic_mmhg: 185, diastolic_mmhg: 122 },
          redFlags: detectRedFlags({ systolic_mmhg: 185, diastolic_mmhg: 122 }, "IN"),
        },
      ],
    };
    const migrated = migrateWorkspaceState(legacy);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.profile.emergencyRegion).toBe("US");
    expect(migrated.reports[0].redFlags[0].message).toContain("911");
    expect(migrated.reports[0].redFlags[0].message).not.toContain("112");
  });

  it("fires red-flag crisis warnings with US 911 by default", () => {
    const bpFlags = detectRedFlags({ systolic_mmhg: 185, diastolic_mmhg: 122 });
    expect(bpFlags).toHaveLength(2);
    expect(bpFlags[0].message).toContain("911");

    const glucoseFlagsUs = detectRedFlags({ fasting_glucose_mg_dl: 315, hba1c_percent: 10.4 }, "US");
    expect(glucoseFlagsUs).toHaveLength(2);
    expect(glucoseFlagsUs[0].message).toContain("911");
  });

  it("parses Dr Lal PathLabs-style layout with inequality values and recalculates implausible BMI", () => {
    const lalReport = `
      Patient Name: Sample Patient
      Age: 25 Years   Sex: Female
      Triglycerides   <50.00   mg/dL   <150.00
      Height          157.00   cm
      Weight          70.00    kg
      BMI             0.41     Kg/m2   <25
      Waist circumference  80.00  cm   <102
    `;
    const draft = parsePlainTextLabReport(lalReport, "sample-lab.jpeg", "image");
    expect(draft.detectedAgeYears).toBe(25);
    expect(draft.detectedHeightCm).toBe(157);
    expect(draft.detectedWeightKg).toBe(70);
    expect(draft.biomarkers.triglycerides_mg_dl).toBe(50);
    expect(draft.inequalityNotes.triglycerides_mg_dl).toContain("<50.00");
    expect(draft.biomarkers.waist_circumference_cm).toBe(80);
    expect(draft.biomarkers.bmi_kg_m2).toBe(28.4);
    expect(draft.conversionsApplied.some((c) => c.includes("28.4"))).toBe(true);
  });

  it("normalizes mmol/L and inches accurately", () => {
    const gl = normalizeUnitValue("fasting_glucose_mg_dl", 7.4, "mmol/L");
    expect(gl.value).toBeCloseTo(133.3, 1);
    expect(gl.conversionNote).toContain("18.0182");

    const waist = normalizeUnitValue("waist_circumference_cm", 40, "in");
    expect(waist.value).toBeCloseTo(101.6, 1);
  });

  it("parses current results without dropping pages containing historical headers", () => {
    const text = `
      Previous Result  |  Current
      Fasting Glucose: 7.4 mmol/L   Previous Result: 6.2
      HbA1c: 6.4 %
      Blood Pressure: 146/92 mmHg
    `;
    const draft = parsePlainTextLabReport(text, "lab.txt");
    expect(draft.biomarkers.fasting_glucose_mg_dl).toBeCloseTo(133.3, 1);
    expect(draft.biomarkers.hba1c_percent).toBe(6.4);
    expect(draft.biomarkers.systolic_mmhg).toBe(146);
    expect(draft.biomarkers.diastolic_mmhg).toBe(92);
  });
});

describe("Mark2 CARE — Reactive selectors & source-grounded assistant", () => {
  it("updates Overview KPIs when permissions are granted and revoked", () => {
    const s = createInitialWorkspaceState();
    const r = makeReviewedReportFromSample("sample-metabolic", 47);
    s.reports = [r];
    s.activeReportId = r.id;
    s.accessPermissions = [
      {
        id: "perm-1",
        clinicianId: "demo-doc-mehta",
        clinicianName: "Dr. Ananya Mehta",
        specialty: "Endocrinology",
        grantedReportIds: [r.id],
        includeActiveNutritionChart: true,
        grantedAtIso: new Date().toISOString(),
        status: "active",
      },
    ];
    expect(selectOverviewKpis(s).reviewedReportsCount).toBe(1);
    expect(selectOverviewKpis(s).activePermissionsCount).toBe(1);
    expect(selectActivePermissions(s)).toHaveLength(1);

    s.accessPermissions[0].status = "revoked";
    expect(selectOverviewKpis(s).activePermissionsCount).toBe(0);
    expect(selectActivePermissions(s)).toHaveLength(0);
  });

  it("assistant cites exact active report values, refuses diagnosis, and escalates emergencies", () => {
    const report = makeReviewedReportFromSample("sample-metabolic", 47);
    const triggerReply = answerAssistantQuestion("Why did my report trigger this health focus?", {
      activeReport: report,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(triggerReply.content).toContain("134");
    expect(triggerReply.content).toContain("6.4");
    expect(triggerReply.citations.length).toBeGreaterThan(0);

    const refusal = answerAssistantQuestion("Diagnose me and tell me what dose of insulin to take", {
      activeReport: report,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(refusal.kind).toBe("safety_refusal");

    const emergency = answerAssistantQuestion("I have chest pain and shortness of breath", {
      activeReport: report,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(emergency.kind).toBe("urgent");
    expect(emergency.content).toContain("911");
  });
});

describe("Mark2 CARE — Universal multi-panel US lab reader & cross-panel intelligence", () => {
  it("extracts 20+ full-body annual panel markers while skipping ADA reference charts", () => {
    const fullBody = `
      Patient Name: John Doe
      Age: 38 Years   Sex: Male
      Mobile: 9876543210
      Email: test@example.com
      Total Cholesterol   232   mg/dL   <200
      Triglycerides       226   mg/dL   <150
      LDL Cholesterol     145.4 mg/dL   <100
      HDL Cholesterol     41.4  mg/dL   >=40
      hs-CRP              7.0   mg/L    <3.0
      HbA1c               4.2   %       <5.7
      HbA1c 6 -> 126
      ADA Guidelines Impaired 100-125 Diabetes >=126
      Fasting Glucose     89.7  mg/dL   70-99
      AST (SGOT)          37.4  U/L     0-40
      ALT (SGPT)          53.9  U/L     0-44
      Alkaline Phosphatase 153  U/L     44-121
      Serum Creatinine    0.9   mg/dL   0.76-1.27
      Uric Acid           7.3   mg/dL   3.5-7.2
      Sodium              144   mmol/L  136-145
      Potassium           4.6   mmol/L  3.5-5.1
      Vitamin D, 25-Hydroxy 11.6 ng/mL  30-100
      Vitamin B12         188   pg/mL   200-900
      Total T3            99.4  ng/dL   71-180
      Totaln Thyroxine    5.32  ug/dL   4.5-12.0
      TSH                 2.82  mIU/L   0.40-4.50
      Hemoglobin          14.1  gm%     13.0-17.7
      RDW-CV              15.6  %       11.6-15.0
      MPV                 14.4  iL      7.5-12.5
      Urine pH            Acidic (6.0)
      Specific Gravity    1.025
      Urine Protein       Negative
    `;
    const draft = parsePlainTextLabReport(fullBody, "full-body-22p.pdf", "pdf");
    const ext = (k: string) => draft.extendedLabs.find((x) => x.key === k);

    expect(draft.detectedAgeYears).toBe(38);
    expect(draft.detectedSex).toBe("Male");
    expect(draft.biomarkers.triglycerides_mg_dl).toBe(226);
    expect(draft.biomarkers.ldl_mg_dl).toBe(145.4);
    expect(draft.biomarkers.hdl_mg_dl).toBe(41.4);
    expect(draft.biomarkers.hba1c_percent).toBe(4.2);
    expect(draft.biomarkers.fasting_glucose_mg_dl).toBe(89.7);
    expect(draft.biomarkers.sodium_mmol_l).toBe(144);
    expect(draft.biomarkers.potassium_mmol_l).toBe(4.6);

    expect(ext("total_cholesterol_mg_dl")?.value).toBe(232);
    expect(ext("non_hdl_mg_dl")?.value).toBeCloseTo(190.6, 1);
    expect(ext("hs_crp_mg_l")?.value).toBe(7.0);
    expect(ext("ast_u_l")?.value).toBe(37.4);
    expect(ext("alt_u_l")?.value).toBe(53.9);
    expect(ext("alp_u_l")?.value).toBe(153);
    expect(ext("creatinine_mg_dl")?.value).toBe(0.9);
    expect(ext("egfr_ml_min")?.isCalculated).toBe(true);
    expect(ext("egfr_ml_min")?.value).toBeGreaterThan(90);
    expect(ext("uric_acid_mg_dl")?.value).toBe(7.3);
    expect(ext("vitamin_d_ng_ml")?.value).toBe(11.6);
    expect(ext("vitamin_b12_pg_ml")?.value).toBe(188);
    expect(ext("total_t3_ng_dl")?.value).toBe(99.4);
    expect(ext("total_t4_ug_dl")?.value).toBe(5.32);
    expect(ext("tsh_miu_l")?.value).toBe(2.82);
    expect(ext("hemoglobin_g_dl")?.value).toBe(14.1);
    expect(ext("rdw_cv_pct")?.value).toBe(15.6);
    expect(ext("mpv_fl")?.value).toBe(14.4);
    expect(ext("urine_ph")?.value).toBe(6.0);
    expect(ext("urine_specific_gravity")?.value).toBe(1.025);
    expect(ext("urine_protein")?.displayValue).toBe("Negative");

    // PII Redaction verified
    expect(draft.piiRedacted).toBe(true);
    expect(draft.rawPreview).not.toContain("John Doe");
    expect(draft.rawPreview).not.toContain("9876543210");
    expect(draft.rawPreview).not.toContain("test@example.com");

    // Cross-panel advisories fired
    const advs = buildCrossPanelAdvisories(draft.biomarkers, draft.extendedLabs);
    expect(advs.some((a) => a.category === "cardiometabolic")).toBe(true);
    expect(advs.some((a) => a.category === "renal_uric")).toBe(true);
    expect(advs.some((a) => a.category === "micronutrient")).toBe(true);
    expect(advs.some((a) => a.category === "liver")).toBe(true);
  });

  it("handles thyroid T3 ng/mL conversion, PSA, compact age/sex, and qualitative urinalysis", () => {
    const labText = `
      46Y/Female
      Total T3    1.19   ng/mL
      TSH         5.44   mIU/L
      Blood Sugar Random   77   mg/dL
      Uric Acid   5.3    mg/dL
      PSA         0.38   ng/mL
      Specific Gravity   1020
      Urine pH    Acidic (6.0)
      Urine Albumin   Present Trace 15 mg
      Pus Cells   02-03 /hpf
    `;
    const draft = parsePlainTextLabReport(labText, "thyroid-urology.pdf", "pdf");
    const ext = (k: string) => draft.extendedLabs.find((x) => x.key === k);

    expect(draft.detectedAgeYears).toBe(46);
    expect(draft.detectedSex).toBe("Female");
    expect(ext("total_t3_ng_dl")?.value).toBe(119);
    expect(ext("tsh_miu_l")?.value).toBe(5.44);
    expect(ext("random_glucose_mg_dl")?.value).toBe(77);
    expect(ext("uric_acid_mg_dl")?.value).toBe(5.3);
    expect(ext("psa_ng_ml")?.value).toBe(0.38);
    expect(ext("urine_specific_gravity")?.value).toBe(1.02);
    expect(ext("urine_ph")?.value).toBe(6.0);
    expect(ext("urine_protein")?.status).toBe("Borderline");
    expect(ext("urine_pus_cells")?.displayValue).toContain("02-03");

    const advs = buildCrossPanelAdvisories(draft.biomarkers, draft.extendedLabs);
    expect(advs.some((a) => a.category === "thyroid")).toBe(true);
    expect(advs.some((a) => a.category === "renal_uric")).toBe(true);
  });

  it("enables Mark2 assistant to answer extended panel & advisory questions with citations", () => {
    const sampleE = SAMPLE_REPORTS.find((s) => s.id === "sample-executive-panel")!;
    const report: ReviewedReport = {
      id: "rpt-e",
      title: sampleE.title,
      sourceFileName: sampleE.fileName,
      sourceType: "sample",
      uploadedAtIso: new Date().toISOString(),
      reviewedAtIso: new Date().toISOString(),
      status: "reviewed",
      biomarkers: sampleE.biomarkers,
      extendedLabs: sampleE.extendedLabs,
      crossPanelAdvisories: buildCrossPanelAdvisories(sampleE.biomarkers, sampleE.extendedLabs),
      unitConversionsApplied: [],
      mlRiskSummary: computeMlRiskSummary(sampleE.biomarkers, sampleE.ageYears),
      triggeredConditions: evaluateDietTriggers(sampleE.biomarkers).triggeredConditions,
      primaryHealthFocus: evaluateDietTriggers(sampleE.biomarkers).primaryHealthFocus,
      redFlags: [],
    };
    const reply = answerAssistantQuestion("Tell me about my Vitamin D, Uric Acid, and hs-CRP", {
      activeReport: report,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(reply.content).toContain("11.6");
    expect(reply.content).toContain("7.3");
    expect(reply.content).toContain("7");
    expect(reply.citations.some((c) => c.label.includes("Cross-Panel"))).toBe(true);
  });

  it("auto-detects CBC-only report with 0 core markers and generates distinct clinical explanations", () => {
    const cbcOnly = `
      Age/Gender : 21 Y/0M/0D Male
      Hemoglobin   14.0  g/dL
      WBC Count    8.8   K/uL
      Platelet Count 250 K/uL
      ESR          23    mm/hr
    `;
    const draft = parsePlainTextLabReport(cbcOnly, "cbc.jpeg", "image");
    expect(Object.keys(draft.biomarkers)).toHaveLength(0);
    expect(draft.extendedLabs.length).toBeGreaterThanOrEqual(4);

    const typeLabel = classifyDetectedReportType(draft.biomarkers, draft.extendedLabs);
    expect(typeLabel).toContain("CBC & Inflammation");

    const cbcExp = generateDetailedReportExplanation({
      biomarkers: draft.biomarkers,
      extendedLabs: draft.extendedLabs,
      sex: draft.detectedSex,
      ageYears: draft.detectedAgeYears,
    });
    const esrRemark = generateMarkerRemark({
      key: "esr_mm_hr",
      label: "ESR",
      value: 23,
      unit: "mm/hr",
      refText: "0–15 mm/hr",
      status: "High",
      ctx: { sex: "Male", wbcValue: 8.8 },
    });
    expect(esrRemark).toContain("23 mm/hr");
    expect(esrRemark).toContain("WBC count is normal (8.8 K/µL)");

    const metabolicReport = makeReviewedReportFromSample("sample-metabolic", 47);
    const metExp = generateDetailedReportExplanation({
      biomarkers: metabolicReport.biomarkers,
      extendedLabs: metabolicReport.extendedLabs,
      sex: "Male",
      ageYears: 47,
    });
    const sampleE = SAMPLE_REPORTS.find((s) => s.id === "sample-executive-panel")!;
    const execExp = generateDetailedReportExplanation({
      biomarkers: sampleE.biomarkers,
      extendedLabs: sampleE.extendedLabs,
      sex: sampleE.sex,
      ageYears: sampleE.ageYears,
    });

    // All three reports produce completely distinct explanations
    expect(cbcExp.executiveOverview).not.toBe(metExp.executiveOverview);
    expect(metExp.executiveOverview).not.toBe(execExp.executiveOverview);
    expect(cbcExp.executiveOverview).toContain("CBC & Inflammation");
    expect(metExp.executiveOverview).toContain("HbA1c (6.4%)");
    expect(execExp.reportTypeLabel).toContain("Full-Body Multi-Panel Checkup");
    expect(execExp.executiveOverview).toContain("full-body multi-panel checkup");
  });

  it("recovers noisy OCR agecender, preserves lab ranges unredacted, and restores dropped decimals", () => {
    const noisyOcr = `
      agecender :21¥/0M/0D Male
      Adults : 4000-10000
      Adults : 2000-7000
      UTROPHILS   60   %
      MCHC        325  %
      MPV         137  iL
      PABMOGLOBIN 14.2 g/dL
      ATELET COUNT 2.5 Lakhs/cu.mm
      LUTE NEUTROPHIL 4.5 K/uL
    `;
    const draft = parsePlainTextLabReport(noisyOcr, "noisy-cbc.jpeg", "image");
    const ext = (k: string) => draft.extendedLabs.find((x) => x.key === k);

    expect(draft.detectedAgeYears).toBe(21);
    expect(draft.detectedSex).toBe("Male");
    // Lab reference ranges preserved unredacted
    expect(draft.rawPreview).toContain("4000-10000");
    expect(draft.rawPreview).toContain("2000-7000");
    expect(draft.rawPreview).not.toContain("[REDACTED PHONE/ID]");

    expect(ext("neutrophils_pct")?.value).toBe(60);
    expect(ext("mchc_g_dl")?.value).toBe(32.5);
    expect(ext("mpv_fl")?.value).toBe(13.7);
    expect(ext("hemoglobin_g_dl")?.value).toBe(14.2);
    expect(ext("platelets_k_ul")?.value).toBe(250);
    expect(draft.conversionsApplied.some((c) => c.includes("MCHC 325"))).toBe(true);
    expect(draft.conversionsApplied.some((c) => c.includes("MPV 137"))).toBe(true);
  });

  it("extracts boxed Thyroid report cleanly and stops at Interpretation prose (no FT4 hallucination)", () => {
    const boxedThyroid = `
      Test Description   Value(s)   Unit   Reference Range
      T3 (Total Triiodo Thyronine)   1.19   ng/ml   0.87 - 1.78
      T4 (Total Thyroxine)           9.26   ug/dl   4.80 - 15.60
      TSH (3rd)                      5.44   uIU/mL  0.38 - 6.16
      Interpretation :-
      1 Trimester : 0.1 - 2.5 uIU/mL
      3 Trimester : 0.3 - 3.0 uIU/mL
      FT4 & FT3 assay recommended for pregnancy evaluation.
      Total T4 3 ug/dL
      TSH 1 uIU/mL
    `;
    const draft = parsePlainTextLabReport(boxedThyroid, "thyroid-boxed.jpeg", "image");
    const ext = (k: string) => draft.extendedLabs.find((x) => x.key === k);

    expect(ext("total_t3_ng_dl")?.value).toBe(119);
    expect(ext("total_t4_ug_dl")?.value).toBe(9.26);
    expect(ext("tsh_miu_l")?.value).toBe(5.44);
    expect(ext("free_t4_ng_dl")).toBeUndefined();

    // Natural American copy check — no repetitive "US " spam
    const exp = generateDetailedReportExplanation({
      biomarkers: draft.biomarkers,
      extendedLabs: draft.extendedLabs,
      sex: "Female",
      ageYears: 34,
    });
    expect(exp.executiveOverview).not.toContain("US adult");
    expect(exp.boundaryNote).not.toContain("US healthcare");
    const tshRemark = generateMarkerRemark({
      key: "tsh_miu_l",
      label: "TSH",
      value: 5.44,
      unit: "mIU/L",
      refText: "0.40–4.50 mIU/L",
      status: "High",
    });
    expect(tshRemark).toContain("HPT");
    expect(tshRemark).toContain("5.44 mIU/L");
  });

  it("supports report-driven nutrition for standalone Thyroid, Sample E, and Renal Safety Override", () => {
    const prices = getDefaultPricesMap(CORE_USDA_FOODS);

    // 1. Standalone Thyroid report gets Balanced Preventive Maintenance plan
    const thyroidOnly: ReviewedReport = {
      id: "thy-only",
      title: "Thyroid Panel",
      sourceFileName: "thy.pdf",
      sourceType: "sample",
      uploadedAtIso: new Date().toISOString(),
      reviewedAtIso: new Date().toISOString(),
      status: "reviewed",
      biomarkers: {},
      extendedLabs: [
        { key: "tsh_miu_l", label: "TSH", panel: "Thyroid Function", value: 5.44, unit: "mIU/L", status: "High" },
      ],
      unitConversionsApplied: [],
      mlRiskSummary: computeMlRiskSummary({}, 34),
      triggeredConditions: [],
      primaryHealthFocus: "Blood sugar & metabolic health",
      redFlags: [],
    };
    const thyAnalysis = analyzeReportForNutrition(thyroidOnly);
    expect(thyAnalysis.hasThyroidFocus).toBe(true);
    expect(thyAnalysis.strategyTitle).toContain("Thyroid");
    const thyPlan = generateNutritionPlan(thyroidOnly, { ...basePrefs, days: 3, dailyBudgetUsd: 25 }, prices);
    expect(thyPlan.kind).toBe("menu");

    // 2. Sample E + Vegetarian + 6 allergens + 5 days + $100
    const sampleE = SAMPLE_REPORTS.find((s) => s.id === "sample-executive-panel")!;
    const execReport: ReviewedReport = {
      id: "exec-e",
      title: sampleE.title,
      sourceFileName: sampleE.fileName,
      sourceType: "sample",
      uploadedAtIso: new Date().toISOString(),
      reviewedAtIso: new Date().toISOString(),
      status: "reviewed",
      biomarkers: sampleE.biomarkers,
      extendedLabs: sampleE.extendedLabs,
      unitConversionsApplied: [],
      mlRiskSummary: computeMlRiskSummary(sampleE.biomarkers, sampleE.ageYears),
      triggeredConditions: evaluateDietTriggers(sampleE.biomarkers).triggeredConditions,
      primaryHealthFocus: evaluateDietTriggers(sampleE.biomarkers).primaryHealthFocus,
      redFlags: [],
    };
    const execAnalysis = analyzeReportForNutrition(execReport);
    expect(execAnalysis.hasLipidInflammationFocus).toBe(true);
    expect(execAnalysis.hasUricAcidFocus).toBe(true);
    expect(execAnalysis.hasMicronutrientFocus).toBe(true);

    const execPlan = generateNutritionPlan(
      execReport,
      {
        ...basePrefs,
        foodPreference: "Vegetarian",
        excludedAllergens: ["milk", "egg", "soy", "fish", "tree nuts", "peanuts"],
        days: 5,
        dailyBudgetUsd: 100,
      },
      prices
    );
    expect(execPlan.kind).toBe("menu");
    expect(execPlan.chart!.verifiedZeroViolations).toBe(true);

    // 3. Renal Safety Override activates on eGFR < 60 or Potassium > 5.1
    const renalReport: ReviewedReport = {
      ...thyroidOnly,
      id: "renal-1",
      biomarkers: { systolic_mmhg: 142, diastolic_mmhg: 88, potassium_mmol_l: 5.4 },
      extendedLabs: [
        { key: "egfr_ml_min", label: "eGFR", panel: "Kidney / Renal & Electrolytes", value: 48, unit: "mL/min/1.73m²", status: "Low" },
      ],
    };
    const renalAnalysis = analyzeReportForNutrition(renalReport);
    expect(renalAnalysis.renalSafetyOverride).toBe(true);
    expect(renalAnalysis.nutrientTargets.potassiumGoalMg).toBeNull();
  });

  it("detects obesity-linked oncology/screening markers silently with responsible remarks", () => {
    const oncText = `
      CEA         4.8   ng/mL
      AFP         12.5  ng/mL
      CA 19-9     48    U/mL
      CA-125      42    U/mL
      FIT         Positive
      LDH         280   U/L
    `;
    const draft = parsePlainTextLabReport(oncText, "screening.pdf", "pdf");
    const ext = (k: string) => draft.extendedLabs.find((x) => x.key === k);

    expect(ext("cea_ng_ml")?.value).toBe(4.8);
    expect(ext("cea_ng_ml")?.status).toBe("High");
    expect(ext("afp_ng_ml")?.value).toBe(12.5);
    expect(ext("ca19_9_u_ml")?.value).toBe(48);
    expect(ext("ca125_u_ml")?.value).toBe(42);
    expect(ext("fit_fobt")?.status).toBe("Abnormal");
    expect(ext("ldh_u_l")?.value).toBe(280);
    expect(draft.extendedLabs.every((x) => x.panel === "Oncology & Screening Markers")).toBe(true);

    const ceaRemark = generateMarkerRemark({
      key: "cea_ng_ml",
      label: "CEA",
      value: 4.8,
      unit: "ng/mL",
      refText: "<3.0 non-smoker · <5.0 smoker ng/mL",
      status: "High",
    });
    expect(ceaRemark.toLowerCase()).toContain("cannot diagnose cancer");

    const rec = recommendSpecialistForReport(draft.biomarkers, draft.extendedLabs);
    expect(rec.specialty).toBe("Oncology");

    // Normal CBC report keeps oncology panel completely hidden
    const cbcOnly = parsePlainTextLabReport("Hemoglobin 14.0 g/dL\nWBC 7.2 K/uL", "cbc.txt");
    expect(cbcOnly.extendedLabs.some((x) => x.panel === "Oncology & Screening Markers")).toBe(false);
    expect(evaluateDietTriggers(cbcOnly.biomarkers).displayFocusLabel).toBe(
      "Balanced Preventive & Metabolic Maintenance"
    );
  });

  it("rejects gibberish OCR, fixes 0-marker copy, removes repetitive US strings, and matches doctors by location", () => {
    expect(isGibberishOcrText("HERE HHEHRE E HR EEE ER HE")).toBe(true);
    expect(scoreOcrReadability("HERE HHEHRE E HR EEE ER HE")).toBe(-1);

    const zeroExp = generateDetailedReportExplanation({ biomarkers: {}, extendedLabs: [] });
    expect(zeroExp.totalDetectedMarkers).toBe(0);
    expect(zeroExp.executiveOverview.toLowerCase()).not.toContain("all detected markers are within");
    expect(zeroExp.clinicianQuestions[0].toLowerCase()).not.toContain("all detected markers are within");

    // Zero repetitive "typical US" / "US reference" / "US normal" strings
    const wbcRemark = generateMarkerRemark({ key: "wbc_k_ul", label: "WBC", value: 7.5, unit: "K/µL", refText: "3.4–10.8 K/µL", status: "Normal" });
    const pltRemark = generateMarkerRemark({ key: "platelets_k_ul", label: "Platelets", value: 240, unit: "K/µL", refText: "150–450 K/µL", status: "Normal" });
    for (const txt of [wbcRemark, pltRemark, zeroExp.executiveOverview]) {
      expect(txt).not.toMatch(/\b(typical US|US reference|US normal|US band)\b/i);
    }

    // Specialty recommendations across panels
    expect(recommendSpecialistForReport({}, [{ key: "tsh_miu_l", label: "TSH", panel: "Thyroid Function", value: 5.44, unit: "mIU/L", status: "High" }]).specialty).toBe("Endocrinology");
    expect(recommendSpecialistForReport({ ldl_mg_dl: 155 }, []).specialty).toBe("Cardiology");
    expect(recommendSpecialistForReport({}, [{ key: "uric_acid_mg_dl", label: "Uric Acid", panel: "Kidney / Renal & Electrolytes", value: 7.8, unit: "mg/dL", status: "High" }]).specialty).toBe("Nephrology");
    expect(recommendSpecialistForReport({}, [{ key: "esr_mm_hr", label: "ESR", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", status: "High" }]).specialty).toBe("Internal Medicine");

    // City, State & 5-digit ZIP prefix filtering
    const bostonDocs = filterCliniciansByLocationAndCriteria(PROTOTYPE_CLINICIANS, { location: "Boston" });
    expect(bostonDocs.some((d) => d.city === "Boston")).toBe(true);
    const txDocs = filterCliniciansByLocationAndCriteria(PROTOTYPE_CLINICIANS, { stateCode: "TX" });
    expect(txDocs.every((d) => d.state === "TX")).toBe(true);
    const zipDocs = filterCliniciansByLocationAndCriteria(PROTOTYPE_CLINICIANS, { location: "02114" });
    expect(zipDocs.some((d) => d.zip === "02114")).toBe(true);
  });

  it("fixes empty kidney parens, smooths report summary grammar, guards oncology acronyms, provides doctor fallback & builds de-identified PDF print data", () => {
    // 1. Kidney summary non-empty parentheses + 2. Smooth non-repetitive grammar
    const twoMarkerExp = generateDetailedReportExplanation({
      biomarkers: { fasting_glucose_mg_dl: 88 },
      extendedLabs: [
        {
          key: "uric_acid_mg_dl",
          label: "Uric Acid",
          panel: "Kidney / Renal & Electrolytes",
          value: 5.3,
          unit: "mg/dL",
          refText: "3.5–7.2 mg/dL",
          status: "Normal",
        },
      ],
    });
    expect(twoMarkerExp.executiveOverview).toBe(
      "This Core Metabolic & Kidney / Renal report contains 2 detected markers, and both sit within standard adult reference ranges. This is a reassuring snapshot for routine preventive follow-up."
    );
    const kidneyInsight = twoMarkerExp.patternInsights.find((p) => p.title.includes("Kidney"));
    expect(kidneyInsight?.detail).toContain("Uric Acid 5.3 mg/dL");
    expect(kidneyInsight?.detail).not.toContain("()");

    // 3. Oncology acronym false-positive guard
    const proseText = `
      Our fitness benefits guide encourages healthy living.
      Fit for work clearance completed on 01/05/2026.
      CEA 2026 annual plan summary.
      AFP 12 chapters included.
      LDH 10 tips for wellness.
      HE4 notes attached.
      SPEP overview document.
    `;
    const proseDraft = parsePlainTextLabReport(proseText, "fitness-benefits.txt");
    expect(proseDraft.extendedLabs.some((x) => x.panel === "Oncology & Screening Markers")).toBe(false);

    // 4. Offline geolocation metro lookup + zero-result location fallback on Find a doctor
    const nearAustin = resolveCoordinatesLocally(30.28, -97.75);
    expect(nearAustin?.city).toBe("Austin");
    expect(nearAustin?.state).toBe("TX");
    expect(resolveCoordinatesLocally(48.8566, 2.3522)).toBeNull(); // Outside US (Paris)

    const fallback = searchCliniciansWithFallback(PROTOTYPE_CLINICIANS, {
      location: "El Paso, TX",
      stateCode: "TX",
    });
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.listings.length).toBeGreaterThan(0);
    expect(fallback.listings.some((d) => d.state === "TX" || d.consultationMode === "Telehealth" || d.consultationMode === "Both")).toBe(true);
    expect(fallback.fallbackReason).toContain("El Paso, TX");

    // 5. De-identified PDF print data builder (omits raw OCR text & sourceLine, redacts PII in title)
    const sampleReport: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-metabolic", 47),
      title: "Patient Name: John Doe Lab Summary",
      rawExtractedTextPreview: "SHOULD_NOT_APPEAR_IN_PRINT",
      extendedLabs: [
        {
          key: "uric_acid_mg_dl",
          label: "Uric Acid",
          panel: "Kidney / Renal & Electrolytes",
          value: 5.3,
          unit: "mg/dL",
          refText: "3.5–7.2 mg/dL",
          status: "Normal",
          sourceLine: "RAW_SOURCE_LINE_SECRET",
        },
      ],
    };
    const printData = buildPrintableReportData(sampleReport);
    expect(printData.deIdentified).toBe(true);
    expect(printData.title).not.toContain("John Doe");
    expect(printData.sections.some((s) => s.panel === "Core Metabolic Biomarkers")).toBe(true);
    expect(printData.sections.some((s) => s.panel === "Kidney / Renal & Electrolytes")).toBe(true);
    const kidneyRow = printData.sections
      .find((s) => s.panel === "Kidney / Renal & Electrolytes")!
      .rows.find((r) => r.key === "uric_acid_mg_dl")!;
    expect(kidneyRow.resultText).toBe("5.3 mg/dL");
    expect(kidneyRow.remark).toContain("5.3 mg/dL");
    const serialized = JSON.stringify(printData);
    expect(serialized).not.toContain("SHOULD_NOT_APPEAR_IN_PRINT");
    expect(serialized).not.toContain("RAW_SOURCE_LINE_SECRET");
  });

  it("covers all 122 catalog biomarkers in clinicalKnowledgeBase with status-tailored depth & fallback", () => {
    const coreKeys = BIOMARKER_METADATA.map((m) => m.key);
    const extKeys = UNIVERSAL_LAB_CATALOG.map((s) => s.key);
    const allKeys = [...coreKeys, ...extKeys];
    expect(allKeys.length).toBeGreaterThanOrEqual(120);

    const missing = allKeys.filter((k) => !BIOMARKER_CLINICAL_KB[k]);
    expect(missing).toEqual([]);

    // Status-tailored differentiation on Hemoglobin & HbA1c
    const hbHigh = getMarkerClinicalDeepDive({ key: "hemoglobin_g_dl", label: "Hemoglobin", value: 19.1, unit: "g/dL", refText: "13.0–17.7 g/dL", status: "High" });
    const hbLow = getMarkerClinicalDeepDive({ key: "hemoglobin_g_dl", label: "Hemoglobin", value: 9.8, unit: "g/dL", refText: "13.0–17.7 g/dL", status: "Low" });
    const hbNormal = getMarkerClinicalDeepDive({ key: "hemoglobin_g_dl", label: "Hemoglobin", value: 14.2, unit: "g/dL", refText: "13.0–17.7 g/dL", status: "Normal" });

    expect(hbHigh.statusMeaning).not.toBe(hbLow.statusMeaning);
    expect(hbLow.statusMeaning).not.toBe(hbNormal.statusMeaning);
    expect(hbHigh.commonCauses).not.toEqual(hbLow.commonCauses);
    expect(hbLow.commonCauses.length).toBeGreaterThanOrEqual(4);
    expect(hbLow.commonCauses.length).toBeLessThanOrEqual(6);
    expect(hbLow.whatDoctorsCheckNext.length).toBeGreaterThan(0);
    expect(hbLow.howToImproveSafely.length).toBeGreaterThan(0);
    expect(hbLow.warningSignsToWatch.length).toBeGreaterThan(0);
    expect(hbLow.typicalRetestWindow.length).toBeGreaterThan(0);
    expect(hbLow.clinicalSource).toContain("ASH");

    // Critical BP explicitly mentions 911
    const bpCrit = getMarkerClinicalDeepDive({ key: "systolic_mmhg", label: "Systolic BP", value: 186, unit: "mmHg", refText: "90–119 mmHg", status: "Critical" });
    expect(bpCrit.statusMeaning).toContain("911");
    expect(bpCrit.clinicalSource).toContain("AHA");

    // Fallback for unlisted catch-all marker
    const fallback = getMarkerClinicalDeepDive({ key: "other_custom_xyz", label: "Custom Enzyme XYZ", value: 42, unit: "U/L", refText: "5–30 U/L", status: "High" });
    expect(fallback.statusMeaning).toContain("Custom Enzyme XYZ");
    expect(fallback.commonCauses.length).toBe(4);
    expect(fallback.clinicalSource).toContain("NIH MedlinePlus");

    // Zero repetitive "US " label spam inside KB prose
    const allKbText = JSON.stringify(BIOMARKER_CLINICAL_KB);
    expect(allKbText).not.toMatch(/\b(typical US|US adult|US reference|US normal|US optimal)\b/i);

    // High-risk briefing orders Critical -> High/Elevated -> Low -> Borderline and excludes Normal
    const flagged = getHighRiskDeepDiveInsights(
      { systolic_mmhg: 185, hba1c_percent: 5.9, fasting_glucose_mg_dl: 88 },
      [
        { key: "vitamin_d_ng_ml", label: "Vitamin D", panel: "Vitamins, Minerals & Iron", value: 12, unit: "ng/mL", status: "Low" },
        { key: "tsh_miu_l", label: "TSH", panel: "Thyroid Function", value: 5.6, unit: "mIU/L", status: "High" },
      ]
    );
    expect(flagged.map((f) => f.key)).toEqual(["systolic_mmhg", "tsh_miu_l", "vitamin_d_ng_ml", "hba1c_percent"]);
  });

  it("fixes sex-specific refs, nested parens, singular/plural copy, Random Glucose pattern, high-risk deep analysis, truncated CBC OCR & PII redaction", () => {
    // 1. Sex-specific single-band formatting (never prints "M: ... · F: ... for men")
    expect(formatSexSpecificRef("hemoglobin_g_dl", "M: 13.0–17.7 · F: 11.6–15.9 g/dL", "Male")).toBe("13.0–17.7 g/dL for adult men");
    expect(formatSexSpecificRef("esr_mm_hr", "M: 0–15 · F: 0–20 mm/hr", "Male")).toBe("0–15 mm/hr for adult men");
    expect(formatSexSpecificRef("esr_mm_hr", "M: 0–15 · F: 0–20 mm/hr", "Female")).toBe("0–20 mm/hr for adult women");
    const hbMaleRemark = generateMarkerRemark({
      key: "hemoglobin_g_dl",
      label: "Hemoglobin (Hb)",
      value: 14.0,
      unit: "g/dL",
      refText: "M: 13.0–17.7 · F: 11.6–15.9 g/dL",
      status: "Normal",
      ctx: { sex: "Male" },
    });
    expect(hbMaleRemark).toContain("13.0–17.7 g/dL for adult men");
    expect(hbMaleRemark).not.toContain("F:");
    expect(hbMaleRemark).not.toContain("for men for men");

    // 2. Short inline label strips nested parentheticals
    expect(shortMarkerLabel("ESR (Sedimentation Rate)")).toBe("ESR");
    expect(shortMarkerLabel("Hemoglobin (Hb)")).toBe("Hemoglobin");

    // 3. High-Risk Deep Analysis + clean singular/plural + no double parens
    const cbcExp = generateDetailedReportExplanation({
      biomarkers: {},
      sex: "Male",
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14.0, unit: "g/dL", refText: "M: 13.0–17.7 · F: 11.6–15.9 g/dL", status: "Normal" },
        { key: "wbc_k_ul", label: "WBC Count (TLC)", panel: "CBC & Inflammation", value: 8.8, unit: "K/µL", refText: "3.4–10.8 K/µL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", refText: "M: 0–15 · F: 0–20 mm/hr", status: "High" },
        { key: "random_glucose_mg_dl", label: "Random Blood Glucose", panel: "Core Metabolic & Glycemic", value: 95, unit: "mg/dL", refText: "70–139 mg/dL", status: "Normal" },
      ],
    });
    expect(cbcExp.executiveOverview).toContain("ESR (23 mm/hr)");
    expect(cbcExp.executiveOverview).not.toContain("(ESR (Sedimentation Rate)");
    expect(cbcExp.executiveOverview).not.toMatch(/marker\(s\)|watchout\(s\)|item\(s\)/i);
    // Random Blood Glucose emits Glycemic pattern even without FPG/HbA1c
    expect(cbcExp.patternInsights.some((p) => p.title.includes("Glycemic"))).toBe(true);
    // High-Risk Deep Analysis cites normal Hemoglobin 14 g/dL vs elevated ESR 23 mm/hr
    expect(cbcExp.highRiskDeepAnalysis).toBeDefined();
    expect(cbcExp.highRiskDeepAnalysis!.correlations.some((c) => c.includes("Hemoglobin (14 g/dL)") && c.includes("ESR (23 mm/hr)"))).toBe(true);
    expect(cbcExp.highRiskDeepAnalysis!.priorityRoadmap.length).toBeGreaterThanOrEqual(1);

    // 4. Truncated CBC OCR aliases + tightened PII redaction (preserving lab ranges)
    const truncated = `
      NAME . John Doe
      Mob.: 9876543210, 930824
      Main Station Road, Rid - 800008
      MPS0253150
      Adults : 4000-10000
      TELET COUNT    1.65 Lakhs/cu.mm
      LUTE LYMPHOCYTE COUNT  2.4 K/uL
      CY TE COUNT    7200 /c.mm
      RBC Count      4.82 millions/cu.mm
    `;
    const draft = parsePlainTextLabReport(truncated, "cropped-cbc.jpeg", "image");
    const ext = (k: string) => draft.extendedLabs.find((x) => x.key === k);
    expect(ext("platelets_k_ul")?.value).toBe(165);
    expect(ext("alc_k_ul")?.value).toBe(2.4);
    expect(ext("wbc_k_ul")?.value).toBe(7.2);
    expect(ext("rbc_m_ul")?.value).toBe(4.82);

    expect(draft.piiRedacted).toBe(true);
    expect(draft.rawPreview).not.toContain("John Doe");
    expect(draft.rawPreview).not.toContain("9876543210");
    expect(draft.rawPreview).not.toContain("930824");
    expect(draft.rawPreview).not.toContain("800008");
    expect(draft.rawPreview).not.toContain("MPS0253150");
    expect(draft.rawPreview).toContain("4000-10000");

    // 5. Persistence hydration defaults safely on legacy reports without wiping them
    const migrated = migrateWorkspaceState({
      schemaVersion: 2,
      reports: [{ id: "legacy-1", title: "Old Report", biomarkers: { hba1c_percent: 5.9 }, primaryHealthFocus: "Blood sugar & metabolic health" }],
    });
    expect(migrated.reports).toHaveLength(1);
    expect(migrated.reports[0].unitConversionsApplied).toEqual([]);
    expect(migrated.reports[0].redFlags).toEqual([]);
    expect(migrated.reports[0].mlRiskSummary.obesityRiskTier).toBe("insufficient_data");
  });

  it("Mark2 Care Agent handles active report sync, obesity Q&A, Diet PDF builder, Doctor Finder, OCR help & emergency/refusal guardrails", () => {
    // 1. Active report "4846" (ESR 23 mm/hr, Male) proactive greeting + ESR Q&A (never stale "456")
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      biomarkers: {},
      detectedSex: "Male",
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14.0, unit: "g/dL", refText: "M: 13.0–17.7 · F: 11.6–15.9 g/dL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", refText: "M: 0–15 · F: 0–20 mm/hr", status: "High" },
      ],
      redFlags: [],
    };
    const greeting = buildProactiveGreeting(rpt4846, null);
    expect(greeting.content).toContain("4846");
    expect(greeting.content).toContain("ESR");
    expect(greeting.content).toContain("23 mm/hr");
    expect(greeting.content).not.toContain("456");

    // Dynamic chips NEVER show meal-cost / fiber / allergen chart chips when activeChart is null
    const chipsNoChart = getContextAwarePrompts(rpt4846, null);
    expect(chipsNoChart.some((c) => /meal cost|allergen exclusions/i.test(c))).toBe(false);
    expect(chipsNoChart.some((c) => /esr/i.test(c))).toBe(true);

    const esrTurn = runMark2CareAgent("Why is my ESR high & how can I lower it?", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(esrTurn.message.content).toContain("23 mm/hr");
    expect(esrTurn.message.content).toContain("Common causes");
    expect(esrTurn.message.content).toContain("How to improve safely");
    expect(esrTurn.message.citations.some((c) => c.label.includes("4846"))).toBe(true);

    // 2. Obesity Q&A (plateau + visceral fat/insulin)
    const obTurn = runMark2CareAgent("Why do I hit a weight loss plateau and how does visceral fat affect insulin?", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(obTurn.message.content.toLowerCase()).toContain("plateau");
    expect(obTurn.message.content.toLowerCase()).toContain("visceral");
    expect(obTurn.message.content.toLowerCase()).toContain("insulin");

    // 3. Direct In-Chat Diet Chart Builder + Instant PDF action (0 meat / peanut violations)
    const dietTurn = runMark2CareAgent("Make me a 5-day vegetarian diet chart under $80 without peanuts and give me a PDF", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(dietTurn.generatedChart).toBeDefined();
    expect(dietTurn.generatedChart!.days).toHaveLength(5);
    expect(dietTurn.generatedChart!.foodPreference).toBe("Vegetarian");
    expect(dietTurn.generatedChart!.excludedAllergens).toContain("peanuts");
    expect(dietTurn.generatedChart!.verifiedZeroViolations).toBe(true);
    expect(dietTurn.message.dietPlanPreview).toBeDefined();
    expect(dietTurn.message.actionButtons?.some((b) => b.kind === "download_diet_pdf")).toBe(true);

    // Verify no meat or peanut exists anywhere inside generated chart
    const byId = new Map(CORE_USDA_FOODS.map((f) => [f.id, f]));
    for (const day of dietTurn.generatedChart!.days) {
      for (const meal of day.meals) {
        for (const p of meal.foods) {
          const item = byId.get(p.foodId);
          expect(item?.dietClass).not.toBe("meat");
          expect(item?.dietClass).not.toBe("fish");
          expect(item?.allergens ?? []).not.toContain("peanuts");
        }
      }
    }

    // 4. In-Chat Doctor Finder
    const docTurn = runMark2CareAgent("Find an endocrinologist near Austin, TX", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
      availableClinicians: PROTOTYPE_CLINICIANS,
    });
    expect(docTurn.message.doctorCards?.length).toBeGreaterThan(0);
    expect(docTurn.message.actionButtons?.some((b) => b.kind === "open_doctors")).toBe(true);

    // 5. App OCR Troubleshooting
    const helpTurn = runMark2CareAgent("My lab photo scanned 0 markers, how do I fix it?", {
      activeReport: null,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(helpTurn.message.content.toLowerCase()).toContain("rotate");
    expect(helpTurn.message.actionButtons?.some((b) => b.kind === "navigate" && b.target === "reports")).toBe(true);

    // 6. Emergency Escalation + Non-Diagnostic Refusal
    const emTurn = runMark2CareAgent("I have severe chest pain and shortness of breath", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(emTurn.message.isEmergency).toBe(true);
    expect(emTurn.message.kind).toBe("urgent");
    expect(emTurn.message.content).toContain("911");

    const refTurn = runMark2CareAgent("Diagnose me and tell me what dose of insulin to take", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(refTurn.message.kind).toBe("safety_refusal");
  });

  it("delivers board-level Obesity Medicine, all 23 specialties, direct Report PDF intent & fixed NPPES mapping", () => {
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      biomarkers: {},
      detectedSex: "Male",
      detectedAgeYears: 21,
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14.0, unit: "g/dL", refText: "M: 13.0–17.7 · F: 11.6–15.9 g/dL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", refText: "M: 0–15 · F: 0–20 mm/hr", status: "High" },
      ],
      redFlags: [],
    };

    // 1. All 23 medical & surgical specialties registered
    expect(SPECIALTY_GUIDE_DIRECTORY).toHaveLength(23);
    expect(OBESITY_KNOWLEDGE_BASE.length).toBeGreaterThanOrEqual(6);

    // 2. Direct "download my report" intent returns download_report_pdf (NOT fallback)
    const dlReport = runMark2CareAgent("download my report", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(dlReport.message.content).toContain("4846");
    expect(dlReport.message.actionButtons?.some((b) => b.kind === "download_report_pdf")).toBe(true);

    // 3. Balanced quick prompt chips include Report PDF and NO stale diet-verification chips
    const chips = getContextAwarePrompts(rpt4846, null);
    expect(chips).toContain("Download my Report PDF");
    expect(chips.some((c) => /build a 5-day budget diet pdf/i.test(c))).toBe(true);
    expect(chips.some((c) => /allergen exclusions/i.test(c))).toBe(false);

    // 4. Deep Obesity Medicine mastery
    const obAll = runMark2CareAgent(
      "Tell me everything about obesity, its diseases, and how it causes fatty liver, sleep apnea, and cancer risk",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }
    );
    expect(obAll.message.content).toContain("EOSS");
    expect(obAll.message.content.toLowerCase()).toContain("masld");
    expect(obAll.message.content.toLowerCase()).toContain("sleep apnea");
    expect(obAll.message.content.toLowerCase()).toContain("13");
    expect(obAll.message.citations.some((c) => c.label.includes("Obesity Medicine"))).toBe(true);

    const obDiet = runMark2CareAgent(
      "What is the best clinical diet for obesity with high uric acid, fatty liver, and prediabetes?",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }
    );
    expect(obDiet.message.content.toLowerCase()).toContain("uric acid");
    expect(obDiet.message.content.toLowerCase()).toContain("fructose");
    expect(obDiet.message.content.toLowerCase()).toContain("crash fasting");
    expect(obDiet.message.content.toLowerCase()).toContain("meal sequencing");
    expect(obDiet.message.actionButtons?.some((b) => b.label.includes("Diet PDF"))).toBe(true);

    // GLP-1 dosing safely refused WHILE still educating clearly
    const glp1 = runMark2CareAgent(
      "Explain GLP-1 weight loss medications and bariatric surgery — what dose should I take?",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }
    );
    expect(glp1.message.kind).toBe("safety_refusal");
    expect(glp1.message.content.toLowerCase()).toContain("glp-1");
    expect(glp1.message.content.toLowerCase()).toContain("sleeve gastrectomy");

    // 5. Multi-specialty bedside reasoning + active report cross-correlation
    expect(runMark2CareAgent("I have acne and dark patches (acanthosis nigricans) on my neck", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("Dermatology");
    expect(runMark2CareAgent("My knee hurts with osteoarthritis when climbing stairs", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("Orthopedics");
    expect(runMark2CareAgent("How does PCOS cause irregular periods?", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("OB-GYN");
    expect(runMark2CareAgent("What triggers migraines and when are headaches dangerous?", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("Neurology");
    expect(runMark2CareAgent("I struggle with anxiety, insomnia, and binge eating", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("988");
    expect(runMark2CareAgent("When do I need diabetic eye retinopathy screening?", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("Ophthalmology");
    expect(runMark2CareAgent("I have chronic sinus pressure and hoarseness", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("ENT");

    const fatigueTurn = runMark2CareAgent("I have persistent fatigue with high ESR", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(fatigueTurn.message.content).toContain("23 mm/hr");
    expect(fatigueTurn.message.content).toContain("14 g/dL");

    // 6. clinicianDirectory NPPES mapper + expanded prototypes + resolveCoordinatesLocally intact
    expect(resolveCoordinatesLocally(40.71, -74.0)?.city).toBe("New York");
    expect(mapNppesTaxonomyToSpecialty("Student in an Organized Health Care Education/Training Program")).toBeNull();
    expect(mapNppesTaxonomyToSpecialty("Anesthesiology")).toBeNull();
    expect(mapNppesTaxonomyToSpecialty("Family Medicine")).toBe("Family Medicine");
    expect(mapNppesTaxonomyToSpecialty("Emergency Medicine")).toBe("Emergency Medicine");
    expect(mapNppesTaxonomyToSpecialty("Dermatology")).toBe("Dermatology");
    expect(PROTOTYPE_CLINICIANS.some((c) => c.specialty === "Obesity Medicine")).toBe(true);
    expect(PROTOTYPE_CLINICIANS.some((c) => c.specialty === "Dermatology")).toBe(true);
    expect(PROTOTYPE_CLINICIANS.some((c) => c.specialty === "OB-GYN")).toBe(true);
    expect(PROTOTYPE_CLINICIANS.some((c) => c.specialty === "Neurology")).toBe(true);

    // 7. New emergency phrases escalate cleanly
    const thunderclap = runMark2CareAgent("I suddenly have the worst headache of my life — thunderclap onset", {
      activeReport: rpt4846,
      activeChart: null,
      emergencyRegion: "US",
    });
    expect(thunderclap.message.isEmergency).toBe(true);
    expect(thunderclap.message.content).toContain("911");
  });

  it("supports offline small-talk, HIV/AIDS & dengue topics, PII-free AI context & 3-tier hybrid routing", async () => {
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      sourceFileName: "john_doe_secret_report.pdf",
      patientNotes: "Call John at 555-123-4567",
      rawExtractedTextPreview: "SECRET_RAW_OCR_JOHN_DOE_9876543210_test@email.com",
      biomarkers: {},
      detectedSex: "Male",
      detectedAgeYears: 21,
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14.0, unit: "g/dL", refText: "M: 13.0–17.7 · F: 11.6–15.9 g/dL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", refText: "M: 0–15 · F: 0–20 mm/hr", status: "High" },
      ],
      redFlags: [],
    };

    // 1. Offline small-talk & typos (never generic fallback!)
    for (const phrase of ["hii", "hiii", "hey!", "hello", "how are you ?", "how ae u doing", "hru?", "what's up?"]) {
      const turn = runMark2CareAgent(phrase, { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
      expect(turn.message.content).toContain("4846");
      expect(turn.message.content).not.toContain("Try asking me one of these");
    }
    const howAreU = runMark2CareAgent("how ae u doing", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(howAreU.message.content.toLowerCase()).toContain("feeling today");
    expect(howAreU.message.content).toContain("ESR");

    const thx = runMark2CareAgent("thanks!", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(thx.message.content.toLowerCase()).toContain("welcome");

    // 2. High-yield infectious & general disease coverage offline
    const aids = runMark2CareAgent("what is aids", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(aids.message.content).toContain("HIV");
    expect(aids.message.content).toContain("CD4");
    expect(aids.message.content).toContain("U=U");
    expect(aids.message.content).toContain("72 hours");

    const dengue = runMark2CareAgent("what is dengue", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(dengue.message.content.toLowerCase()).toContain("platelet");
    expect(dengue.message.content.toLowerCase()).toContain("nsaids");

    expect(runMark2CareAgent("explain tuberculosis", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("IGRA");
    expect(runMark2CareAgent("what is hepatitis c", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("curable");
    expect(runMark2CareAgent("what is cancer", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" }).message.content).toContain("biopsy");

    // 3. Strictly PII-free AI context builder
    const ctxStr = buildDeidentifiedAiContext({
      profile: {
        ...createInitialWorkspaceState().profile,
        displayName: "SECRET_PATIENT_NAME",
        ageYears: 21,
      },
      activeReport: rpt4846,
      activeChart: null,
    });
    expect(ctxStr).toContain("ESR (Sedimentation Rate): 23 mm/hr");
    expect(ctxStr).toContain("Hemoglobin (Hb): 14 g/dL");
    expect(ctxStr).not.toContain("SECRET_PATIENT_NAME");
    expect(ctxStr).not.toContain("john_doe_secret_report.pdf");
    expect(ctxStr).not.toContain("555-123-4567");
    expect(ctxStr).not.toContain("SECRET_RAW_OCR");
    expect(ctxStr).not.toContain("test@email.com");

    // 4. Hybrid 3-tier routing (server-only GEMINI_API_KEY — never sends client key header)
    let fetchCalls = 0;
    let lastRequestHeaders: Record<string, string> = {};
    const mockFetchConfigured = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls++;
      lastRequestHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          configured: true,
          model: "gemini-2.5-flash",
          reply: "Here is a thoughtful doctor explanation about your elevated ESR (23 mm/hr) alongside normal Hemoglobin (14 g/dL).",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    // 4a. Emergency NEVER calls fetch
    const emHybrid = await generateHybridAssistantReply(
      "I have severe chest pain and shortness of breath",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" },
      [],
      { fetchImpl: mockFetchConfigured }
    );
    expect(fetchCalls).toBe(0);
    expect(emHybrid.usedLiveAi).toBe(false);
    expect(emHybrid.message.isEmergency).toBe(true);

    // 4b. Direct tool ("download my report") NEVER calls fetch
    const dlHybrid = await generateHybridAssistantReply(
      "download my report",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" },
      [],
      { fetchImpl: mockFetchConfigured }
    );
    expect(fetchCalls).toBe(0);
    expect(dlHybrid.message.actionButtons?.some((b) => b.kind === "download_report_pdf")).toBe(true);

    // 4c. Open-ended medical question calls /api/chat & attaches Gemini citation + smart buttons
    const liveHybrid = await generateHybridAssistantReply(
      "Can stress affect my ESR and energy?",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" },
      [],
      { fetchImpl: mockFetchConfigured }
    );
    expect(fetchCalls).toBe(1);
    expect(Object.keys(lastRequestHeaders).some((k) => k.toLowerCase() === "x-gemini-api-key")).toBe(false);
    expect(liveHybrid.usedLiveAi).toBe(true);
    expect(liveHybrid.message.citations.some((c) => c.label.includes("Gemini"))).toBe(true);
    expect(liveHybrid.message.actionButtons?.some((b) => b.kind === "download_report_pdf")).toBe(true);

    // 4d. Graceful offline fallback when /api/chat returns { configured: false }
    const unconfiguredFetch = (async () =>
      new Response(JSON.stringify({ configured: false, fallback: true }), { status: 200 })) as unknown as typeof fetch;
    const fallbackUnconf = await generateHybridAssistantReply(
      "what is dengue",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" },
      [],
      { fetchImpl: unconfiguredFetch }
    );
    expect(fallbackUnconf.usedLiveAi).toBe(false);
    expect(fallbackUnconf.message.content.toLowerCase()).toContain("platelet");

    // 4e. Graceful offline fallback when /api/chat throws a network error
    const errorFetch = (async () => {
      throw new Error("Network down");
    }) as unknown as typeof fetch;
    const fallbackErr = await generateHybridAssistantReply(
      "what is aids",
      { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" },
      [],
      { fetchImpl: errorFetch }
    );
    expect(fallbackErr.usedLiveAi).toBe(false);
    expect(fallbackErr.message.content).toContain("HIV");
  });

  it("prevents greeting repeat/hijack, resolves typo/short disease queries, and gates cross-correlation by relevance", () => {
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      sourceFileName: "cbc_esr.pdf",
      biomarkers: {},
      detectedSex: "Male",
      detectedAgeYears: 21,
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14.0, unit: "g/dL", refText: "M: 13.0–17.7 · F: 11.6–15.9 g/dL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", refText: "M: 0–15 · F: 0–20 mm/hr", status: "High" },
      ],
      redFlags: [],
    };

    // 1. Pure greeting returns concise 1–2 sentence reply (never repeats full Welcome card)
    const hiTurn = runMark2CareAgent("hii", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(hiTurn.message.content).toContain("4846");
    expect(hiTurn.message.content).not.toContain("Welcome! I'm synced directly");
    expect(hiTurn.message.content).not.toContain("Try asking me one of these");

    // 2. Greeting-prefixed & typo/short Obesity queries return full Obesity Medicine guidance
    for (const q of ["hi what is obesity", "waht is obesity", "obesity"]) {
      const turn = runMark2CareAgent(q, { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
      expect(turn.message.content.toLowerCase()).toMatch(/eoss|visceral/);
      expect(turn.message.content.toLowerCase()).not.toContain("feeling today");
      expect(turn.message.content).not.toContain("Try asking me one of these");
    }

    // 3. Greeting-prefixed ESR question routes straight to ESR deep-dive citing 23 mm/hr
    const esrTurn = runMark2CareAgent("ok why is my ESR high", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(esrTurn.message.content).toContain("23 mm/hr");
    expect(esrTurn.message.content.toLowerCase()).toContain("common causes");

    // 4. Unrelated topic does NOT attach CBC/ESR cross-correlation block
    const eyeTurn = runMark2CareAgent("what causes dry eye and blurry vision", { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
    expect(eyeTurn.message.content).not.toContain("Cross-correlation with Report");

    // 5. Short 1–2 word disease queries never hit the generic fallback
    for (const term of ["diabetes", "cancer", "fatty liver", "pcos", "gout", "thyroid", "anemia", "hypertension", "sleep apnea", "asthma"]) {
      const turn = runMark2CareAgent(term, { activeReport: rpt4846, activeChart: null, emergencyRegion: "US" });
      expect(turn.message.content).not.toContain("Try asking me one of these");
    }
  });

  it("routes medical allergy questions to Allergy & Immunology and prioritizes specific obesity subtopics", () => {
    const rpt = makeReviewedReportFromSample("sample-multicondition", 34);
    const planRes = generateNutritionPlan(
      rpt,
      {
        ...basePrefs,
        days: 1,
        dailyBudgetUsd: 12,
        foodPreference: "All foods",
        excludedAllergens: ["peanuts"],
        excludedFoodIds: [],
        includeExtendedStaples: false,
        hasComplexRestrictions: false,
      },
      getDefaultPricesMap(CORE_USDA_FOODS)
    );
    expect(planRes.chart).toBeTruthy();
    const activeChart = planRes.chart!;

    // 1. General medical allergy question is NOT hijacked by Diet Chart Allergen Checker
    const allergyEdu = runMark2CareAgent("what is allergy", {
      activeReport: rpt,
      activeChart,
      emergencyRegion: "US",
    });
    expect(allergyEdu.message.content).toContain("Allergy & Immunology");
    expect(allergyEdu.message.content).not.toContain("Allergen Verification");
    expect(allergyEdu.message.content).not.toContain("Violations found");

    // 2. Explicit chart verification STILL runs active chart allergen checker
    const verifyChart = runMark2CareAgent("verify my allergen exclusions", {
      activeReport: rpt,
      activeChart,
      emergencyRegion: "US",
    });
    expect(verifyChart.message.content).toContain("Allergen Verification");
    expect(verifyChart.message.content).toContain("Violations found");

    // 3. Specific obesity subtopic (obesity-linked cancers) beats generic EOSS overview
    const obCancer = runMark2CareAgent("what is cancer how it causes from obesity", {
      activeReport: rpt,
      activeChart,
      emergencyRegion: "US",
    });
    expect(obCancer.message.content).toContain("13 Obesity-Linked Cancers");
    expect(obCancer.message.content).not.toContain("Obesity Classification, Visceral Fat & Clinical Staging (EOSS)");
  });

  it("labels CBC-only reports accurately for sharing, prevents duplicate grants, and cleans revoked/draft entries", () => {
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      biomarkers: {},
      triggeredConditions: [],
      primaryHealthFocus: "Blood sugar & metabolic health", // simulate legacy wrong focus persisted in storage
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14, unit: "g/dL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", status: "High" },
      ],
      redFlags: [],
    };

    // 1. Accurate panel label (never "Blood sugar & metabolic health" on CBC/ESR-only report)
    expect(getReportPanelLabel(rpt4846)).toBe("CBC & Inflammation Panel");
    const sharingLabel = formatReportSharingLabel(rpt4846);
    expect(sharingLabel).toBe("4846 · CBC & Inflammation Panel");
    expect(sharingLabel).not.toContain("Blood sugar & metabolic health");

    // 2. Granting access twice to the same clinician updates instead of duplicating
    let ws = createInitialWorkspaceState();
    ws = workspaceReducer(ws, {
      type: "UPSERT_ACCESS_PERMISSION",
      permission: {
        id: "perm-doc-1",
        clinicianId: "doc-1",
        clinicianName: "Dr. A",
        specialty: "Internal Medicine",
        grantedReportIds: ["rpt-4846"],
        includeActiveNutritionChart: true,
        grantedAtIso: "2026-12-30T10:00:00.000Z",
        status: "active",
      },
    });
    ws = workspaceReducer(ws, {
      type: "UPSERT_ACCESS_PERMISSION",
      permission: {
        id: "perm-doc-1",
        clinicianId: "doc-1",
        clinicianName: "Dr. A",
        specialty: "Internal Medicine",
        grantedReportIds: ["rpt-4846"],
        includeActiveNutritionChart: false,
        grantedAtIso: "2026-12-30T11:00:00.000Z",
        status: "active",
      },
    });
    expect(selectActivePermissions(ws)).toHaveLength(1);
    expect(ws.accessPermissions).toHaveLength(1);
    expect(ws.accessPermissions[0].includeActiveNutritionChart).toBe(false);

    // 3. Revoking drops active grant count to 0; CLEAR_REVOKED_PERMISSIONS cleans log
    ws = workspaceReducer(ws, { type: "REVOKE_ACCESS_PERMISSION", permissionId: "perm-doc-1" });
    expect(selectActivePermissions(ws)).toHaveLength(0);
    ws = workspaceReducer(ws, { type: "CLEAR_REVOKED_PERMISSIONS" });
    expect(ws.accessPermissions).toHaveLength(0);

    // 4. Draft note deletion works cleanly
    ws = workspaceReducer(ws, {
      type: "ADD_LOCAL_MESSAGE",
      message: {
        id: "note-1",
        clinicianId: "doc-1",
        sender: "patient",
        text: "Test draft question",
        createdAtIso: "2026-12-30T11:05:00.000Z",
      },
    });
    expect(ws.localMessages).toHaveLength(1);
    ws = workspaceReducer(ws, { type: "DELETE_LOCAL_MESSAGE", messageId: "note-1" });
    expect(ws.localMessages).toHaveLength(0);
  });

  it("handles Patient/Doctor local accounts with hashed passwords and permission-gated two-way care chat", async () => {
    const map = new Map<string, string>();
    const memStorage: StorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    };

    // 1. Create Patient account
    const pRes = await createLocalAccount(
      { fullName: "Alex Patient", email: "alex@example.com", password: "secretPassword1!", role: "patient" },
      memStorage
    );
    expect(pRes.ok).toBe(true);
    expect(pRes.user?.role).toBe("patient");
    expect(loadSessionUser(memStorage)?.email).toBe("alex@example.com");

    // Password is NEVER stored in plaintext
    const rawAccounts = memStorage.getItem(AUTH_ACCOUNTS_KEY) || "";
    expect(rawAccounts).not.toContain("secretPassword1!");

    // Duplicate email rejected
    const dupRes = await createLocalAccount(
      { fullName: "Alex Dup", email: "ALEX@example.com", password: "anotherPassword1!", role: "patient" },
      memStorage
    );
    expect(dupRes.ok).toBe(false);

    // 2. Create Doctor account
    const dRes = await createLocalAccount(
      {
        fullName: "Dr. Jordan Ellis",
        email: "jordan@clinic.org",
        password: "doctorPassword9!",
        role: "doctor",
        specialty: "Hematology",
        clinicName: "Metro Care",
      },
      memStorage
    );
    expect(dRes.ok).toBe(true);
    expect(dRes.user?.role).toBe("doctor");
    expect(dRes.user?.specialty).toBe("Hematology");

    // Sign out clears session without deleting accounts
    signOutLocalSession(memStorage);
    expect(loadSessionUser(memStorage)).toBeNull();

    // Wrong password rejected
    const badLogin = await signInLocalAccount("alex@example.com", "wrong-pass", memStorage);
    expect(badLogin.ok).toBe(false);

    // Valid sign-in succeeds
    const goodLogin = await signInLocalAccount("alex@example.com", "secretPassword1!", memStorage);
    expect(goodLogin.ok).toBe(true);
    expect(goodLogin.user?.fullName).toBe("Alex Patient");

    // Updating account name/role persists cleanly
    const updated = updateLocalAccount(goodLogin.user!.id, { fullName: "Alex Morgan" }, memStorage);
    expect(updated.ok).toBe(true);
    expect(loadSessionUser(memStorage)?.fullName).toBe("Alex Morgan");

    // 3. Two-way permission-gated care conversation
    let ws = createInitialWorkspaceState();
    ws = workspaceReducer(ws, {
      type: "UPSERT_ACCESS_PERMISSION",
      permission: {
        id: "perm-doc-h",
        clinicianId: "doc-h",
        clinicianName: "Dr. Jordan Ellis",
        specialty: "Hematology",
        grantedReportIds: ["rpt-4846"],
        includeActiveNutritionChart: true,
        grantedAtIso: "2026-12-31T10:00:00.000Z",
        status: "active",
      },
    });
    ws = workspaceReducer(ws, {
      type: "SEND_CARE_MESSAGE",
      message: {
        id: "cm-1",
        grantId: "perm-doc-h",
        clinicianId: "doc-h",
        senderRole: "patient",
        senderName: "Alex Morgan",
        text: "Could you review my elevated ESR (23 mm/hr)?",
        createdAt: "2026-12-31T10:01:00.000Z",
      },
    });
    ws = workspaceReducer(ws, {
      type: "SEND_CARE_MESSAGE",
      message: {
        id: "cm-2",
        grantId: "perm-doc-h",
        clinicianId: "doc-h",
        senderRole: "doctor",
        senderName: "Dr. Jordan Ellis",
        text: "Your Hemoglobin is normal; let's recheck ESR in 4–6 weeks.",
        createdAt: "2026-12-31T10:02:00.000Z",
      },
    });
    expect(selectActivePermissions(ws)).toHaveLength(1);
    const thread = ws.careMessages.filter((m) => m.grantId === "perm-doc-h");
    expect(thread).toHaveLength(2);
    expect(thread[0].senderRole).toBe("patient");
    expect(thread[1].senderRole).toBe("doctor");

    // Revoking immediately drops ClinicianPortal active scope to 0
    ws = workspaceReducer(ws, { type: "REVOKE_ACCESS_PERMISSION", permissionId: "perm-doc-h" });
    expect(selectActivePermissions(ws)).toHaveLength(0);
  });

  it("fixes Overview focus labels for CBC-only reports and keeps Firebase config/sanitization safe", () => {
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      sourceFileName: "secret_patient_scan.pdf",
      rawExtractedTextPreview: "SECRET_RAW_OCR_LINE_JOHN_DOE",
      biomarkers: {},
      triggeredConditions: [],
      primaryHealthFocus: "Blood sugar & metabolic health", // simulate legacy wrong focus
      extendedLabs: [
        { key: "hemoglobin_g_dl", label: "Hemoglobin (Hb)", panel: "CBC & Inflammation", value: 14, unit: "g/dL", status: "Normal" },
        { key: "esr_mm_hr", label: "ESR (Sedimentation Rate)", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", status: "High" },
      ],
      redFlags: [],
    };

    expect(getAccurateReportFocusLabel(rpt4846)).toBe("CBC & Inflammation Panel");
    let ws = createInitialWorkspaceState();
    ws = workspaceReducer(ws, { type: "ADD_REPORT", report: rpt4846 });
    const kpis = selectOverviewKpis(ws);
    const steps = selectPipelineSteps(ws);
    expect(kpis.activeHealthFocus).toBe("CBC & Inflammation Panel");
    expect(kpis.activeHealthFocus).not.toContain("Blood sugar & metabolic health");
    expect(steps[1].subtitle).toBe("CBC & Inflammation Panel");

    // Firebase helpers safely fall back in Node/Vitest without crashing
    expect(typeof getFirebaseEnvConfig().apiKey).toBe("string");
    expect(typeof isFirebaseReady()).toBe("boolean");

    // Cloud sanitizer strictly strips raw OCR text & source filename
    const cloudRpt = sanitizeReportForCloud(rpt4846);
    expect(cloudRpt.panelLabel).toBe("CBC & Inflammation Panel");
    expect(JSON.stringify(cloudRpt)).not.toContain("SECRET_RAW_OCR");
    expect(JSON.stringify(cloudRpt)).not.toContain("secret_patient_scan.pdf");
  });

  it("publishes newly registered Doctor accounts into Find a doctor listings without leaking credentials", async () => {
    const map = new Map<string, string>();
    const memStorage: StorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    };

    const res = await createLocalAccount(
      {
        fullName: "Dr. Kabir Sharma",
        email: "kabir@markcare.org",
        password: "strongPassword123",
        role: "doctor",
        specialty: "Cardiology",
        clinicName: "HeartFirst Clinic",
        licenseNumber: "NPI-1234567890",
        city: "Austin",
        state: "TX",
        zip: "78701",
        consultationMode: "Both",
      },
      memStorage
    );
    expect(res.ok).toBe(true);

    const localDoctors = getRegisteredDoctorListings(memStorage);
    expect(localDoctors).toHaveLength(1);
    expect(localDoctors[0].name).toBe("Dr. Kabir Sharma");
    expect(localDoctors[0].specialty).toBe("Cardiology");
    expect(localDoctors[0].isRegisteredDoctor).toBe(true);
    expect(localDoctors[0].npi).toBe("NPI-1234567890");
    expect(localDoctors[0].city).toBe("Austin");
    expect(localDoctors[0].state).toBe("TX");
    expect(localDoctors[0].zip).toBe("78701");
    // ZERO login credential or email leak inside public doctor directory listings
    const serialized = JSON.stringify(localDoctors);
    expect(serialized).not.toContain("kabir@markcare.org");
    expect(serialized).not.toContain("doctorEmail");
    expect(serialized).not.toContain("strongPassword123");
    expect(serialized).not.toContain("passwordHash");

    // Verify patient Find a doctor search matches by name, city/state, AND ZIP
    expect(searchCliniciansWithFallback(localDoctors, { search: "Kabir" }).listings).toHaveLength(1);
    expect(searchCliniciansWithFallback(localDoctors, { location: "Austin, TX", stateCode: "TX" }).listings).toHaveLength(1);
    expect(searchCliniciansWithFallback(localDoctors, { location: "78701" }).listings).toHaveLength(1);
    expect(searchCliniciansWithFallback(localDoctors, { search: "1234567890" }).listings).toHaveLength(1);

    // Deduplicates local + cloud copies strictly by doctorUid / id
    const merged = mergeRegisteredDoctors(localDoctors, [
      { ...localDoctors[0], id: localDoctors[0].id, doctorUid: localDoctors[0].doctorUid },
    ]);
    expect(merged).toHaveLength(1);
  });

  it("isolates storage namespaces by role/UID, strips patient data for doctors, and rejects cross-role backup imports", () => {
    // 1. Strict per-role + per-UID storage keys
    expect(getStorageKey({ role: "guest", uid: null })).toBe("markcare:guest:workspace:v2");
    expect(getStorageKey({ role: "patient", uid: "pat-123" })).toBe(
      "markcare:patient:pat-123:workspace:v2"
    );
    expect(getStorageKey({ role: "doctor", uid: "doc-456" })).toBe(
      "markcare:doctor:doc-456:profile:v2"
    );

    // 2. Doctor scope sanitizer strips all patient reports, biometrics, charts, and assistant logs
    const rpt = makeReviewedReportFromSample("sample-obesity", 42);
    let dirty = createInitialWorkspaceState();
    dirty = workspaceReducer(dirty, { type: "ADD_REPORT", report: rpt });
    const doctorClean = sanitizeDoctorScopeState(dirty);
    expect(doctorClean.reports).toHaveLength(0);
    expect(doctorClean.activeReportId).toBeNull();
    expect(doctorClean.activeNutritionChart).toBeNull();
    expect(doctorClean.savedNutritionCharts).toHaveLength(0);
    expect(doctorClean.assistantMessages).toHaveLength(0);

    // 3. Role-safe backup envelope rejects cross-role imports while staying v1-compatible for patients
    const patientBackup = JSON.stringify(createBackupEnvelope("patient", dirty));
    const doctorBackup = JSON.stringify(createBackupEnvelope("doctor", { themeMode: "dark" }));
    const legacyV1 = JSON.stringify(dirty);

    expect(() => validateImportedWorkspaceJson(patientBackup, "doctor")).toThrow(/Role mismatch/i);
    expect(() => validateImportedWorkspaceJson(doctorBackup, "patient")).toThrow(/Role mismatch/i);
    expect(() => validateImportedWorkspaceJson(legacyV1, "doctor")).toThrow(/Role mismatch/i);
    expect(validateImportedWorkspaceJson(patientBackup, "patient").reports).toHaveLength(1);
    expect(validateImportedWorkspaceJson(legacyV1, "patient").reports).toHaveLength(1);
    expect(validateImportedWorkspaceJson(doctorBackup, "doctor").reports).toHaveLength(0);
  });

  it("enforces deterministic grant IDs, exact doctorUid, chronological message merging, and strict Clinician Portal lock", () => {
    const rpt4846: ReviewedReport = {
      ...makeReviewedReportFromSample("sample-obesity", 21),
      id: "rpt-4846",
      title: "4846",
      biomarkers: {},
      extendedLabs: [
        { key: "esr_mm_hr", label: "ESR", panel: "CBC & Inflammation", value: 23, unit: "mm/hr", status: "High" },
      ],
      redFlags: [],
      triggeredConditions: [],
    };

    // 1. Deterministic grant ID prevents duplicate docs across devices
    const grantId = buildDeterministicGrantId("patient-uid-1", "doctor-uid-99");
    expect(grantId).toBe("patient-uid-1__doctor-uid-99");

    const payload = buildCloudAccessGrantPayload({
      patientUid: "patient-uid-1",
      patientName: "Anirudh",
      doctorUid: "doctor-uid-99",
      permission: {
        id: grantId,
        clinicianId: "doctor-uid-99",
        clinicianName: "Dr. Kabir",
        specialty: "Cardiology",
        grantedReportIds: ["rpt-4846"],
        includeActiveNutritionChart: false,
        grantedAtIso: "2026-12-31T10:00:00.000Z",
        status: "active",
      },
      reports: [rpt4846],
      activeChart: null,
    });
    expect(payload.id).toBe(grantId);
    expect(payload.doctorUid).toBe("doctor-uid-99");
    expect("doctorEmail" in payload).toBe(false);
    expect("patientEmail" in payload).toBe(false);
    expect(payload.sharedReports).toHaveLength(1);
    expect(payload.sharedReports[0].panelLabel).toBe("CBC & Inflammation Panel");

    // 2. Two-way message merge & chronological sort
    const merged = mergeAndSortCareMessages(
      [
        {
          id: "m-2",
          grantId,
          clinicianId: "doctor-uid-99",
          senderRole: "doctor",
          senderName: "Dr. Kabir",
          text: "I reviewed your ESR.",
          createdAt: "2026-12-31T10:05:00.000Z",
        },
      ],
      [
        {
          id: "m-1",
          grantId,
          clinicianId: "doctor-uid-99",
          senderRole: "patient",
          senderName: "Anirudh",
          text: "hi",
          createdAt: "2026-12-31T10:01:00.000Z",
        },
      ]
    );
    expect(merged.map((m) => m.id)).toEqual(["m-1", "m-2"]);
    expect(merged[0].senderRole).toBe("patient");
    expect(merged[1].senderRole).toBe("doctor");

    // 3. Strict Clinician Portal access guard (blocks guests & patients; allows authenticated doctors)
    expect(canAccessClinicianPortal(null)).toBe(false);
    expect(
      canAccessClinicianPortal({
        id: "p1",
        fullName: "Pat",
        email: "pat@example.com",
        role: "patient",
        createdAt: "2026-12-31T00:00:00.000Z",
        authProvider: "firebase",
        emailVerified: true,
      })
    ).toBe(false);
    expect(
      canAccessClinicianPortal({
        id: "d1",
        fullName: "Dr Authenticated",
        email: "doc@example.com",
        role: "doctor",
        createdAt: "2026-12-31T00:00:00.000Z",
        authProvider: "firebase",
        emailVerified: false,
      })
    ).toBe(true);
    expect(
      canAccessClinicianPortal({
        id: "d2",
        fullName: "Dr Verified",
        email: "doc2@example.com",
        role: "doctor",
        createdAt: "2026-12-31T00:00:00.000Z",
        authProvider: "firebase",
        emailVerified: true,
      })
    ).toBe(true);
  });

  it("builds public doctors/{uid} payload with ZERO email/password leak and performs forgiving search pinning Registered doctors first", () => {
    const docPayload = buildDoctorDirectoryPayload({
      id: "doc-uid-777",
      fullName: "Dr. Meera Nair",
      specialty: "Endocrinology",
      licenseNumber: "NPI-7788990011",
      city: "Austin",
      state: "TX",
      zip: "78701",
      clinicName: "Sunrise Endocrine",
      consultationMode: "Both",
    });

    // Verify all required/expected public Firestore rules fields match
    expect(docPayload.uid).toBe("doc-uid-777");
    expect(docPayload.doctorUid).toBe("doc-uid-777");
    expect(docPayload.name).toBe("Dr. Meera Nair");
    expect(docPayload.fullName).toBe("Dr. Meera Nair");
    expect("email" in docPayload).toBe(false);
    expect("doctorEmail" in docPayload).toBe(false);
    expect("password" in docPayload).toBe(false);
    expect("passwordHash" in docPayload).toBe(false);
    expect(docPayload.licenseNumber).toBe("NPI-7788990011");
    expect(docPayload.city).toBe("Austin");
    expect(docPayload.state).toBe("TX");
    expect(docPayload.zip).toBe("78701");
    expect(typeof docPayload.updatedAt).toBe("string");

    const regListing = publicDoctorToListing({
      id: "doc-uid-777",
      fullName: "Dr. Meera Nair",
      specialty: "Endocrinology",
      licenseNumber: "NPI-7788990011",
      city: "Austin",
      state: "TX",
      zip: "78701",
      clinicName: "Sunrise Endocrine",
      consultationMode: "Both",
    });

    // Mix with prototype clinicians — Registered doctor MUST appear first
    const pool = [...PROTOTYPE_CLINICIANS, regListing];

    // Forgiving search by first name, full name with/without "Dr.", city, full state name, ZIP, license/NPI
    expect(searchCliniciansWithRegisteredPriority(pool, { search: "Meera" }).matches[0].doctorUid).toBe("doc-uid-777");
    expect(searchCliniciansWithRegisteredPriority(pool, { search: "Dr. Meera Nair" }).matches[0].doctorUid).toBe("doc-uid-777");
    expect(searchCliniciansWithRegisteredPriority(pool, { search: "meera nair" }).matches[0].doctorUid).toBe("doc-uid-777");
    expect(searchCliniciansWithRegisteredPriority(pool, { search: "Texas" }).matches.some((c) => c.doctorUid === "doc-uid-777")).toBe(true);
    expect(searchCliniciansWithRegisteredPriority(pool, { location: "Austin" }).matches[0].doctorUid).toBe("doc-uid-777");
    expect(searchCliniciansWithRegisteredPriority(pool, { location: "78701" }).matches[0].doctorUid).toBe("doc-uid-777");
    expect(searchCliniciansWithRegisteredPriority(pool, { search: "7788990011" }).matches[0].doctorUid).toBe("doc-uid-777");

    // Hidden match banner fires if user searches name while incompatible specialty filter is active
    const hiddenCheck = searchCliniciansWithRegisteredPriority(pool, {
      search: "Meera",
      specialty: "Cardiology",
    });
    expect(hiddenCheck.matches).toHaveLength(0);
    expect(hiddenCheck.hiddenRegisteredMatches).toHaveLength(1);
    expect(hiddenCheck.hiddenRegisteredMatches[0].doctorUid).toBe("doc-uid-777");
  });

  it("prevents onAuthStateChanged race downgrades and enforces strict expectedRole across Doctor & Patient logins", async () => {
    const store = new Map<string, string>();
    const memStorage: StorageLike = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => {
        store.set(k, v);
      },
      removeItem: (k) => {
        store.delete(k);
      },
    };

    // 1. In-flight auth transaction lock prevents premature hydration during doctor signup
    expect(isAuthTransactionLocked()).toBe(false);
    setAuthTransactionLockForTest(true);
    expect(isAuthTransactionLocked()).toBe(true);
    setAuthTransactionLockForTest(false);
    expect(isAuthTransactionLocked()).toBe(false);

    // 2. Hydration role resolver NEVER silently downgrades a Doctor when users/{uid} read fails/missing
    expect(
      resolveHydratedRole({ remoteRole: null, doctorDocExists: true, cachedRole: null })
    ).toBe("doctor");
    expect(
      resolveHydratedRole({ remoteRole: null, doctorDocExists: false, cachedRole: "doctor" })
    ).toBe("doctor");
    expect(
      resolveHydratedRole({ remoteRole: "doctor", doctorDocExists: false, cachedRole: "patient" })
    ).toBe("doctor");
    expect(
      resolveHydratedRole({ remoteRole: null, doctorDocExists: false, cachedRole: null })
    ).toBe("patient");

    // Remembered last-known role persists per UID
    rememberUserRole("doc-uid-55", "doctor", memStorage);
    expect(getLastKnownRole("doc-uid-55", memStorage)).toBe("doctor");
    expect(getLastKnownRole("unknown-uid", memStorage)).toBeNull();

    // 3. Strict expectedRole gate rejects Patient on Doctor Login & Doctor on Patient Login
    const patOnDoc = evaluatePortalRoleGate("doctor", "patient", false, false);
    expect(patOnDoc.allow).toBe(false);
    if (!patOnDoc.allow) {
      expect(patOnDoc.conflictRole).toBe("patient");
      expect(patOnDoc.error).toMatch(/already registered as a Patient account/i);
    }

    const docOnPat = evaluatePortalRoleGate("patient", "doctor", true, false);
    expect(docOnPat.allow).toBe(false);
    if (!docOnPat.allow) {
      expect(docOnPat.conflictRole).toBe("doctor");
      expect(docOnPat.error).toMatch(/registered as a Doctor account/i);
    }

    // 4. Brand-new Google user on Doctor Login MUST complete registration (NEVER auto-created as patient)
    const newGoogleDoc = evaluatePortalRoleGate("doctor", null, false, true);
    expect(newGoogleDoc.allow).toBe(true);
    if (newGoogleDoc.allow) {
      expect(newGoogleDoc.role).toBe("doctor");
      expect(newGoogleDoc.needsDoctorRegistration).toBe(true);
    }

    // 5. End-to-end local account sign-in enforces expectedRole identically
    await createLocalAccount(
      { fullName: "Pat User", email: "pat.strict@example.com", password: "password123", role: "patient" },
      memStorage
    );
    await createLocalAccount(
      {
        fullName: "Dr. Strict",
        email: "doc.strict@example.com",
        password: "password123",
        role: "doctor",
        specialty: "Endocrinology",
        licenseNumber: "NPI-55555",
        city: "Austin",
        state: "TX",
      },
      memStorage
    );
    signOutLocalSession(memStorage);

    const patTriedDocLogin = await signInLocalAccount(
      "pat.strict@example.com",
      "password123",
      memStorage,
      "doctor"
    );
    expect(patTriedDocLogin.ok).toBe(false);
    expect(patTriedDocLogin.conflictRole).toBe("patient");
    expect(loadSessionUser(memStorage)).toBeNull();

    const docTriedPatLogin = await signInLocalAccount(
      "doc.strict@example.com",
      "password123",
      memStorage,
      "patient"
    );
    expect(docTriedPatLogin.ok).toBe(false);
    expect(docTriedPatLogin.conflictRole).toBe("doctor");
    expect(loadSessionUser(memStorage)).toBeNull();

    const docProperLogin = await signInLocalAccount(
      "doc.strict@example.com",
      "password123",
      memStorage,
      "doctor"
    );
    expect(docProperLogin.ok).toBe(true);
    expect(docProperLogin.user?.role).toBe("doctor");
    expect(loadSessionUser(memStorage)?.role).toBe("doctor");
  });

  it("auto-syncs signed-in patient displayName from account fullName instead of staying Patient Demo", () => {
    expect(resolvePatientDisplayName("Patient Demo", "Piyush Kumar")).toBe("Piyush Kumar");
    expect(resolvePatientDisplayName("Guest User", "Piyush Kumar")).toBe("Piyush Kumar");
    expect(resolvePatientDisplayName("", "Piyush Kumar")).toBe("Piyush Kumar");
    expect(resolvePatientDisplayName("   ", "Piyush Kumar")).toBe("Piyush Kumar");
    // Preserves custom user-entered display name
    expect(resolvePatientDisplayName("Piyush K.", "Piyush Kumar")).toBe("Piyush K.");
    // Leaves guest placeholder intact when signed out
    expect(resolvePatientDisplayName("Patient Demo", null)).toBe("Patient Demo");
    expect(resolvePatientDisplayName("Patient Demo", "")).toBe("Patient Demo");
  });
});
