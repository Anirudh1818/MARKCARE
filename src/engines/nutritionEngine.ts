import { EXTENDED_PLANT_STAPLES } from "../data/extendedFoods";
import { MEAL_TEMPLATES, type MealTemplate } from "../data/mealTemplates";
import { CORE_USDA_FOODS } from "../data/usdaFoods";
import type {
  AllergenTag,
  FoodCatalogItem,
  FoodPreference,
  MealSlot,
  NutritionChart,
  NutritionPlanResult,
  NutritionPreferences,
  PlannedDay,
  PlannedFoodPortion,
  PlannedMeal,
  ReviewedReport,
} from "../types/mark2";
import { DIET_SOURCE_URLS, evaluateDietTriggers } from "./dietTriggerEngine";

const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];

export interface ReportNutritionAnalysis {
  strategyTitle: string;
  primaryFocusLabel: string;
  isBalancedMaintenance: boolean;
  renalSafetyOverride: boolean;
  hasLipidInflammationFocus: boolean;
  hasUricAcidFocus: boolean;
  hasGlycemicFocus: boolean;
  hasBpDashFocus: boolean;
  hasObesityFocus: boolean;
  hasLiverFocus: boolean;
  hasThyroidFocus: boolean;
  hasMicronutrientFocus: boolean;
  hasLowHbFocus: boolean;
  nutrientTargets: {
    fiberMinG: number;
    sodiumMaxMg: number;
    potassiumGoalMg: number | null;
    addedSugarMaxG: number;
    hydrationLiters: string;
    proteinMinG: number;
  };
  topPriorities: string[];
  reasoningBullets: string[];
  safetyNotes: string[];
}

function getExtVal(report: ReviewedReport | null, key: string): number | null {
  const found = report?.extendedLabs?.find((x) => x.key === key && x.valueType !== "qualitative");
  return found ? found.value : null;
}

function getExtDisplay(report: ReviewedReport | null, key: string): string | null {
  const found = report?.extendedLabs?.find((x) => x.key === key);
  return found ? (found.displayValue ?? String(found.value)) : null;
}

/**
 * Deep multi-panel biomarker analyzer bridging ALL extracted lab panels directly
 * into personalized food scoring, nutrient targets, and safety guardrails.
 */
