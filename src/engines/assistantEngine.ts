import {
  PROTOTYPE_CLINICIANS,
  searchCliniciansWithFallback,
} from "../data/clinicianDirectory";
import { getMarkerClinicalDeepDive, isFlaggedStatus } from "../data/clinicalKnowledgeBase";
import { EXTENDED_PLANT_STAPLES } from "../data/extendedFoods";
import { UNIVERSAL_LAB_CATALOG } from "../data/labCatalog";
import { matchAllObesityTopics } from "../data/obesityKnowledgeBase";
import { matchSpecialtyClinicalTopic } from "../data/specialtyMedicalBrain";
import { CORE_USDA_FOODS, getDefaultPricesMap } from "../data/usdaFoods";
import type {
  AllergenTag,
  AssistantActionButton,
  AssistantDietPreview,
  AssistantDoctorCard,
  AssistantMessage,
  ClinicianListing,
  EmergencyRegion,
  FoodPreference,
  NutritionChart,
  NutritionPreferences,
  PatientProfile,
  ReviewedReport,
  WorkspaceRoute,
} from "../types/mark2";
import { generateNutritionPlan } from "./nutritionEngine";
import { getEmergencyDisplay } from "./redFlagEngine";
import {
  classifyDetectedReportType,
  generateDetailedReportExplanation,
  recommendSpecialistForReport,
  shortMarkerLabel,
} from "./reportExplanationEngine";
import { BIOMARKER_METADATA, classifyBiomarkerValue } from "./unitNormalizer";

export interface AgentMemory {
  lastMarkerKey?: string;
  lastDietPrefs?: {
    days: 1 | 3 | 5 | 7;
    dailyBudgetUsd: number;
    foodPreference: FoodPreference;
    excludedAllergens: AllergenTag[];
    includeExtendedStaples: boolean;
  };
  lastSpecialty?: string;
  lastLocation?: string;
}

export interface AssistantContext {
  activeReport: ReviewedReport | null;
  activeChart: NutritionChart | null;
  emergencyRegion: EmergencyRegion;
  customEmergencyNumber?: string;
  profile?: PatientProfile;
  customFoodPrices?: Record<string, number>;
  availableClinicians?: ClinicianListing[];
  memory?: AgentMemory;
}

export interface AgentTurnResult {
  message: AssistantMessage;
  generatedChart?: NutritionChart;
  nextMemory: AgentMemory;
  doctorPresetHint?: { specialty: string; location?: string };
}

/**
 * Legacy constant kept exported for backwards compatibility with any external import.
 * UI components should prefer `getContextAwarePrompts(activeReport, activeChart)`.
 */
export const ASSISTANT_SUGGESTED_PROMPTS = [
  "Why did my report trigger this health focus?",
  "Build a 5-day vegetarian diet plan PDF for my report",
  "Find nearby specialists for my report",
  "How are obesity & inflammation connected?",
  "Summarize all markers on my report",
];

/**
 * 100% dynamic quick prompt chips based strictly on live workspace state.
 * Never shows meal-cost / fiber / allergen-chart verification chips when no nutrition chart exists.
 */
export function getContextAwarePrompts(
  activeReport: ReviewedReport | null,
  activeChart: NutritionChart | null
): string[] {
  if (!activeReport) {
    return [
      "How do I upload & scan a lab report?",
      "Explain obesity, related diseases & best clinical diet",
      ...(activeChart
        ? ["Download my active Diet Chart PDF"]
        : ["Build a 5-day vegetarian diet PDF under $60"]),
      "Find an obesity specialist near Austin, TX",
    ];
  }

  const exp = generateDetailedReportExplanation({
    biomarkers: activeReport.biomarkers,
    extendedLabs: activeReport.extendedLabs,
    sex: activeReport.detectedSex,
    ageYears: activeReport.detectedAgeYears,
  });

  const firstFlaggedPrompt = (() => {
    if (exp.flaggedCount === 0) return "Summarize all markers on my report";
    const flaggedExt = (activeReport.extendedLabs ?? []).find((x) => isFlaggedStatus(x.status));
    const flaggedCore = BIOMARKER_METADATA.find((m) => {
      const v = activeReport.biomarkers[m.key];
      return typeof v === "number" && isFlaggedStatus(classifyBiomarkerValue(m.key, v));
    });
    const focusName = flaggedExt
      ? shortMarkerLabel(flaggedExt.label)
      : flaggedCore
      ? flaggedCore.label
      : "flagged marker";
    const statusStr = flaggedExt?.status ?? (flaggedCore ? classifyBiomarkerValue(flaggedCore.key, activeReport.biomarkers[flaggedCore.key]!) : "");
    const dir = statusStr.toLowerCase() === "low" ? "low" : "high";
    return `Why is my ${focusName} ${dir} & how do doctors evaluate it?`;
  })();

  return [
    firstFlaggedPrompt,
    "Download my Report PDF",
    activeChart
      ? "Download my active Diet Chart PDF"
      : "Build a 5-day budget diet PDF for my report",
    "Explain obesity, related diseases & best clinical diet",
    "Find nearby specialists for my report",
  ];
}

/**
 * Generates a warm, proactive welcome greeting synchronized to the exact active report.
 */
export function buildProactiveGreeting(
  activeReport: ReviewedReport | null,
  activeChart: NutritionChart | null
): AssistantMessage {
  const now = new Date().toISOString();
  const id = `greet-${activeReport?.id ?? "none"}-${Date.now()}`;

  if (!activeReport) {
    return {
      id,
      role: "assistant",
      kind: "guidance",
      createdAtIso: now,
      content: `👋 Hi! I'm **MarkCare Agent**, your private, browser-native health guide.\n\nNo lab report is active yet, so here is what we can do right now:\n• **Upload or scan a lab report** in Test reports (PDF, photo, TXT, CSV, or JSON)\n• **Ask obesity & metabolic questions** (visceral fat, insulin resistance, plateaus, sleep & stress)\n• **Build a budget-safe Diet Chart PDF** with strict allergen protection\n• **Find nearby specialists** from the offline provider directory${
        activeChart
          ? `\n\nYour active **${activeChart.daysRequested}-day ${activeChart.foodPreference} Diet Chart** ($${activeChart.averageDailyCostUsd.toFixed(2)}/day) is also ready to review or download as a PDF.`
          : ""
      }`,
      citations: [{ label: "100% Local Browser Engine", kind: "evidence" }],
      actionButtons: [
        { label: "Go to Test Reports →", kind: "navigate", target: "reports" },
        ...(activeChart
          ? [{ label: "📄 Download Diet Chart PDF", kind: "download_diet_pdf" as const }]
          : []),
      ],
    };
  }

  const exp = generateDetailedReportExplanation({
    biomarkers: activeReport.biomarkers,
    extendedLabs: activeReport.extendedLabs,
    sex: activeReport.detectedSex,
    ageYears: activeReport.detectedAgeYears,
  });
  const typeLabel = classifyDetectedReportType(activeReport.biomarkers, activeReport.extendedLabs);

  const flaggedLines: string[] = [];
  for (const m of BIOMARKER_METADATA) {
    const v = activeReport.biomarkers[m.key];
    if (typeof v !== "number") continue;
    const st = classifyBiomarkerValue(m.key, v);
    if (isFlaggedStatus(st)) {
      flaggedLines.push(`• **${m.label}:** ${v}${m.unit === "%" ? "%" : " " + m.unit} — **${st}**`);
    }
  }
  for (const ex of activeReport.extendedLabs ?? []) {
    if (isFlaggedStatus(ex.status)) {
      flaggedLines.push(
        `• **${shortMarkerLabel(ex.label)}:** ${ex.displayValue ?? ex.value}${ex.unit ? " " + ex.unit : ""} — **${ex.status}**`
      );
    }
  }

  const statusHeadline =
    flaggedLines.length > 0
      ? `**${flaggedLines.length} flagged ${flaggedLines.length === 1 ? "marker" : "markers"}** to review closely:\n${flaggedLines.slice(0, 6).join("\n")}`
      : `All **${exp.normalCount}** detected ${exp.normalCount === 1 ? "marker sits" : "markers sit"} within standard adult reference ranges. ✨`;

  const actionButtons: AssistantActionButton[] = [
    { label: `📄 Download Report "${activeReport.title}" PDF`, kind: "download_report_pdf" },
    ...(activeChart
      ? [{ label: "📄 Download Diet Chart PDF", kind: "download_diet_pdf" as const }]
      : []),
    { label: "Open Full Report →", kind: "navigate", target: "reports" },
    { label: "Find Nearby Doctors →", kind: "open_doctors", target: "doctors" },
  ];

  return {
    id,
    role: "assistant",
    kind: activeReport.redFlags.length > 0 ? "urgent" : "normal",
    createdAtIso: now,
    isEmergency: activeReport.redFlags.length > 0 ? true : undefined,
    content: `👋 Welcome! I'm synced directly to **Report "${activeReport.title}"** (*${typeLabel}*).\n\n• **Normal markers:** ${exp.normalCount}\n${
      flaggedLines.length > 0 ? statusHeadline : `• **Status:** ${statusHeadline}`
    }\n\nHow can I help today? Ask me to **explain any flagged marker in depth**, **build a 5-day budget Diet Chart PDF**, **answer obesity & metabolism questions**, or **find nearby specialists**.`,
    citations: [{ label: `Report: ${activeReport.title}`, kind: "report" }],
    actionButtons,
  };
}