export function analyzeReportForNutrition(report: ReviewedReport | null): ReportNutritionAnalysis {
  const bm = report?.biomarkers ?? {};
  const trigger = evaluateDietTriggers(bm);
  const focusSet = new Set(trigger.triggeredConditions.map((t) => t.dietPlanId));

  const tc = getExtVal(report, "total_cholesterol_mg_dl");
  const hsCrp = getExtVal(report, "hs_crp_mg_l");
  const uric = getExtVal(report, "uric_acid_mg_dl");
  const egfr = getExtVal(report, "egfr_ml_min");
  const creat = getExtVal(report, "creatinine_mg_dl");
  const urineProt = getExtDisplay(report, "urine_protein");
  const urineCryst = getExtDisplay(report, "urine_crystals");
  const tsh = getExtVal(report, "tsh_miu_l");
  const vitD = getExtVal(report, "vitamin_d_ng_ml");
  const vitB12 = getExtVal(report, "vitamin_b12_pg_ml");
  const hb = getExtVal(report, "hemoglobin_g_dl");
  const ast = getExtVal(report, "ast_u_l");
  const alt = getExtVal(report, "alt_u_l");
  const alp = getExtVal(report, "alp_u_l");
  const ggt = getExtVal(report, "ggt_u_l");
  const rbs = getExtVal(report, "random_glucose_mg_dl");

  const hasObesityFocus = focusSet.has("plan_obesity_weight_care");
  const hasBpDashFocus = focusSet.has("plan_high_blood_pressure");
  const hasGlycemicFocus =
    focusSet.has("plan_blood_sugar_metabolic") || (rbs !== null && rbs >= 140);
  const hasLipidInflammationFocus =
    (tc !== null && tc >= 200) ||
    (typeof bm.ldl_mg_dl === "number" && bm.ldl_mg_dl >= 130) ||
    (typeof bm.triglycerides_mg_dl === "number" && bm.triglycerides_mg_dl >= 150) ||
    (hsCrp !== null && hsCrp > 3.0);
  const hasUricAcidFocus =
    (uric !== null && uric > 7.0) ||
    Boolean(urineCryst && !/^(nil|negative|absent|none)$/i.test(urineCryst));
  const renalSafetyOverride =
    (egfr !== null && egfr < 60) ||
    (typeof bm.potassium_mmol_l === "number" && bm.potassium_mmol_l > 5.1) ||
    (creat !== null && creat > 1.27) ||
    Boolean(urineProt && /trace|present|positive|1\+|2\+|3\+|4\+/i.test(urineProt));
  const hasThyroidFocus = tsh !== null && (tsh < 0.4 || tsh > 4.5);
  const hasMicronutrientFocus =
    (vitD !== null && vitD < 30) || (vitB12 !== null && vitB12 < 250);
  const hasLowHbFocus = hb !== null && hb < 12.0;
  const hasLiverFocus =
    (ast !== null && ast > 40) ||
    (alt !== null && alt > 44) ||
    (alp !== null && alp > 121) ||
    (ggt !== null && ggt > 65);

  const isBalancedMaintenance =
    trigger.triggeredConditions.length === 0 &&
    !hasLipidInflammationFocus &&
    !hasGlycemicFocus &&
    !hasUricAcidFocus &&
    !renalSafetyOverride &&
    !hasLiverFocus;

  const strategyParts: string[] = [];
  const reasoningBullets: string[] = [];
  const safetyNotes: string[] = [];

  if (hasGlycemicFocus) {
    strategyParts.push("Low-Glycemic Fiber");
    reasoningBullets.push("Prioritizes low-glycemic-load whole grains, legumes, and protein pairing to support steady post-meal blood glucose.");
  }
  if (hasBpDashFocus) {
    strategyParts.push(renalSafetyOverride ? "Low-Sodium Renal-Safe" : "DASH Blood Pressure");
    reasoningBullets.push(
      renalSafetyOverride
        ? "Applies strict sodium limits while pausing high-potassium boosting because kidney filtration/electrolyte markers need review."
        : "Emphasizes low-sodium (<2,000 mg/day) and potassium-rich whole foods aligned with AHA/DASH heart-health guidance."
    );
  }
  if (hasLipidInflammationFocus) {
    strategyParts.push("Lipid-Lowering Anti-Inflammatory");
    reasoningBullets.push(
      `Boosts soluble fiber (oats, legumes, apples) and unsaturated fats while limiting saturated fat for elevated lipid/inflammation markers${
        [tc && tc >= 200 ? `TC ${tc}` : null, bm.triglycerides_mg_dl && bm.triglycerides_mg_dl >= 150 ? `TG ${bm.triglycerides_mg_dl}` : null, hsCrp && hsCrp > 3 ? `hs-CRP ${hsCrp}` : null].filter(Boolean).length
          ? ` (${[tc && tc >= 200 ? `TC ${tc}` : null, bm.triglycerides_mg_dl && bm.triglycerides_mg_dl >= 150 ? `TG ${bm.triglycerides_mg_dl}` : null, hsCrp && hsCrp > 3 ? `hs-CRP ${hsCrp}` : null].filter(Boolean).join(", ")})`
          : ""
      }.`
    );
  }
  if (hasObesityFocus) {
    strategyParts.push("Satiety & Weight Support");
    reasoningBullets.push("Emphasizes high-fiber, protein-forward portions for satiety without relying on ultra-processed foods.");
  }
  if (hasUricAcidFocus) {
    strategyParts.push("Uric Acid & Stone Support");
    reasoningBullets.push(
      `De-prioritizes heavy high-oxalate/purine combinations (e.g., excess spinach/meat loads) and encourages 2.5–3.0 L/day hydration${uric ? ` (Uric Acid ${uric} mg/dL)` : ""}.`
    );
  }
  if (hasLiverFocus) {
    strategyParts.push("Liver-Friendly Whole Foods");
    reasoningBullets.push("Favors minimally processed, low-added-sugar Mediterranean-style meals for elevated liver enzyme context.");
  }
  if (hasThyroidFocus) {
    strategyParts.push("Thyroid-Supportive Balance");
    safetyNotes.push("Thyroid note: Keep high-fiber, calcium, or iron-rich meals consistently timed relative to any prescribed thyroid medication.");
  }
  if (hasMicronutrientFocus) {
    if (vitD !== null && vitD < 30) safetyNotes.push(`Vitamin D (${vitD} ng/mL) is below 30 ng/mL — discuss fortified foods and clinician-guided supplementation.`);
    if (vitB12 !== null && vitB12 < 250) safetyNotes.push(`Vitamin B12 (${vitB12} pg/mL) is low/low-normal — especially important on Vegetarian or Vegan plans; discuss fortified foods or supplementation.`);
  }
  if (hasLowHbFocus) {
    safetyNotes.push("Iron absorption pairing tip: Combine vitamin C-rich bell peppers or strawberries with lentils/beans to enhance non-heme iron uptake.");
  }
  if (renalSafetyOverride) {
    safetyNotes.unshift(
      "RENAL SAFETY OVERRIDE ACTIVE: High-potassium boosting is disabled because eGFR, creatinine, potassium, or urine protein is flagged. Consider checking 'complex restrictions' and consulting a renal dietitian or clinician."
    );
  }

  if (isBalancedMaintenance && strategyParts.length === 0) {
    strategyParts.push("Balanced Preventive & Metabolic Maintenance");
    reasoningBullets.push("No elevated cardiometabolic thresholds were triggered — built around balanced whole grains, legumes, vegetables, fruit, and healthy fats.");
  }

  const fiberMinG = hasLipidInflammationFocus || hasGlycemicFocus || hasObesityFocus ? 30 : 25;
  const sodiumMaxMg = hasBpDashFocus || renalSafetyOverride ? 2000 : 2300;
  const potassiumGoalMg = renalSafetyOverride ? null : hasBpDashFocus ? 3500 : 2800;
  const addedSugarMaxG = hasGlycemicFocus || hasLipidInflammationFocus || hasLiverFocus ? 15 : 25;
  const hydrationLiters = hasUricAcidFocus ? "2.5–3.0 L/day" : "2.0–2.5 L/day";
  const proteinMinG = hasObesityFocus || hasGlycemicFocus ? 60 : 50;

  const topPriorities = [
    `Fiber ≥ ${fiberMinG} g/day`,
    `Sodium ≤ ${sodiumMaxMg.toLocaleString()} mg/day`,
    `Added Sugar ≤ ${addedSugarMaxG} g/day`,
    renalSafetyOverride ? "Potassium: Clinician-guided" : `Hydration ${hydrationLiters}`,
  ];

  return {
    strategyTitle: strategyParts.slice(0, 3).join(" + ") + (strategyParts.length > 3 ? ` (+${strategyParts.length - 3} more)` : ""),
    primaryFocusLabel: isBalancedMaintenance ? "Balanced Preventive & Metabolic Maintenance" : trigger.primaryHealthFocus,
    isBalancedMaintenance,
    renalSafetyOverride,
    hasLipidInflammationFocus,
    hasUricAcidFocus,
    hasGlycemicFocus,
    hasBpDashFocus,
    hasObesityFocus,
    hasLiverFocus,
    hasThyroidFocus,
    hasMicronutrientFocus,
    hasLowHbFocus,
    nutrientTargets: { fiberMinG, sodiumMaxMg, potassiumGoalMg, addedSugarMaxG, hydrationLiters, proteinMinG },
    topPriorities,
    reasoningBullets,
    safetyNotes,
  };
}

/**
 * Exact cent-rounded consumed portion cost rule:
 * portionCostUsd = Math.ceil(((grams / 100) * pricePer100gUsd) * 100) / 100
 */
export function calculatePortionCostUsd(grams: number, pricePer100gUsd: number): number {
  const safePrice = Number.isFinite(pricePer100gUsd) && pricePer100gUsd >= 0 ? pricePer100gUsd : 0;
  // Use integer cents multiplication first to avoid floating-point drift (e.g. 0.29 * 100 = 28.999999999999996)
  const priceCents = Math.round(safePrice * 100);
  const rawCents = (priceCents * grams) / 100;
  return Math.ceil(rawCents - 1e-9) / 100;
}

export function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function getActiveFoodCatalog(includeExtendedStaples: boolean): FoodCatalogItem[] {
  return includeExtendedStaples
    ? [...CORE_USDA_FOODS, ...EXTENDED_PLANT_STAPLES]
    : CORE_USDA_FOODS;
}

/**
 * Hard dietary preference & allergen matrix.
 * Never violates dietary preferences even if allergen checkboxes are unticked.
 */
export function isFoodAllowed(
  food: FoodCatalogItem,
  preference: FoodPreference,
  excludedAllergens: AllergenTag[],
  excludedFoodIds: string[]
): boolean {
  if (excludedFoodIds.includes(food.id)) return false;

  // Hard dietary enforcement
  if (preference === "Vegetarian") {
    if (food.dietClass === "meat" || food.dietClass === "fish" || food.dietClass === "shellfish") {
      return false;
    }
    if (!food.dietaryTags.vegetarian) return false;
  } else if (preference === "Vegan") {
    if (food.dietClass !== "plant" || !food.dietaryTags.vegan) {
      return false;
    }
  } else if (preference === "Pescatarian") {
    if (food.dietClass === "meat" || !food.dietaryTags.pescatarian) {
      return false;
    }
  }

  // Hard allergen exclusion check
  for (const tag of excludedAllergens) {
    if (food.allergens.includes(tag)) return false;
  }

  return true;
}