/** Normalizes common user typos for fuzzy intent routing */
function normalizeQueryTypos(q: string): string {
  return q
    .replace(/\b(?:waht|wht|wat)\b/gi, "what")
    .replace(/\bdeit\b/gi, "diet")
    .replace(/\bobesety\b|\bobesty\b|\bobesitiy\b|\bobecity\b|\bobisty\b/gi, "obesity")
    .replace(/\bdoctr\b|\bdocter\b|\bdocotr\b/gi, "doctor")
    .replace(/\bcholestrol\b|\bcolestrol\b/gi, "cholesterol")
    .replace(/\bhypertnsion\b|\bhypertention\b/gi, "hypertension")
    .replace(/\btriglycerid\b|\btryglycerid\b|\btg\b/gi, "triglyceride")
    .replace(/\bwt\s*loss\b/gi, "weight loss")
    .replace(/\bdiabets\b|\bdiabetis\b|\bdiabtes\b|\bdiabities\b/gi, "diabetes")
    .replace(/\bthyriod\b|\bthyrod\b/gi, "thyroid")
    .replace(/\bfatty\s*livr\b/gi, "fatty liver")
    .replace(/\bsleep\s*apnia\b|\bsleep\s*apena\b/gi, "sleep apnea")
    .replace(/\bmigrane\b|\bmigrain\b/gi, "migraine")
    .replace(/\bpeanutes?\b/gi, "peanut")
    .replace(/\bvegatarian\b|\bvegeterian\b/gi, "vegetarian");
}

const LEAD_GREETING_RE =
  /^(?:(?:hi+|he+l+o+|he+y+|yo+|ok(?:ay)?|good\s+(?:morning|afternoon|evening))\s*[,!.\-:]*\s+)(?=\S)/i;

const MEDICAL_OR_TOOL_GUARD_RE =
  /\b(obesity|diabetes|prediabetes|cancer|hiv|aids|dengue|malaria|typhoid|tuberculosis|hepatitis|pneumonia|esr|crp|hb|hemoglobin|wbc|platelet|hba1c|glucose|sugar|bp|blood\s*pressure|hypertension|cholesterol|triglyceride|thyroid|tsh|uric|gout|kidney|liver|fatty\s*liver|pcos|anemia|asthma|sleep\s*apnea|migraine|acne|knee|eye|sinus|diet|meal|pdf|report|download|doctor|specialist|find|symptom|pain|fever|fatigue|scan|ocr|upload)\b/i;

const CBC_INFLAM_RELEVANT_TOPICS = new Set([
  "fatigue_anemia_esr",
  "gout_joint_autoimmune",
  "fever_infection",
  "allergy_immunology",
  "dengue_fever",
  "malaria_typhoid",
  "tuberculosis_tb",
  "hiv_aids",
  "pneumonia_chest_infection",
  "covid_flu_cold",
  "dentistry_periodontitis",
  "general_cancer_biology",
]);