function buildPortion(
  food: FoodCatalogItem,
  grams: number,
  pricePer100gUsd: number,
  focuses: Set<string>
): PlannedFoodPortion {
  const ratio = grams / 100;
  const n = food.nutritionPer100g;
  const highlights: string[] = [];
  if (n.proteinG * ratio >= 5) highlights.push(`${(n.proteinG * ratio).toFixed(1)} g protein`);
  if (n.fiberG * ratio >= 2) highlights.push(`${(n.fiberG * ratio).toFixed(1)} g fiber`);
  if (n.potassiumMg !== null && n.potassiumMg * ratio >= 150) {
    highlights.push(`${Math.round(n.potassiumMg * ratio)} mg potassium`);
  }

  const tags: string[] = [];
  if (focuses.has("plan_high_blood_pressure") && n.sodiumMg * ratio < 120) {
    tags.push("low-sodium DASH fit");
  }
  if (focuses.has("plan_blood_sugar_metabolic") && n.glycemicLoad === "low") {
    tags.push("low glycemic load");
  }
  if (focuses.has("plan_obesity_weight_care") && n.fiberG * ratio >= 2.5) {
    tags.push("satiety-supporting fiber");
  }

  const why = [
    highlights.length ? `Provides ${highlights.join(", ")}.` : `Balanced ${grams} g portion.`,
    tags.length ? `Selected for: ${tags.join(" · ")}.` : "Plain whole-food ingredient.",
  ].join(" ");

  return {
    foodId: food.id,
    name: food.name,
    grams,
    pricePer100gUsd,
    portionCostUsd: calculatePortionCostUsd(grams, pricePer100gUsd),
    kcal: Math.round(n.kcal * ratio * 10) / 10,
    proteinG: Math.round(n.proteinG * ratio * 10) / 10,
    fiberG: Math.round(n.fiberG * ratio * 10) / 10,
    carbsG: Math.round(n.carbsG * ratio * 10) / 10,
    sodiumMg: Math.round(n.sodiumMg * ratio * 10) / 10,
    potassiumMg: n.potassiumMg !== null ? Math.round(n.potassiumMg * ratio * 10) / 10 : null,
    satFatG: Math.round(n.satFatG * ratio * 10) / 10,
    allergens: food.allergens,
    why,
  };
}

function materializeMeal(
  template: MealTemplate,
  slot: MealSlot,
  byId: Map<string, FoodCatalogItem>,
  customPrices: Record<string, number>,
  focuses: Set<string>
): PlannedMeal {
  const foods = template.ingredients.map((ing) => {
    const food = byId.get(ing.foodId)!;
    const price = customPrices[food.id] ?? food.defaultPricePer100gUsd;
    return buildPortion(food, ing.grams, price, focuses);
  });

  return {
    slot,
    templateId: template.id,
    name: template.name,
    note: template.note,
    foods,
    totalCostUsd: roundMoney(foods.reduce((s, f) => s + f.portionCostUsd, 0)),
    totalKcal: Math.round(foods.reduce((s, f) => s + f.kcal, 0)),
    totalProteinG: Math.round(foods.reduce((s, f) => s + f.proteinG, 0) * 10) / 10,
    totalFiberG: Math.round(foods.reduce((s, f) => s + f.fiberG, 0) * 10) / 10,
    totalCarbsG: Math.round(foods.reduce((s, f) => s + f.carbsG, 0) * 10) / 10,
    totalSodiumMg: Math.round(foods.reduce((s, f) => s + f.sodiumMg, 0)),
    totalPotassiumMg: Math.round(foods.reduce((s, f) => s + (f.potassiumMg ?? 0), 0)),
    totalSatFatG: Math.round(foods.reduce((s, f) => s + f.satFatG, 0) * 10) / 10,
  };
}