const EMERGENCY_RE =
  /\b(chest pain|shortness of breath|can'?t breathe|difficulty breathing|stroke|be[\s-]*fast|numbness|slurred speech|facial droop|thunderclap|worst(?:\s+headache)?\s+of\s+my\s+life|sudden\s+vision\s+loss|loss\s+of\s+bowel|cauda\s+equina|fainting|unconscious|suicid|kill myself|self[\s-]*harm|overdose|severe bleeding|heart attack|anaphylaxis|throat\s+(?:closing|swelling)|severe\s+allergic)\b/i;

const DIAGNOSIS_DOSING_RE =
  /\b(diagnose me|do i have (?:diabetes|cancer|hypertension|heart disease|thyroid disease)|prescribe|what dose|how many units of insulin|stop taking my|change my medication|increase my metformin|start a pill|replace my medicine|what medicine should i take|dosage of)\b/i;

const MARKER_ALIASES: Array<{ key: string; re: RegExp }> = [
  { key: "esr_mm_hr", re: /\b(esr|sed(?:imentation)?\s*rate)\b/i },
  { key: "hs_crp_mg_l", re: /\b(hs[\s-]*crp|crp|c[\s-]*reactive)\b/i },
  { key: "hemoglobin_g_dl", re: /\b(hemoglobin|haemoglobin|\bhb\b|\bhgb\b)\b/i },
  { key: "wbc_k_ul", re: /\b(wbc|tlc|white\s*blood)\b/i },
  { key: "platelets_k_ul", re: /\b(platelets?|plt)\b/i },
  { key: "mpv_fl", re: /\bmpv\b/i },
  { key: "rdw_cv_pct", re: /\brdw\b/i },
  { key: "mcv_fl", re: /\bmcv\b/i },
  { key: "hba1c_percent", re: /\b(hba1c|a1c|hb\s*a1c|diabetes|prediabetes)\b/i },
  { key: "fasting_glucose_mg_dl", re: /\b(fasting\s*(?:glucose|sugar)|fpg|fbs|blood\s*sugar)\b/i },
  { key: "random_glucose_mg_dl", re: /\b(random\s*(?:glucose|sugar)|rbs)\b/i },
  { key: "systolic_mmhg", re: /\b(systolic|blood\s*pressure|\bbp\b|hypertension)\b/i },
  { key: "diastolic_mmhg", re: /\bdiastolic\b/i },
  { key: "bmi_kg_m2", re: /\bbmi\b/i },
  { key: "waist_circumference_cm", re: /\bwaist\b/i },
  { key: "triglycerides_mg_dl", re: /\btriglycerides?\b/i },
  { key: "ldl_mg_dl", re: /\bldl\b/i },
  { key: "hdl_mg_dl", re: /\bhdl\b/i },
  { key: "total_cholesterol_mg_dl", re: /\b(total\s*cholesterol|cholesterol)\b/i },
  { key: "tsh_miu_l", re: /\b(tsh|thyroid)\b/i },
  { key: "total_t3_ng_dl", re: /\bt3\b/i },
  { key: "total_t4_ug_dl", re: /\bt4\b/i },
  { key: "vitamin_d_ng_ml", re: /\b(vitamin\s*d|vit\s*d|25[\s-]*oh)\b/i },
  { key: "vitamin_b12_pg_ml", re: /\b(b12|cobalamin)\b/i },
  { key: "ferritin_ng_ml", re: /\b(ferritin|iron)\b/i },
  { key: "uric_acid_mg_dl", re: /\b(uric\s*acid|gout)\b/i },
  { key: "creatinine_mg_dl", re: /\b(creatinine|kidney|renal)\b/i },
  { key: "egfr_ml_min", re: /\begfr\b/i },
  { key: "alt_u_l", re: /\b(alt|sgpt|liver)\b/i },
  { key: "ast_u_l", re: /\b(ast|sgot)\b/i },
  { key: "psa_ng_ml", re: /\bpsa\b/i },
  { key: "urine_protein", re: /\b(urine\s*protein|proteinuria|albuminuria|uacr)\b/i },
  { key: "cea_ng_ml", re: /\b(cea|cancer\s*marker|tumor\s*marker)\b/i },
  { key: "fit_fobt", re: /\b(fit|fobt|stool\s*blood)\b/i },
  { key: "afp_ng_ml", re: /\bafp\b/i },
  { key: "ca19_9_u_ml", re: /\bca[\s-]*19[\s-]*9\b/i },
  { key: "ca125_u_ml", re: /\bca[\s-]*125\b/i },
  { key: "sodium_mmol_l", re: /\bsodium\b/i },
  { key: "potassium_mmol_l", re: /\bpotassium\b/i },
];

function extractAllergens(ql: string): AllergenTag[] {
  const found: AllergenTag[] = [];
  const rules: Array<[AllergenTag, RegExp]> = [
    ["milk", /\b(milk|dairy|lactose|cheese|yogurt)\b/i],
    ["egg", /\b(eggs?)\b/i],
    ["wheat", /\b(wheat|gluten)\b/i],
    ["soy", /\b(soy|soya|tofu)\b/i],
    ["fish", /\b(fish|salmon|tuna)\b/i],
    ["tree nuts", /\b(tree\s*nuts?|almond|walnut|cashew)\b/i],
    ["peanuts", /\b(peanuts?)\b/i],
    ["sesame", /\b(sesame|tahini)\b/i],
    ["shellfish", /\b(shellfish|shrimp|crab|lobster)\b/i],
  ];
  for (const [tag, re] of rules) {
    if (re.test(ql)) found.push(tag);
  }
  return found;
}

function buildDietPreview(chart: NutritionChart): AssistantDietPreview {
  const avgFiberG = Math.round((chart.days.reduce((s, d) => s + d.totalFiberG, 0) / chart.days.length) * 10) / 10;
  const avgProteinG = Math.round((chart.days.reduce((s, d) => s + d.totalProteinG, 0) / chart.days.length) * 10) / 10;
  const avgSodiumMg = Math.round(chart.days.reduce((s, d) => s + d.totalSodiumMg, 0) / chart.days.length);
  const totalCost = chart.days.reduce((s, d) => s + d.totalCostUsd, 0);
  return {
    chartId: chart.id,
    title: `${chart.daysRequested}-Day ${chart.foodPreference} Diet Plan`,
    days: chart.daysRequested,
    dailyCost: `$${chart.averageDailyCostUsd.toFixed(2)}/day`,
    totalCost: `$${totalCost.toFixed(2)} total`,
    dietType: chart.foodPreference,
    avgFiberG,
    avgProteinG,
    avgSodiumMg,
    allergensExcluded: [...chart.excludedAllergens],
    sampleDays: chart.days.slice(0, 3).map((d) => ({
      day: d.day,
      meals: d.meals.map((m) => `${m.slot[0].toUpperCase()}${m.slot.slice(1)}: ${m.name}`),
    })),
  };
}

function extractLocationAndSpecialty(q: string): { specialty?: string; location?: string; stateCode?: string } {
  let specialty: string | undefined;
  if (/\bobesity\s*(?:specialist|doctor|medicine)|weight\s*doc|abom\b/i.test(q)) specialty = "Obesity Medicine";
  else if (/\bfamily\s*med|\bgeneral\s*pract/i.test(q)) specialty = "Family Medicine";
  else if (/\bendocrin/i.test(q)) specialty = "Endocrinology";
  else if (/\bcardio|heart\s*doc/i.test(q)) specialty = "Cardiology";
  else if (/\bpulmon|sleep\s*(?:specialist|doctor|med)|asthma\s*doc/i.test(q)) specialty = "Pulmonology";
  else if (/\bgastro|liver\s*doc|\bgi\b|hepatol/i.test(q)) specialty = "Gastroenterology";
  else if (/\bnephro|kidney\s*doc/i.test(q)) specialty = "Nephrology";
  else if (/\burol/i.test(q)) specialty = "Urology";
  else if (/\boncol|cancer\s*doc/i.test(q)) specialty = "Oncology";
  else if (/\bhematol/i.test(q)) specialty = "Hematology";
  else if (/\brheumatol|gout\s*doc/i.test(q)) specialty = "Rheumatology";
  else if (/\bneurol|headache\s*doc|migraine\s*doc/i.test(q)) specialty = "Neurology";
  else if (/\bpsychiatr|behavioral\s*health|therapist/i.test(q)) specialty = "Psychiatry";
  else if (/\bdermatol|skin\s*doc/i.test(q)) specialty = "Dermatology";
  else if (/\borthop[ae]d|sports\s*med|knee\s*doc|bone\s*doc/i.test(q)) specialty = "Orthopedics";
  else if (/\bob[\s-]*gyn|gynec|women'?s\s*health/i.test(q)) specialty = "OB-GYN";
  else if (/\bpediatric|child\s*doc/i.test(q)) specialty = "Pediatrics";
  else if (/\bophthalmol|eye\s*doc/i.test(q)) specialty = "Ophthalmology";
  else if (/\bent\b|otolaryng|ear\s*nose|sinus\s*doc/i.test(q)) specialty = "ENT";
  else if (/\ballerg|immunol/i.test(q)) specialty = "Allergy & Immunology";
  else if (/\binfectious\s*disease/i.test(q)) specialty = "Infectious Disease";
  else if (/\bsurgeon|bariatric\s*surg|general\s*surg/i.test(q)) specialty = "General Surgery";
  else if (/\bdentist|dental|periodont/i.test(q)) specialty = "Dentistry";
  else if (/\bdietitian|nutritionist|\brdn\b/i.test(q)) specialty = "Registered Dietitian";
  else if (/\binternal\s*medicine|primary\s*care|\bpcp\b/i.test(q)) specialty = "Internal Medicine";

  let location: string | undefined;
  let stateCode: string | undefined;

  const zip = q.match(/\b(\d{5})\b/);
  if (zip) {
    location = zip[1];
  } else {
    const cityState = q.match(/\b(?:near|in|around)\s+([A-Za-z][A-Za-z\s.]{1,28}),\s*([A-Za-z]{2})\b/i);
    if (cityState) {
      location = `${cityState[1].trim()}, ${cityState[2].toUpperCase()}`;
      stateCode = cityState[2].toUpperCase();
    } else {
      const cityOnly = q.match(/\b(?:near|in|around)\s+([A-Za-z][A-Za-z\s]{1,24}?)(?:\s+for\b|\s+please\b|[?.!]|$)/i);
      if (cityOnly && !/\b(my|this|the|a|an|report|area|plan)\b/i.test(cityOnly[1].trim())) {
        location = cityOnly[1].trim();
      }
    }
  }
  return { specialty, location, stateCode };
}

function getMarkerValueOnReport(
  report: ReviewedReport | null,
  key: string
): { label: string; value?: number; displayValue?: string; unit: string; refText?: string; status: string } | null {
  if (!report) return null;
  const coreMeta = BIOMARKER_METADATA.find((m) => m.key === key);
  if (coreMeta && typeof report.biomarkers[coreMeta.key] === "number") {
    const val = report.biomarkers[coreMeta.key]!;
    return {
      label: coreMeta.label,
      value: val,
      unit: coreMeta.unit,
      refText: `${coreMeta.refLow}–${coreMeta.refHigh} ${coreMeta.unit}`,
      status: classifyBiomarkerValue(coreMeta.key, val),
    };
  }
  const ext = (report.extendedLabs ?? []).find((x) => x.key === key);
  if (ext) {
    return {
      label: ext.label,
      value: ext.value,
      displayValue: ext.displayValue,
      unit: ext.unit,
      refText: ext.refText,
      status: ext.status || "Normal",
    };
  }
  return null;
}

/**
 * Full multi-tool Mark2 Care Agent turn handler (100% browser-local, zero external API calls).
 */
export function runMark2CareAgent(
  question: string,
  context: AssistantContext
): AgentTurnResult {
  const rawQ = question.trim();
  // Strip leading greeting filler on real questions (e.g. "hi what is obesity", "ok why is my ESR high", "hey download my report")
  const normalizedRaw = normalizeQueryTypos(rawQ);
  const strippedLead = normalizedRaw.replace(LEAD_GREETING_RE, "").trim();
  const q = strippedLead && MEDICAL_OR_TOOL_GUARD_RE.test(strippedLead) ? strippedLead : normalizedRaw;
  const ql = q.toLowerCase();
  const emergency = getEmergencyDisplay(context.emergencyRegion, context.customEmergencyNumber);
  const now = new Date().toISOString();
  const id = `asst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const memory: AgentMemory = { ...(context.memory ?? {}) };

  const report = context.activeReport;
  const chart = context.activeChart;

  // 1. EMERGENCY GUARDRAIL (Highest Priority)
  if (EMERGENCY_RE.test(q)) {
    const isSuicidal = /\b(suicid|kill myself|self[\s-]*harm)\b/i.test(q);
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "urgent",
        isEmergency: true,
        createdAtIso: now,
        content: isSuicidal
          ? `🚨 **Please get immediate support right now.**\n\n• **Call or text 988** (Suicide & Crisis Lifeline — free, confidential, 24/7)\n• **Call ${emergency.primaryNumber}** if you are in immediate physical danger\n\nMarkCare cannot contact emergency services automatically, so please reach out to a trusted person or 988/911 immediately.`
          : `🚨 **Emergency · Call ${emergency.primaryNumber} Immediately**\n\nIf you or someone near you is experiencing chest pain, trouble breathing, stroke signs, severe bleeding, anaphylaxis, or fainting, **call ${emergency.primaryNumber} right now**.\n\nMarkCare cannot contact hospitals, share your location, or dispatch an ambulance automatically.`,
        citations: [{ label: `Emergency guidance (${emergency.label})`, kind: "evidence", url: emergency.guidanceUrl }],
      },
    };
  }

  // 2. NON-DIAGNOSTIC / NON-PRESCRIBING GUARDRAIL (still provides rich educational biology when asked!)
  if (DIAGNOSIS_DOSING_RE.test(q)) {
    const eduObesity = /\b(glp[\s-]*1|gip|ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|bariatric|sleeve|bypass|anti[\s-]*obesity)\b/i.test(q)
      ? matchAllObesityTopics(q)
      : [];
    const eduSection =
      eduObesity.length > 0
        ? `\n\n${eduObesity
            .map(
              (t) =>
                `### ${t.title}\n${t.summary}\n\n${t.keyPoints.map((k) => `• ${k}`).join("\n")}\n\n*Ask your doctor:* ${t.clinicianDiscussion}`
            )
            .join("\n\n")}`
        : "";
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "safety_refusal",
        createdAtIso: now,
        content: `I can't diagnose medical conditions, prescribe treatments, or recommend medication or insulin doses — only a licensed clinician reviewing your full medical history can make those decisions. 🩺\n\nI *can* explain the science clearly, summarize your active report, build an allergen-safe **Diet Chart PDF**, or help you **find nearby specialists** with questions ready for your visit.${eduSection}`,
        citations: [
          {
            label: "MedlinePlus · Understanding lab results",
            kind: "evidence",
            url: "https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/",
          },
          ...eduObesity.map((t) => ({ label: `Obesity Medicine: ${t.guidelineSource}`, kind: "evidence" as const })),
        ],
        suggestedActions: [{ label: "Find a clinician", route: "doctors" }],
        actionButtons: [{ label: "Open in Find a Doctor →", kind: "open_doctors", target: "doctors" }],
      },
    };
  }

  // 3. PURE SMALL-TALK, GREETINGS & CASUAL CHECK-INS (max 5 words, zero medical/tool keywords; NEVER repeats the full Welcome card)
  const smallTalkClean = ql.replace(/[\s!?.,;:]+$/g, "").trim();
  const wordCount = smallTalkClean.split(/\s+/).filter(Boolean).length;
  const smallTalkMatch =
    wordCount > 0 &&
    wordCount <= 5 &&
    !MEDICAL_OR_TOOL_GUARD_RE.test(smallTalkClean) &&
    /^(?:hi+|he+l+o+|he+y+|yo+|sup+|hru|how\s+(?:are|ae|r)\s+(?:u|you)(?:\s+doing)?|what'?s\s+up|good\s+(?:morning|afternoon|evening)|thanks?(?:\s+a\s+lot)?|thx|thank\s+you|ok(?:ay)?|nice|awesome|cool|great|bye|goodbye|see\s+ya|who\s+are\s+you|what\s+can\s+you\s+do)$/i.test(
      smallTalkClean
    );
  if (smallTalkMatch) {
    if (/thanks?|thx|thank\s+you/i.test(smallTalkClean)) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "normal",
          createdAtIso: now,
          content: `You're very welcome! 😊 I'm always right here if you want to check ${
            report ? `**Report "${report.title}"**` : "your labs"
          }, explore obesity or any health topic, or build a **Diet Chart PDF**.`,
          citations: [],
        },
      };
    }
    if (/^(?:bye|goodbye|see\s+ya)/i.test(smallTalkClean)) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "normal",
          createdAtIso: now,
          content: "Take great care of yourself! 💙 Come back anytime you'd like to check a lab report, plan healthy meals, or ask a question.",
          citations: [],
        },
      };
    }
    if (/^(?:ok(?:ay)?|nice|awesome|cool|great)/i.test(smallTalkClean)) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "normal",
          createdAtIso: now,
          content: `Sounds good! 👍 Let me know what you'd like to explore next${
            report ? ` — I still have **Report "${report.title}"** synced and ready` : ""
          }.`,
          citations: [],
        },
      };
    }
    const flaggedNote = report
      ? (() => {
          const esr = getMarkerValueOnReport(report, "esr_mm_hr");
          if (esr && isFlaggedStatus(esr.status)) {
            return ` I have **Report "${report.title}"** synced whenever you want to check your **ESR (${esr.value} ${esr.unit})**, explore obesity or any health topic, or build a **Diet Chart PDF**.`;
          }
          return ` I have **Report "${report.title}"** synced whenever you want to review your markers, explore any health topic, or build a **Diet Chart PDF**.`;
        })()
      : " Feel free to upload a lab report, ask about obesity or any medical topic, or build a budget **Diet Chart PDF**.";
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `Hey! 👋 I'm doing well — how are you feeling today?${flaggedNote}`,
        citations: report ? [{ label: `Report: ${report.title}`, kind: "report" }] : [],
      },
    };
  }

  // 4. APP GUIDE & SMART TROUBLESHOOTER
  if (
    /\b(0\s*markers|no\s*markers|didn'?t\s*scan|scan\s*fail|sideways|rotate|ocr|how\s*do\s*i\s*upload|save\s*to\s*portfolio|dark\s*mode|privacy|pii|clinician\s*portal|revoke\s*access|grant\s*access)\b/i.test(ql)
  ) {
    if (/\b(dark\s*mode|light\s*mode|theme)\b/i.test(ql)) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "guidance",
          createdAtIso: now,
          content: "You can switch between **Light mode** and **High-Contrast Dark mode** anytime using the top header toggle button or right here below. 🎨",
          citations: [{ label: "MarkCare Workspace Guide", kind: "evidence" }],
          actionButtons: [{ label: "Toggle Light / Dark Theme", kind: "toggle_theme" }],
        },
      };
    }
    if (/\b(0\s*markers|no\s*markers|didn'?t\s*scan|scan\s*fail|sideways|rotate|ocr)\b/i.test(ql)) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "guidance",
          createdAtIso: now,
          content:
            "Here's how to fix a lab photo that scanned **0 markers** or came out garbled: 🔧\n\n1. **Check orientation:** Use **↺ Rotate Left** or **↻ Rotate Right & Re-Scan** inside the uploaded file banner on Test reports.\n2. **Improve lighting & crop:** Take the photo straight-on under even light, avoid glare/shadows, and crop tightly around the results table.\n3. **Use digital export if available:** Uploading the lab's original **.pdf, .csv, .txt, or .json** gives crisp accuracy.\n4. **Manual fallback:** Click **+ Add / edit additional lab values manually** to type any key values directly.",
          citations: [{ label: "MarkCare Local Reader Guide", kind: "evidence" }],
          suggestedActions: [{ label: "Go to Test Reports →", route: "reports" }],
          actionButtons: [{ label: "Go to Test Reports →", kind: "navigate", target: "reports" }],
        },
      };
    }
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "guidance",
        createdAtIso: now,
        content:
          "MarkCare runs **100% privately inside your browser** — no uploaded lab PDF, photo, or extracted biomarker leaves your device, and detected PII lines (names, phones, emails, addresses, specimen IDs) are redacted locally before preview storage. 🔒\n\n• **Upload & Save:** Go to **Test reports** → upload a file → verify detected rows → click **Save to Portfolio**.\n• **Download PDF:** Use **Download PDF** on any saved report card (or inside chat for Diet Charts).\n• **Share Access:** Use **Messages & access** to grant or revoke scoped access for the **Clinician portal**.",
        citations: [{ label: "MarkCare Privacy Architecture", kind: "evidence" }],
        suggestedActions: [{ label: "Go to Test Reports →", route: "reports" }],
        actionButtons: [
          { label: "Go to Test Reports →", kind: "navigate", target: "reports" },
          { label: "Messages & Access →", kind: "navigate", target: "messages" },
        ],
      },
    };
  }

  // 4.5 DIRECT "DOWNLOAD MY REPORT" PDF INTENT (clearly separated from Diet Chart PDF)
  const wantsReportPdf =
    /\b(download|export|print|get\s*pdf|save\s*as\s*pdf|pdf\s*of)\b/i.test(ql) &&
    /\b(report|lab|results?|summary)\b/i.test(ql) &&
    !/\b(diet|meal|menu|nutrition\s*chart)\b/i.test(ql);
  const isShortReportPdf = /^\s*report\s*pdf\s*[?.!]*$/i.test(ql);

  if (wantsReportPdf || isShortReportPdf) {
    if (!report) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "guidance",
          createdAtIso: now,
          content: "No saved report is active yet to download as a PDF. Upload or load a sample report in **Test reports** first, then ask me again anytime! 📄",
          citations: [],
          actionButtons: [{ label: "Go to Test Reports →", kind: "navigate", target: "reports" }],
        },
      };
    }
    const exp = generateDetailedReportExplanation({
      biomarkers: report.biomarkers,
      extendedLabs: report.extendedLabs,
      sex: report.detectedSex,
      ageYears: report.detectedAgeYears,
    });
    const flaggedSnippet =
      exp.flaggedCount > 0
        ? `including flagged clinical deep-dives (${exp.needsAttention.slice(0, 4).join(", ")})`
        : "with all detected markers in standard reference ranges";
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `📄 Your de-identified PDF for **Report "${report.title}"** is ready!\n\nIt includes **${exp.totalDetectedMarkers} detected ${exp.totalDetectedMarkers === 1 ? "marker" : "markers"}** ${flaggedSnippet}, biological clinical remarks, High-Risk Deep Analysis, Questions for Your Care Team, and local PII redaction.`,
        citations: [{ label: `Report: ${report.title}`, kind: "report" }],
        actionButtons: [
          { label: `📄 Download Report "${report.title}" PDF`, kind: "download_report_pdf" },
          { label: "Open in Test Reports →", kind: "navigate", target: "reports" },
        ],
      },
    };
  }

  // 5. DIRECT DOWNLOAD ACTIVE DIET CHART PDF
  if (chart && /\b(download|print|export)\b/i.test(ql) && /\b(diet|nutrition|meal|chart|pdf)\b/i.test(ql) && !/\b(make|build|create|generate|new|under\s*\$)\b/i.test(ql)) {
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `Your active **${chart.daysRequested}-day ${chart.foodPreference} Diet Chart** ($${chart.averageDailyCostUsd.toFixed(2)}/day) is ready to print or save as a PDF! 📄`,
        citations: [{ label: "USDA Diet Engine", kind: "nutrition" }],
        dietPlanPreview: buildDietPreview(chart),
        actionButtons: [
          { label: "📄 Download Diet Chart PDF", kind: "download_diet_pdf" },
          { label: "Open Full Nutrition Plan →", kind: "navigate", target: "nutrition" },
        ],
      },
    };
  }

  // 6. DIRECT IN-CHAT DIET CHART BUILDER (incl. conversational follow-ups like "make it vegetarian" / "try under $50")
  const wantsDietBuild =
    /\b(make|build|create|generate|give|plan)\b.*\b(diet|meal|menu|chart|pdf)\b/i.test(ql) ||
    /\b(diet\s*plan|diet\s*chart|meal\s*plan)\b/i.test(ql) ||
    (Boolean(memory.lastDietPrefs) && /\b(make\s*it|switch\s*to|try\s*under|without\s+|no\s+)\b/i.test(ql) && /\b(veg|vegan|pesc|all\s*foods|under\s*\$|\$\d+|peanut|milk|dairy|egg|soy|wheat|gluten|fish|nut|sesame|shellfish)\b/i.test(ql));

  if (wantsDietBuild) {
    const prev = memory.lastDietPrefs;
    const daysMatch = ql.match(/\b([1-7])\s*[- ]?\s*day/i);
    const daysRaw = daysMatch ? Number(daysMatch[1]) : prev?.days ?? 5;
    const days: 1 | 3 | 5 | 7 = daysRaw <= 1 ? 1 : daysRaw <= 3 ? 3 : daysRaw <= 5 ? 5 : 7;

    let foodPreference: FoodPreference = prev?.foodPreference ?? context.profile?.defaultFoodPreference ?? "All foods";
    if (/\bvegan\b/i.test(ql)) foodPreference = "Vegan";
    else if (/\bvegetarian|\bveg\b/i.test(ql)) foodPreference = "Vegetarian";
    else if (/\bpescatarian\b/i.test(ql)) foodPreference = "Pescatarian";
    else if (/\bomnivore|\ball\s*foods\b/i.test(ql)) foodPreference = "All foods";

    const parsedAllergens = extractAllergens(ql);
    const excludedAllergens: AllergenTag[] = parsedAllergens.length
      ? [...new Set([...(prev?.excludedAllergens ?? context.profile?.defaultExcludedAllergens ?? []), ...parsedAllergens])]
      : prev?.excludedAllergens ?? context.profile?.defaultExcludedAllergens ?? [];

    const includeExtendedStaples =
      /\b(indian|global|dal|chickpea|quinoa|staples)\b/i.test(ql) || Boolean(prev?.includeExtendedStaples);

    // Budget parsing: "$80" for 5-day -> $16/day; "$12/day" -> $12/day
    const perDayMatch = ql.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:\/|\s*per\s*)day/i);
    const totalMatch = ql.match(/(?:under|budget|max|for)?\s*\$\s*(\d+(?:\.\d+)?)/i);
    let dailyBudgetUsd = prev?.dailyBudgetUsd ?? 16;
    if (perDayMatch) {
      dailyBudgetUsd = Number(perDayMatch[1]);
    } else if (totalMatch) {
      const amount = Number(totalMatch[1]);
      // Treat amounts >= $30 on multi-day plans as total plan budget; smaller as daily budget
      dailyBudgetUsd = days > 1 && amount >= 30 ? Math.round((amount / days) * 100) / 100 : amount;
    }

    const prices =
      context.customFoodPrices && Object.keys(context.customFoodPrices).length > 0
        ? context.customFoodPrices
        : getDefaultPricesMap([...CORE_USDA_FOODS, ...EXTENDED_PLANT_STAPLES]);

    const prefs: NutritionPreferences = {
      selectedReportId: report?.id ?? null,
      foodPreference,
      days,
      dailyBudgetUsd,
      excludedAllergens,
      excludedFoodIds: [],
      includeExtendedStaples,
      hasComplexRestrictions: false,
      confirmsAdult20Plus: true,
      exploringGeneralMealIdeas: true,
    };

    const nextMemory: AgentMemory = {
      ...memory,
      lastDietPrefs: { days, dailyBudgetUsd, foodPreference, excludedAllergens, includeExtendedStaples },
    };

    const res = generateNutritionPlan(report, prefs, prices);
    if (res.kind === "menu" && res.chart) {
      const preview = buildDietPreview(res.chart);
      return {
        nextMemory,
        generatedChart: res.chart,
        message: {
          id,
          role: "assistant",
          kind: "normal",
          createdAtIso: now,
          content: `✅ I built your **${days}-day ${foodPreference} Diet Plan**${report ? ` tailored to **Report "${report.title}"**` : ""} — averaging **${preview.dailyCost}** (${preview.totalCost}) with **0 diet/allergen violations verified**!\n\nYou can download a clean printable **PDF** right below or open the full interactive plan in Nutrition plan.`,
          citations: [
            { label: "USDA Diet Engine", kind: "nutrition" },
            ...(report ? [{ label: `Report: ${report.title}`, kind: "report" as const }] : []),
          ],
          dietPlanPreview: preview,
          actionButtons: [
            { label: "📄 Download Diet Chart PDF", kind: "download_diet_pdf" },
            { label: "Open Full Nutrition Plan →", kind: "navigate", target: "nutrition" },
          ],
        },
      };
    }

    const minUsd = res.minimumFeasibleDailyCostUsd;
    const minTotal = minUsd ? Math.ceil(minUsd * days) : null;
    return {
      nextMemory,
      message: {
        id,
        role: "assistant",
        kind: "guidance",
        createdAtIso: now,
        content: `I couldn't fit a complete ${days}-day ${foodPreference} menu under **$${dailyBudgetUsd.toFixed(2)}/day** with those exclusions. 💡\n\n${
          minUsd
            ? `The minimum feasible cost with your filters is **$${minUsd.toFixed(2)}/day** (~**$${minTotal} total** for ${days} days). Try asking: *"Try under $${minTotal}"* or enable global plant staples in Nutrition plan.`
            : res.message
        }`,
        citations: [{ label: "USDA Diet Engine", kind: "nutrition" }],
        actionButtons: [{ label: "Open Full Nutrition Plan →", kind: "navigate", target: "nutrition" }],
      },
    };
  }

  // 7. IN-CHAT DOCTOR FINDER
  if (
    /\b(find|nearby|near|recommend|who\s*should\s*i\s*see|doctor|specialist|clinician|endocrinologist|cardiologist|nephrologist|urologist|gastroenterologist|oncologist|dietitian|nutritionist)\b/i.test(ql)
  ) {
    const parsed = extractLocationAndSpecialty(q);
    const reportRec = report ? recommendSpecialistForReport(report.biomarkers, report.extendedLabs) : null;
    const specialty = parsed.specialty ?? memory.lastSpecialty ?? reportRec?.specialty ?? "All specialties";
    const location = parsed.location ?? memory.lastLocation;
    const stateCode = parsed.stateCode;

    const pool = context.availableClinicians?.length ? context.availableClinicians : PROTOTYPE_CLINICIANS;
    const search = searchCliniciansWithFallback(pool, {
      specialty: specialty === "All specialties" ? undefined : specialty,
      location,
      stateCode,
    });

    const cards: AssistantDoctorCard[] = search.listings.slice(0, 4).map((c) => ({
      name: `${c.name}${c.credential ? `, ${c.credential}` : ""}`,
      specialty: c.specialty,
      cityState: [c.city, c.state, c.zip].filter(Boolean).join(", "),
      telehealth: c.consultationMode === "Telehealth" || c.consultationMode === "Both",
      acceptingNew: c.isPrototypeListing ? true : undefined,
    }));

    return {
      nextMemory: { ...memory, lastSpecialty: specialty, lastLocation: location },
      doctorPresetHint: { specialty, location },
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `Here are top **${specialty === "All specialties" ? "specialist" : specialty}** options${location ? ` near **${location}**` : ""} from the local offline directory:${
          search.usedFallback && search.fallbackReason ? `\n\n*${search.fallbackReason}*` : ""
        }\n\nConfirm insurance, availability, and credentials directly with any clinic.`,
        citations: [
          { label: "Provider Directory", kind: "evidence" },
          ...(report ? [{ label: `Report: ${report.title}`, kind: "report" as const }] : []),
        ],
        doctorCards: cards,
        actionButtons: [
          {
            label: "Open in Find a Doctor →",
            kind: "open_doctors",
            target: "doctors",
            payload: { specialty, ...(location ? { location } : {}) },
          },
        ],
      },
    };
  }

  // 8. BUDGET / ALLERGEN / FIBER QUESTIONS ABOUT ACTIVE CHART
  if (/\b(budget|cost|price|usd|dollar|cheap|afford|spend)\b/i.test(ql)) {
    if (!chart) {
      return {
        nextMemory: memory,
        message: {
          id,
          role: "assistant",
          kind: "guidance",
          createdAtIso: now,
          content: `No active nutrition chart exists yet. Say *"Build a 5-day vegetarian diet chart under $80"* right here, or open **Nutrition plan** to customize every detail!`,
          citations: report ? [{ label: `Report: ${report.title}`, kind: "report" }] : [],
          suggestedActions: [{ label: "Build Nutrition Chart", route: "nutrition" }],
          actionButtons: [{ label: "Open Nutrition Plan →", kind: "navigate", target: "nutrition" }],
        },
      };
    }
    const diff = Math.round((chart.dailyBudgetUsd - chart.averageDailyCostUsd) * 100) / 100;
    const dayLines = chart.days
      .map((d) => `• Day ${d.day}: $${d.totalCostUsd.toFixed(2)} / $${chart.dailyBudgetUsd.toFixed(2)}`)
      .join("\n");
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `Your **${chart.daysRequested}-day ${chart.foodPreference}** chart averages **$${chart.averageDailyCostUsd.toFixed(2)}/day** vs. your **$${chart.dailyBudgetUsd.toFixed(2)}/day** budget (${diff >= 0 ? `$${diff.toFixed(2)} under budget` : `$${Math.abs(diff).toFixed(2)} over budget`}).\n\nMinimum feasible day with current filters: $${chart.minimumFeasibleDailyCostUsd.toFixed(2)}/day.\n\n**Daily breakdown** (each consumed portion rounded UP to the nearest cent):\n${dayLines}`,
        citations: [{ label: `Nutrition Chart (${chart.daysRequested}-day, ${chart.foodPreference})`, kind: "nutrition" }],
        actionButtons: [{ label: "📄 Download Diet Chart PDF", kind: "download_diet_pdf" }],
      },
    };
  }

  const isChartAllergenVerification =
    /\b(verify|check|violation|violations|exclusion|exclusions|excluded|contain|contains|safe\s+in|chart|diet|meal|plan|menu|ingredient|ingredients)\b/i.test(ql) &&
    /\b(allergen|allergens|allergy|allergies|milk|dairy|egg|eggs|soy|fish|nut|nuts|peanut|peanuts|wheat|gluten|sesame|shellfish|vegan|vegetarian)\b/i.test(ql) &&
    !/\b(what\s+is\s+(?:an?\s+)?allerg|seasonal\s+allerg|hives|anaphylaxis|pollen|hay\s+fever)\b/i.test(ql);
  if (isChartAllergenVerification && chart) {
    const allFoods = chart.days.flatMap((d) => d.meals.flatMap((m) => m.foods));
    const uniqueNames = [...new Set(allFoods.map((f) => f.name))];
    const leaked = allFoods.filter((f) => f.allergens.some((a) => chart.excludedAllergens.includes(a)));
    const exList = chart.excludedAllergens.length ? chart.excludedAllergens.join(", ") : "none selected";
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `**Allergen Verification (${chart.foodPreference} chart):**\n• **Excluded allergens checked:** ${exList}\n• **Violations found:** ${leaked.length} (${leaked.length === 0 && chart.verifiedZeroViolations ? "PASS — 0 excluded allergens or non-diet foods" : "Review foods manually"})\n• **Unique ingredients (${uniqueNames.length}):** ${uniqueNames.join(", ")}\n\nAlways verify actual package labels for cross-contact safety.`,
        citations: [{ label: `Nutrition Chart (${chart.foodPreference})`, kind: "nutrition" }],
      },
    };
  }

  if (/\b(fiber|sodium|salt|potassium|protein|best food|highest|lowest)\b/i.test(ql) && chart) {
    const foodMap = new Map<string, { name: string; fiber: number; sodium: number }>();
    for (const d of chart.days) {
      for (const m of d.meals) {
        for (const f of m.foods) {
          if (!foodMap.has(f.foodId)) {
            foodMap.set(f.foodId, { name: f.name, fiber: f.fiberG, sodium: f.sodiumMg });
          }
        }
      }
    }
    const list = [...foodMap.values()];
    const topFiber = [...list].sort((a, b) => b.fiber - a.fiber).slice(0, 4);
    const lowSodium = [...list].sort((a, b) => a.sodium - b.sodium).slice(0, 4);
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `Based on the exact portions in your active nutrition chart:\n\n**Highest fiber per serving:**\n${topFiber.map((f) => `• ${f.name} (${f.fiber.toFixed(1)} g fiber)`).join("\n")}\n\n**Lowest sodium per serving:**\n${lowSodium.map((f) => `• ${f.name} (${Math.round(f.sodium)} mg sodium)`).join("\n")}`,
        citations: [
          { label: `Nutrition Chart (${chart.daysRequested}-day)`, kind: "nutrition" },
          { label: "USDA FoodData Central", kind: "evidence", url: "https://fdc.nal.usda.gov/download-datasets/" },
        ],
      },
    };
  }

  // 9. BOARD-LEVEL OBESITY MEDICINE ENCYCLOPEDIA (ABOM / OMA / Endocrine Society)
  const obesityTopics = matchAllObesityTopics(q);
  const looksLikeObesityQuery = /\b(obesity|everything\s*about\s*obesity|eoss|edmonton|visceral|belly\s*fat|plateau|weight\s*loss|metabolism|fat\s*loss|insulin\s*resistance|leptin|ghrelin|glp[\s-]*1|ozempic|wegovy|mounjaro|zepbound|bariatric|sleeve|bypass|sleep\s*apnea|cortisol|craving|appetite|fatty\s*liver|masld|bmi|waist|best\s*(?:clinical\s*)?diet|mediterranean|dash\s*diet|intermittent\s*fasting|inflammation.*obesity|obesity.*inflammation|obesity.*cancer|obesity.*uric)\b/i.test(ql);
  if (looksLikeObesityQuery && obesityTopics.length > 0) {
    const sections = obesityTopics.map(
      (t) =>
        `### ${t.title}\n${t.summary}\n\n${t.keyPoints.map((k) => `• ${k}`).join("\n")}\n\n**🥗 Evidence-based next steps:**\n${t.practicalSteps.map((s) => `• ${s}`).join("\n")}\n\n**💬 Ask your doctor:** ${t.clinicianDiscussion}`
    );
    const activeLink = report
      ? `\n\n*Synced with **Report "${report.title}"** — ask about any specific marker or click below to build a tailored **Diet Chart PDF**.*`
      : "";
    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `${sections.join("\n\n")}${activeLink}`,
        citations: [
          ...obesityTopics.map((t) => ({ label: `Obesity Medicine: ${t.guidelineSource}`, kind: "evidence" as const })),
          ...(report ? [{ label: `Report: ${report.title}`, kind: "report" as const }] : []),
        ],
        actionButtons: [
          { label: "Build a 5-Day Diet PDF →", kind: "navigate", target: "nutrition" },
          { label: "Find Obesity Medicine →", kind: "open_doctors", target: "doctors", payload: { specialty: "Obesity Medicine" } },
        ],
      },
    };
  }

  // 9.5 ALL 23 MBBS/MD/MS SPECIALTIES BEDSIDE CLINICAL BRAIN (with SMART relevance-gated active-report cross-correlation!)
  const specTopic = matchSpecialtyClinicalTopic(q);
  if (specTopic) {
    const activeNotes: string[] = [];
    const isRelevantToCbc =
      CBC_INFLAM_RELEVANT_TOPICS.has(specTopic.id) ||
      (specTopic.id === "derm_acne_acanthosis" && /\bhair\b/i.test(ql)) ||
      /\b(inflam|blood|esr|hemoglobin|anemia|fatigue|obesity|fever|infection)\b/i.test(ql);
    const isRelevantToGlycemic =
      specTopic.id === "obgyn_pcos_menstrual" ||
      specTopic.id === "ophthalmology_eye" ||
      specTopic.id === "derm_acne_acanthosis" ||
      specTopic.id === "dentistry_periodontitis" ||
      specTopic.id === "migraine_headache_iih";

    if (report) {
      if (isRelevantToCbc) {
        const esr = getMarkerValueOnReport(report, "esr_mm_hr");
        const hb = getMarkerValueOnReport(report, "hemoglobin_g_dl");
        const eos = getMarkerValueOnReport(report, "eosinophils_pct");
        const wbc = getMarkerValueOnReport(report, "wbc_k_ul");
        if (esr) activeNotes.push(`**ESR:** ${esr.value} ${esr.unit} (${esr.status})`);
        if (hb) activeNotes.push(`**Hemoglobin:** ${hb.value} ${hb.unit} (${hb.status})`);
        if (wbc) activeNotes.push(`**WBC:** ${wbc.value} ${wbc.unit} (${wbc.status})`);
        if (eos && specTopic.id === "allergy_immunology") activeNotes.push(`**Eosinophils:** ${eos.value}% (${eos.status})`);
      }
      if (isRelevantToGlycemic) {
        const a1c = getMarkerValueOnReport(report, "hba1c_percent");
        const fpg = getMarkerValueOnReport(report, "fasting_glucose_mg_dl");
        if (a1c) activeNotes.push(`**HbA1c:** ${a1c.value}% (${a1c.status})`);
        if (fpg) activeNotes.push(`**Fasting Glucose:** ${fpg.value} ${fpg.unit} (${fpg.status})`);
      }
      if (activeNotes.length > 0 && report.detectedAgeYears) {
        activeNotes.push(`Age ${report.detectedAgeYears}${report.detectedSex ? ` / ${report.detectedSex}` : ""}`);
      }
    }
    const reportCorrelationLine = activeNotes.length
      ? `\n\n**🔗 Cross-correlation with Report "${report!.title}":** ${activeNotes.join(" · ")}${
          isRelevantToCbc &&
          getMarkerValueOnReport(report, "esr_mm_hr")?.status === "High" &&
          getMarkerValueOnReport(report, "hemoglobin_g_dl")?.status === "Normal"
            ? " — your normal Hemoglobin makes anemia less likely as the primary driver of your elevated ESR."
            : ""
        }`
      : "";

    const pool = context.availableClinicians?.length ? context.availableClinicians : PROTOTYPE_CLINICIANS;
    const matchedDocs = searchCliniciansWithFallback(pool, { specialty: specTopic.directorySpecialty });
    const docCards: AssistantDoctorCard[] = matchedDocs.listings.slice(0, 3).map((c) => ({
      name: `${c.name}${c.credential ? `, ${c.credential}` : ""}`,
      specialty: c.specialty,
      cityState: [c.city, c.state, c.zip].filter(Boolean).join(", "),
      telehealth: c.consultationMode === "Telehealth" || c.consultationMode === "Both",
      acceptingNew: c.isPrototypeListing ? true : undefined,
    }));

    return {
      nextMemory: { ...memory, lastSpecialty: specTopic.directorySpecialty },
      message: {
        id,
        role: "assistant",
        kind: "normal",
        createdAtIso: now,
        content: `### ${specTopic.title}\n\n**🧬 How It Works (Pathophysiology):** ${specTopic.pathophysiology}${reportCorrelationLine}\n\n**🔍 Common Possibilities a Doctor Evaluates:**\n${specTopic.differentialConsiderations.map((d) => `• ${d}`).join("\n")}\n\n**🧪 Tests & Workup Clinicians Check:**\n${specTopic.diagnosticWorkupOverview.map((w) => `• ${w}`).join("\n")}\n\n**🥗 Evidence-Based Diet, Lifestyle & Care Principles:**\n${specTopic.managementPrinciples.map((m) => `• ${m}`).join("\n")}\n\n**🚨 Red Flags (When to Seek Prompt Care / Call 911):**\n${specTopic.redFlags.map((r) => `• ${r}`).join("\n")}\n\n**🩺 Which Specialist to See:** **${specTopic.recommendedSpecialty}**\n\n**💬 Quick Clarifying Questions:** ${specTopic.historyQuestionsDoctorsAsk.slice(0, 2).join(" ")}`,
        citations: [
          { label: `Specialty: ${specTopic.specialty}`, kind: "evidence" },
          { label: `Clinical Guide: ${specTopic.clinicalSource}`, kind: "evidence" },
          ...(report ? [{ label: `Report: ${report.title}`, kind: "report" as const }] : []),
        ],
        doctorCards: docCards.length ? docCards : undefined,
        actionButtons: [
          {
            label: `Find ${specTopic.directorySpecialty} Near You →`,
            kind: "open_doctors",
            target: "doctors",
            payload: { specialty: specTopic.directorySpecialty },
          },
          ...(report ? [{ label: "Open Report Details →", kind: "navigate" as const, target: "reports" }] : []),
        ],
      },
    };
  }

  // 10. SPECIFIC BIOMARKER DEEP-DIVE (single or multi-marker match OR follow-up pronoun "it" / "lower it")
  const matchedKeys = MARKER_ALIASES.filter((a) => a.re.test(ql)).map((a) => a.key);
  if (matchedKeys.length >= 2 && report) {
    const blocks: string[] = [];
    for (const k of matchedKeys.slice(0, 6)) {
      const onReport = getMarkerValueOnReport(report, k);
      if (!onReport) continue;
      const dd = getMarkerClinicalDeepDive({
        key: k,
        label: onReport.label,
        value: onReport.value,
        displayValue: onReport.displayValue,
        unit: onReport.unit,
        refText: onReport.refText,
        status: onReport.status,
      });
      blocks.push(`• **${shortMarkerLabel(onReport.label)}: ${onReport.displayValue ?? onReport.value} ${onReport.unit}** (*${onReport.status}*) — ${dd.statusMeaning}`);
    }
    if (blocks.length > 0) {
      const advLines = (report.crossPanelAdvisories ?? []).map((a) => `• **${a.title}:** ${a.summary}`);
      return {
        nextMemory: { ...memory, lastMarkerKey: matchedKeys[0] },
        message: {
          id,
          role: "assistant",
          kind: "normal",
          createdAtIso: now,
          content: `Here are the requested results from **Report "${report.title}"**:\n\n${blocks.join("\n")}${
            advLines.length ? `\n\n**Cross-panel context:**\n${advLines.join("\n")}` : ""
          }\n\nAsk about any single marker above for its full causes, doctor workup, and safe improvement steps.`,
          citations: [
            { label: `Report: ${report.title}`, kind: "report" },
            ...((report.crossPanelAdvisories?.length ?? 0) > 0
              ? [{ label: "Cross-Panel Advisory Engine", kind: "risk" as const }]
              : []),
          ],
          actionButtons: [
            { label: "Find Nearby Doctors →", kind: "open_doctors", target: "doctors" },
            { label: "Open Report Details →", kind: "navigate", target: "reports" },
          ],
        },
      };
    }
  }

  let matchedKey: string | undefined = matchedKeys[0];
  if (!matchedKey && memory.lastMarkerKey && /\b(it|that|this|lower it|improve it|fix it|normal)\b/i.test(ql)) {
    matchedKey = memory.lastMarkerKey;
  }
  if (matchedKey) {
    const onReport = getMarkerValueOnReport(report, matchedKey);
    const spec = UNIVERSAL_LAB_CATALOG.find((s) => s.key === matchedKey);
    const coreMeta = BIOMARKER_METADATA.find((m) => m.key === matchedKey);
    const label = onReport?.label ?? spec?.label ?? coreMeta?.label ?? matchedKey;
    const dd = getMarkerClinicalDeepDive({
      key: matchedKey,
      label,
      value: onReport?.value,
      displayValue: onReport?.displayValue,
      unit: onReport?.unit ?? spec?.unit ?? coreMeta?.unit,
      refText: onReport?.refText ?? spec?.refText ?? (coreMeta ? `${coreMeta.refLow}–${coreMeta.refHigh} ${coreMeta.unit}` : undefined),
      status: onReport?.status ?? (/\b(high|elevated)\b/i.test(ql) ? "High" : /\blow\b/i.test(ql) ? "Low" : "Normal"),
    });

    const headerLine = onReport
      ? `### ${shortMarkerLabel(label)} — **${onReport.displayValue ?? onReport.value} ${onReport.unit}** (*${onReport.status}* on Report "${report!.title}")`
      : `### ${shortMarkerLabel(label)} — General Clinical Guide`;

    return {
      nextMemory: { ...memory, lastMarkerKey: matchedKey },
      message: {
        id,
        role: "assistant",
        kind: onReport?.status === "Critical" ? "urgent" : "normal",
        createdAtIso: now,
        content: `${headerLine}\n\n**What this means:** ${dd.statusMeaning}\n\n**Biological role:** ${dd.biologicalRole}\n\n**Common causes doctors evaluate:**\n${dd.commonCauses.map((c) => `• ${c}`).join("\n")}\n\n**How to improve safely:**\n${dd.howToImproveSafely.map((s) => `• ${s}`).join("\n")}\n\n**What doctors check next:**\n${dd.whatDoctorsCheckNext.map((n) => `• ${n}`).join("\n")}\n\n**Typical retest window:** ${dd.typicalRetestWindow}`,
        citations: [
          ...(onReport && report ? [{ label: `Report: ${report.title}`, kind: "report" as const }] : []),
          { label: `Clinical Guide: ${dd.clinicalSource}`, kind: "evidence" as const },
        ],
        actionButtons: [
          { label: "Find Nearby Doctors →", kind: "open_doctors", target: "doctors" },
          ...(report ? [{ label: "Open Report Details →", kind: "navigate" as const, target: "reports" }] : []),
        ],
      },
    };
  }

  // 11. ACTIVE REPORT TRIGGER / FULL SUMMARY
  if (report && /\b(trigger|focus|why|condition|summarize|summary|all markers|overview|explain|meaning|risk|red flag)\b/i.test(ql)) {
    const exp = generateDetailedReportExplanation({
      biomarkers: report.biomarkers,
      extendedLabs: report.extendedLabs,
      sex: report.detectedSex,
      ageYears: report.detectedAgeYears,
    });
    const coreValues = BIOMARKER_METADATA.filter((m) => typeof report.biomarkers[m.key] === "number")
      .map((m) => `${m.label}: ${report.biomarkers[m.key]}${m.unit === "%" ? "%" : " " + m.unit}`);
    const extValues = (report.extendedLabs ?? [])
      .slice(0, 12)
      .map((l) => `• ${shortMarkerLabel(l.label)}: **${l.displayValue ?? l.value}${l.unit ? " " + l.unit : ""}** (${l.status || "Normal"})`);
    const triggerLines = report.triggeredConditions.map(
      (t) => `• **${t.healthFocus}**: ${t.matchedRules.join(", ")}`
    );
    const patterns = exp.patternInsights.map((p) => `• **${p.title}:** ${p.detail}`).join("\n");

    return {
      nextMemory: memory,
      message: {
        id,
        role: "assistant",
        kind: report.redFlags.length > 0 ? "urgent" : "normal",
        createdAtIso: now,
        content: `${exp.executiveOverview}${
          triggerLines.length ? `\n\n**Matched metabolic focus rules:**\n${triggerLines.join("\n")}` : ""
        }${coreValues.length ? `\n\n**Core values:** ${coreValues.join(" · ")}` : ""}${
          extValues.length ? `\n\n**Detected panel results:**\n${extValues.join("\n")}` : ""
        }${patterns ? `\n\n**Clinical patterns:**\n${patterns}` : ""}\n\n${exp.boundaryNote}`,
        citations: [
          { label: `Report: ${report.title}`, kind: "report" },
          { label: `Risk Engine (${report.mlRiskSummary.modelVersion})`, kind: "risk" },
        ],
        actionButtons: [
          { label: "Open Report Details →", kind: "navigate", target: "reports" },
          { label: "Find Nearby Doctors →", kind: "open_doctors", target: "doctors" },
        ],
      },
    };
  }

  // 12. WARM CONVERSATIONAL FALLBACK (never dead or stale)
  const fallbackHints = getContextAwarePrompts(report, chart).slice(0, 3);
  return {
    nextMemory: memory,
    message: {
      id,
      role: "assistant",
      kind: "normal",
      createdAtIso: now,
      content: `I'm here to help${report ? ` with **Report "${report.title}"**` : ""}! 😊 Try asking me one of these:\n${fallbackHints.map((h) => `• *"${h}"*`).join("\n")}`,
      citations: report ? [{ label: `Report: ${report.title}`, kind: "report" }] : [],
      actionButtons: [
        { label: "Go to Test Reports →", kind: "navigate", target: "reports" },
        { label: "Find Nearby Doctors →", kind: "open_doctors", target: "doctors" },
      ],
    },
  };
}

/**
 * Backwards-compatible wrapper used by existing callers & unit tests.
 */
export function answerAssistantQuestion(
  question: string,
  context: {
    activeReport: ReviewedReport | null;
    activeChart: NutritionChart | null;
    emergencyRegion: EmergencyRegion;
    customEmergencyNumber?: string;
  }
): AssistantMessage {
  return runMark2CareAgent(question, context).message;
}

export function routeFromTarget(target?: string): WorkspaceRoute {
  const valid: WorkspaceRoute[] = ["overview", "profile", "reports", "nutrition", "doctors", "messages", "assistant", "clinician"];
  return valid.includes(target as WorkspaceRoute) ? (target as WorkspaceRoute) : "overview";
}