export function verifyChartZeroViolations(
  chart: NutritionChart,
  byId: Map<string, FoodCatalogItem>
): boolean {
  for (const day of chart.days) {
    for (const meal of day.meals) {
      for (const portion of meal.foods) {
        const food = byId.get(portion.foodId);
        if (!food) return false;
        if (!isFoodAllowed(food, chart.foodPreference, chart.excludedAllergens, chart.excludedFoodIds)) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Re-prices an existing NutritionChart live when the user edits any food's per-100g USD price,
 * keeping all meals intact and recalculating exact Math.ceil cent-rounded totals.
 */
export function recalculateChartPrices(
  chart: NutritionChart,
  customPrices: Record<string, number>,
  includeExtendedStaples: boolean
): NutritionChart {
  const byId = new Map(getActiveFoodCatalog(includeExtendedStaples).map((f) => [f.id, f]));
  const updatedDays = chart.days.map((day) => {
    const meals = day.meals.map((meal) => {
      const foods = meal.foods.map((p) => {
        const food = byId.get(p.foodId);
        const unitPrice = customPrices[p.foodId] ?? food?.defaultPricePer100gUsd ?? p.pricePer100gUsd;
        return {
          ...p,
          pricePer100gUsd: unitPrice,
          portionCostUsd: calculatePortionCostUsd(p.grams, unitPrice),
        };
      });
      return {
        ...meal,
        foods,
        totalCostUsd: roundMoney(foods.reduce((s, f) => s + f.portionCostUsd, 0)),
      };
    });
    return {
      ...day,
      meals,
      totalCostUsd: roundMoney(meals.reduce((s, m) => s + m.totalCostUsd, 0)),
    };
  });

  const avg = updatedDays.length
    ? roundMoney(updatedDays.reduce((s, d) => s + d.totalCostUsd, 0) / updatedDays.length)
    : 0;

  return {
    ...chart,
    days: updatedDays,
    averageDailyCostUsd: avg,
  };
}

export function generateNutritionPlan(
  report: ReviewedReport | null,
  preferences: NutritionPreferences,
  customPrices: Record<string, number>
): NutritionPlanResult {
  // Hard pause strictly when user explicitly checks "complex restrictions or special needs"
  if (preferences.hasComplexRestrictions) {
    return {
      kind: "paused",
      message:
        "Automated meal chart generation is paused because you indicated complex restrictions or special needs (e.g., kidney disease, insulin, pregnancy, eating disorder recovery, severe allergies, or prescribed diet). Please work directly with a registered dietitian or clinician for an individualized medical plan.",
    };
  }

  if (!preferences.confirmsAdult20Plus || !preferences.exploringGeneralMealIdeas) {
    const missing: string[] = [];
    if (!preferences.confirmsAdult20Plus) missing.push("adult age 20+ confirmation");
    if (!preferences.exploringGeneralMealIdeas) missing.push("general meal ideas acknowledgement");
    return {
      kind: "paused",
      message: `Please confirm the required eligibility checkboxes (${missing.join(" and ")}) before building your chart.`,
    };
  }

  const budget = Number(preferences.dailyBudgetUsd);
  if (!Number.isFinite(budget) || budget <= 0 || budget > 500) {
    return {
      kind: "infeasible",
      message: "Enter a valid daily food budget between $0.01 and $500.00 USD.",
      blockingReasons: ["Daily budget is outside the valid range ($0.01 – $500.00)."],
    };
  }

  const trigger = evaluateDietTriggers(report?.biomarkers ?? {});
  const analysis = analyzeReportForNutrition(report);
  const focusSet = new Set(trigger.triggeredConditions.map((t) => t.dietPlanId));
  const isDash = analysis.hasBpDashFocus;
  const isGlycemic = analysis.hasGlycemicFocus;
  const isObesity = analysis.hasObesityFocus;

  const catalog = getActiveFoodCatalog(preferences.includeExtendedStaples);
  const byId = new Map(catalog.map((f) => [f.id, f]));

  const usableTemplates = MEAL_TEMPLATES.filter((t) => {
    if (t.isExtendedOnly && !preferences.includeExtendedStaples) return false;
    return t.ingredients.every((ing) => {
      const food = byId.get(ing.foodId);
      if (!food) return false;
      return isFoodAllowed(food, preferences.foodPreference, preferences.excludedAllergens, preferences.excludedFoodIds);
    });
  });

  const breakfasts = usableTemplates.filter((t) => t.slot === "breakfast");
  const mains = usableTemplates.filter((t) => t.slot === "main");
  const snacks = usableTemplates.filter((t) => t.slot === "snack");

  if (breakfasts.length === 0 || mains.length === 0 || snacks.length === 0) {
    const missingSlots = [
      breakfasts.length === 0 ? "Breakfast" : null,
      mains.length === 0 ? "Lunch/Dinner" : null,
      snacks.length === 0 ? "Snack" : null,
    ].filter(Boolean) as string[];

    return {
      kind: "infeasible",
      message: `No complete ${missingSlots.join(", ")} meal options remain under your current dietary and exclusion filters.`,
      blockingReasons: [
        `Missing valid options for slot(s): ${missingSlots.join(", ")}.`,
        `Active preference: ${preferences.foodPreference}.`,
        preferences.excludedAllergens.length
          ? `Excluded allergens: ${preferences.excludedAllergens.join(", ")}.`
          : "No allergens excluded.",
        preferences.excludedFoodIds.length
          ? `Specific excluded foods: ${preferences.excludedFoodIds.length} item(s).`
          : "No specific foods excluded.",
      ],
      relaxedSuggestions: [
        "Remove a specific food exclusion if it is a preference rather than an allergy.",
        "Enable the optional Extended Indian/Global Plant Staples toggle for extra legume/grain combinations.",
        "Never override a true food allergy — consult a registered dietitian if severely restricted.",
      ],
    };
  }

  // Materialize once per slot for speed & exact cent rounding
  const bfMeals = breakfasts.map((t) => materializeMeal(t, "breakfast", byId, customPrices, focusSet));
  const lunchMeals = mains.map((t) => materializeMeal(t, "lunch", byId, customPrices, focusSet));
  const snackMeals = snacks.map((t) => materializeMeal(t, "snack", byId, customPrices, focusSet));
  const dinnerMeals = mains.map((t) => materializeMeal(t, "dinner", byId, customPrices, focusSet));

  // Build candidate days; track minimum achievable cost across ALL valid combos
  interface DayCandidate {
    meals: [PlannedMeal, PlannedMeal, PlannedMeal, PlannedMeal];
    cost: number;
    kcal: number;
    protein: number;
    fiber: number;
    carbs: number;
    sodium: number;
    potassium: number;
    satFat: number;
    baseScore: number;
    key: string;
  }

  const allCandidates: DayCandidate[] = [];
  let minCost = Infinity;

  for (const b of bfMeals) {
    for (const l of lunchMeals) {
      for (const s of snackMeals) {
        for (const d of dinnerMeals) {
          const meals: [PlannedMeal, PlannedMeal, PlannedMeal, PlannedMeal] = [b, l, s, d];
          const cost = roundMoney(b.totalCostUsd + l.totalCostUsd + s.totalCostUsd + d.totalCostUsd);
          const sodium = Math.round(b.totalSodiumMg + l.totalSodiumMg + s.totalSodiumMg + d.totalSodiumMg);
          const fiber = Math.round((b.totalFiberG + l.totalFiberG + s.totalFiberG + d.totalFiberG) * 10) / 10;
          const protein = Math.round((b.totalProteinG + l.totalProteinG + s.totalProteinG + d.totalProteinG) * 10) / 10;
          const kcal = Math.round(b.totalKcal + l.totalKcal + s.totalKcal + d.totalKcal);
          const carbs = Math.round((b.totalCarbsG + l.totalCarbsG + s.totalCarbsG + d.totalCarbsG) * 10) / 10;
          const potassium = Math.round(b.totalPotassiumMg + l.totalPotassiumMg + s.totalPotassiumMg + d.totalPotassiumMg);
          const satFat = Math.round((b.totalSatFatG + l.totalSatFatG + s.totalSatFatG + d.totalSatFatG) * 10) / 10;

          if (isDash && sodium >= 2300) continue; // Strict DASH sodium cap
          if (cost < minCost) minCost = cost;

          // Scoring: lower is better
          let score = cost * 0.28;
          if (l.templateId === d.templateId && lunchMeals.length > 1) score += 2.2;
          if (isDash) {
            // Renal safety override: NEVER push high-potassium foods if eGFR < 60 or K+ > 5.1
            score += sodium / 380 + satFat * 0.15 - (analysis.renalSafetyOverride ? 0 : potassium / 1800);
          }
          if (analysis.hasLipidInflammationFocus) {
            score -= Math.min(fiber, 55) * 0.08;
            score += satFat * 0.12;
          }
          if (isGlycemic) score -= Math.min(fiber, 50) * 0.09 + Math.min(protein, 110) * 0.03;
          if (isObesity) score -= Math.min(fiber, 50) * 0.08 + Math.min(protein, 110) * 0.035;
          if (analysis.hasUricAcidFocus) {
            const spinachGrams = meals.flatMap((m) => m.foods).filter((f) => f.foodId === "168463").reduce((s, f) => s + f.grams, 0);
            const meatGrams = meals.flatMap((m) => m.foods).filter((f) => f.foodId === "171477").reduce((s, f) => s + f.grams, 0);
            if (spinachGrams > 150) score += 1.4;
            if (meatGrams > 180) score += 1.2;
          }
          if (!isDash && !isGlycemic && !isObesity && !analysis.hasLipidInflammationFocus) {
            score -= Math.min(fiber, 40) * 0.05;
          }

          const uniqueFoods = new Set(meals.flatMap((m) => m.foods.map((f) => f.foodId))).size;
          score -= uniqueFoods * 0.12;

          allCandidates.push({
            meals,
            cost,
            kcal,
            protein,
            fiber,
            carbs,
            sodium,
            potassium,
            satFat,
            baseScore: score,
            key: meals.map((m) => m.templateId).join("|"),
          });
        }
      }
    }
  }

  if (allCandidates.length === 0) {
    return {
      kind: "infeasible",
      message: "No daily meal combination meets your active dietary, allergen, and sodium constraints.",
      blockingReasons: [
        isDash ? "DASH low-sodium (< 2,300 mg/day) constraint combined with current exclusions eliminated all combos." : "Active filters eliminated all combinations.",
      ],
      relaxedSuggestions: [
        "Exclude high-sodium commercial wheat bread or enable Extended Indian/Global Plant Staples.",
        "Consult a registered dietitian for tailored allergen-safe meal substitutions.",
      ],
    };
  }

  const budgetFeasible = allCandidates.filter((c) => c.cost <= budget + 1e-9);
  if (budgetFeasible.length === 0) {
    const roundedMin = roundMoney(minCost);
    return {
      kind: "infeasible",
      minimumFeasibleDailyCostUsd: roundedMin,
      message: `Daily budget ($${budget.toFixed(2)}) is below the minimum feasible complete meal cost ($${roundedMin.toFixed(2)}/day) under your current filters.`,
      blockingReasons: [
        `Entered daily budget: $${budget.toFixed(2)} USD`,
        `Minimum achievable complete 4-meal day (cent-rounded): $${roundedMin.toFixed(2)} USD`,
        `Shortfall: $${roundMoney(roundedMin - budget).toFixed(2)} USD/day`,
      ],
      relaxedSuggestions: [
        `Increase your estimated daily budget to at least $${roundedMin.toFixed(2)} USD.`,
        "Or lower custom per-100g food prices in the price editor to match your local store prices.",
        "Enable Extended Indian/Global Plant Staples for lower-cost legume/grain options.",
      ],
    };
  }

  // Pick diverse days across the requested horizon
  const usedCount = new Map<string, number>();
  const days: PlannedDay[] = [];

  for (let d = 1; d <= preferences.days; d++) {
    budgetFeasible.sort((a, b) => {
      const penA = a.meals.reduce((s, m) => s + (usedCount.get(m.templateId) ?? 0) * 0.85, 0);
      const penB = b.meals.reduce((s, m) => s + (usedCount.get(m.templateId) ?? 0) * 0.85, 0);
      return a.baseScore + penA - (b.baseScore + penB) || a.key.localeCompare(b.key);
    });
    const pick = budgetFeasible[0];
    for (const m of pick.meals) {
      usedCount.set(m.templateId, (usedCount.get(m.templateId) ?? 0) + 1);
    }
    days.push({
      day: d,
      meals: SLOT_ORDER.map((slot, i) => ({ ...pick.meals[i], slot })),
      totalCostUsd: pick.cost,
      totalKcal: pick.kcal,
      totalProteinG: pick.protein,
      totalFiberG: pick.fiber,
      totalCarbsG: pick.carbs,
      totalSodiumMg: pick.sodium,
      totalPotassiumMg: pick.potassium,
      totalSatFatG: pick.satFat,
    });
  }

  const limitSuggestions: Array<{ item: string; reason: string }> = [];
  if (isDash) limitSuggestions.push({ item: "Cured meats, salty snacks & instant soups", reason: "High sodium can raise blood pressure." });
  if (isGlycemic) limitSuggestions.push({ item: "Sugary drinks, candy & refined sweets", reason: "Rapidly raises blood glucose with little fiber." });
  if (isObesity) limitSuggestions.push({ item: "Sugar-sweetened beverages & oversized portions", reason: "Adds concentrated calories with low satiety." });
  if (limitSuggestions.length === 0) limitSuggestions.push({ item: "Added sugars & ultra-processed salty foods", reason: "Prefer plain whole foods prepared without added salt or sugar." });

  const clinicianWarnings = [...trigger.clinicianWarningMessages, ...analysis.safetyNotes];
  if (report?.redFlags?.length) {
    clinicianWarnings.unshift(
      `Urgent lab red-flag(s) present on this report (${report.redFlags.map((r) => `${r.biomarker}: ${r.value}`).join(", ")}). Prioritize medical evaluation before making dietary changes.`
    );
  }

  const chart: NutritionChart = {
    id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAtIso: new Date().toISOString(),
    reportId: report?.id ?? null,
    reportTitle: report?.title ?? "General balanced profile (no report selected)",
    primaryHealthFocus: trigger.primaryHealthFocus,
    triggeredConditions: trigger.triggeredConditions,
    foodPreference: preferences.foodPreference,
    excludedAllergens: [...preferences.excludedAllergens],
    excludedFoodIds: [...preferences.excludedFoodIds],
    daysRequested: preferences.days,
    dailyBudgetUsd: roundMoney(budget),
    days,
    averageDailyCostUsd: roundMoney(days.reduce((s, d) => s + d.totalCostUsd, 0) / days.length),
    minimumFeasibleDailyCostUsd: roundMoney(minCost),
    diabetesReviewWarning: trigger.diabetesReviewWarning,
    clinicianWarningMessages: clinicianWarnings,
    dietaryRationale: [...new Set([...analysis.reasoningBullets, ...trigger.rationaleSummary])],
    limitSuggestions,
    verifiedZeroViolations: false,
    sourceUrls: [
      DIET_SOURCE_URLS.usda,
      ...(isDash ? [DIET_SOURCE_URLS.dash, DIET_SOURCE_URLS.bp] : []),
      ...(isGlycemic ? [DIET_SOURCE_URLS.glucose] : []),
      ...(isObesity ? [DIET_SOURCE_URLS.bmi, DIET_SOURCE_URLS.lipids] : []),
    ],
  };

  chart.verifiedZeroViolations = verifyChartZeroViolations(chart, byId);
  if (!chart.verifiedZeroViolations) {
    return {
      kind: "infeasible",
      message: "Internal safety check blocked this chart because an excluded ingredient was detected.",
    };
  }

  return {
    kind: "menu",
    chart,
    message: `Generated ${days.length}-day ${preferences.foodPreference} chart · Avg $${chart.averageDailyCostUsd.toFixed(2)}/day vs $${budget.toFixed(2)} budget · Zero allergen/diet violations verified.`,
  };
}

export function exportNutritionChartToCsv(chart: NutritionChart): string {
  const header = [
    "Day",
    "Meal",
    "Dish",
    "Food",
    "Grams",
    "PricePer100gUSD",
    "PortionCostUSD",
    "Kcal",
    "ProteinG",
    "FiberG",
    "CarbsG",
    "SodiumMg",
    "PotassiumMg",
  ].join(",");
  const rows: string[] = [header];
  for (const day of chart.days) {
    for (const meal of day.meals) {
      for (const f of meal.foods) {
        rows.push(
          [
            day.day,
            meal.slot,
            `"${meal.name.replace(/"/g, '""')}"`,
            `"${f.name.replace(/"/g, '""')}"`,
            f.grams,
            f.pricePer100gUsd.toFixed(2),
            f.portionCostUsd.toFixed(2),
            f.kcal,
            f.proteinG,
            f.fiberG,
            f.carbsG,
            f.sodiumMg,
            f.potassiumMg ?? "",
          ].join(",")
        );
      }
    }
  }
  return rows.join("\n");
}
