import type {
  AssistantActionButton,
  AssistantCitation,
  AssistantMessage,
  NutritionChart,
  PatientProfile,
  ReviewedReport,
} from "../types/mark2";
import {
  runMark2CareAgent,
  type AgentMemory,
  type AgentTurnResult,
  type AssistantContext,
} from "./assistantEngine";
import { redactPiiText } from "./reportParser";
import { BIOMARKER_METADATA, classifyBiomarkerValue } from "./unitNormalizer";

/**
 * Builds a strictly PII-free summary string safe to pass to /api/chat.
 * NEVER includes displayName, email, phone, address, raw OCR text, sourceFileName, or patientNotes.
 */
export function buildDeidentifiedAiContext(params: {
  profile?: PatientProfile | null;
  activeReport: ReviewedReport | null;
  activeChart: NutritionChart | null;
}): string {
  const lines: string[] = [];
  const { profile, activeReport, activeChart } = params;

  // Non-PII demographic & diet baseline
  const demoParts: string[] = [];
  const age = activeReport?.detectedAgeYears ?? profile?.ageYears;
  if (typeof age === "number" && age > 0) demoParts.push(`Age: ${age}`);
  if (activeReport?.detectedSex) demoParts.push(`Sex: ${activeReport.detectedSex}`);
  if (profile?.heightCm) demoParts.push(`Height: ${profile.heightCm} cm`);
  if (profile?.weightKg) demoParts.push(`Weight: ${profile.weightKg} kg`);
  if (profile?.defaultFoodPreference) demoParts.push(`Diet preference: ${profile.defaultFoodPreference}`);
  if (profile?.defaultExcludedAllergens?.length) {
    demoParts.push(`Excluded allergens: ${profile.defaultExcludedAllergens.join(", ")}`);
  }
  if (demoParts.length) {
    lines.push(`Demographics & Preferences: ${demoParts.join(" · ")}`);
  }

  // Active lab report numeric/qualitative markers ONLY (no raw OCR text or filenames)
  if (activeReport) {
    const safeTitle = redactPiiText(activeReport.title || "Lab Report").redacted.slice(0, 80);
    lines.push(`Active Lab Report Label: "${safeTitle}"`);
    const markerEntries: string[] = [];

    for (const meta of BIOMARKER_METADATA) {
      const val = activeReport.biomarkers[meta.key];
      if (typeof val !== "number") continue;
      const st = classifyBiomarkerValue(meta.key, val);
      markerEntries.push(`${meta.label}: ${val} ${meta.unit} (ref ${meta.refLow}-${meta.refHigh}, ${st})`);
    }
    for (const ex of activeReport.extendedLabs ?? []) {
      markerEntries.push(
        `${ex.label}: ${ex.displayValue ?? ex.value}${ex.unit ? " " + ex.unit : ""}${ex.refText ? ` (ref ${ex.refText})` : ""} (${ex.status || "Normal"})`
      );
    }

    if (markerEntries.length > 0) {
      lines.push(`Detected Markers (${markerEntries.length}): ${markerEntries.join("; ")}`);
    } else {
      lines.push("Detected Markers: none recorded yet.");
    }
  } else {
    lines.push("Active Lab Report: none loaded.");
  }

  // Active nutrition chart summary
  if (activeChart) {
    const avgFiber =
      activeChart.days.reduce((s, d) => s + d.totalFiberG, 0) / Math.max(activeChart.days.length, 1);
    const avgProtein =
      activeChart.days.reduce((s, d) => s + d.totalProteinG, 0) / Math.max(activeChart.days.length, 1);
    const avgSodium =
      activeChart.days.reduce((s, d) => s + d.totalSodiumMg, 0) / Math.max(activeChart.days.length, 1);
    lines.push(
      `Active Nutrition Chart: ${activeChart.daysRequested}-day ${activeChart.foodPreference}, avg $${activeChart.averageDailyCostUsd.toFixed(2)}/day (budget $${activeChart.dailyBudgetUsd.toFixed(2)}/day), fiber ~${avgFiber.toFixed(1)} g/day, protein ~${avgProtein.toFixed(1)} g/day, sodium ~${Math.round(avgSodium)} mg/day, excluded allergens: ${activeChart.excludedAllergens.length ? activeChart.excludedAllergens.join(", ") : "none"}.`
    );
  } else {
    lines.push("Active Nutrition Chart: none generated yet.");
  }

  return lines.join("\n");
}

const LOCAL_EMERGENCY_RE =
  /\b(chest pain|shortness of breath|can'?t breathe|difficulty breathing|stroke|be[\s-]*fast|numbness|slurred speech|facial droop|thunderclap|worst(?:\s+headache)?\s+of\s+my\s+life|sudden\s+vision\s+loss|loss\s+of\s+bowel|cauda\s+equina|fainting|unconscious|suicid|kill myself|self[\s-]*harm|overdose|severe bleeding|heart attack|anaphylaxis|throat\s+(?:closing|swelling)|severe\s+allergic)\b/i;

function isDirectLocalToolIntent(question: string, memory?: AgentMemory): boolean {
  const ql = question.toLowerCase();
  // Emergency ALWAYS local immediately
  if (LOCAL_EMERGENCY_RE.test(ql)) return true;
  // Direct Report PDF download
  if (
    (/\b(download|export|print|get\s*pdf|save\s*as\s*pdf|pdf\s*of)\b/i.test(ql) &&
      /\b(report|lab|results?|summary)\b/i.test(ql) &&
      !/\b(diet|meal|menu|nutrition\s*chart)\b/i.test(ql)) ||
    /^\s*report\s*pdf\s*[?.!]*$/i.test(ql)
  ) {
    return true;
  }
  // Direct Diet Chart PDF download
  if (
    /\b(download|print|export)\b/i.test(ql) &&
    /\b(diet|nutrition|meal|chart|pdf)\b/i.test(ql) &&
    !/\b(make|build|create|generate|new|under\s*\$)\b/i.test(ql)
  ) {
    return true;
  }
  // Direct In-Chat Diet Chart builder (uses real local USDA solver)
  if (
    /\b(make|build|create|generate|give|plan)\b.*\b(diet|meal|menu|chart|pdf)\b/i.test(ql) ||
    /\b(build|make|create|generate)\s+(?:a\s+)?(?:\d[\s-]*day\s+)?(?:veg|vegan|pesc|budget)?.*diet\b/i.test(ql) ||
    (Boolean(memory?.lastDietPrefs) &&
      /\b(make\s*it|switch\s*to|try\s*under)\b/i.test(ql) &&
      /\b(veg|vegan|pesc|under\s*\$|\$\d+|peanut|milk|dairy|egg|soy|wheat|gluten|fish|nut)\b/i.test(ql))
  ) {
    return true;
  }
  // Direct Find a Doctor near [location]
  if (
    /\b(find|nearby|near)\b/i.test(ql) &&
    /\b(doctor|specialist|clinician|endocrinologist|cardiologist|nephrologist|urologist|gastroenterologist|oncologist|dermatologist|neurologist|psychiatrist|orthopedist|dietitian|nutritionist|ob[\s-]*gyn|pediatrician|ophthalmologist|ent|pulmonologist|rheumatologist)\b/i.test(ql)
  ) {
    return true;
  }
  // Direct Dark/Light theme toggle request
  if (/\b(toggle|switch|enable|turn\s+on)\b.*\b(dark\s*mode|light\s*mode|theme)\b/i.test(ql)) {
    return true;
  }
  return false;
}

function buildSmartActionButtons(
  question: string,
  replyText: string,
  activeReport: ReviewedReport | null,
  activeChart: NutritionChart | null
): AssistantActionButton[] {
  const combined = `${question} ${replyText}`.toLowerCase();
  const buttons: AssistantActionButton[] = [];

  if (activeReport && /\b(report|lab|esr|hemoglobin|wbc|platelet|hba1c|glucose|cholesterol|triglyceride|thyroid|tsh|uric|vitamin|marker)\b/i.test(combined)) {
    buttons.push({ label: `📄 Download Report "${activeReport.title}" PDF`, kind: "download_report_pdf" });
  }
  if (/\b(diet|obesity|weight|nutrition|meal|fatty\s*liver|uric\s*acid|prediabetes|diabetes|cholesterol|fiber|protein)\b/i.test(combined)) {
    if (activeChart) {
      buttons.push({ label: "📄 Download Diet Chart PDF", kind: "download_diet_pdf" });
    } else {
      buttons.push({ label: "Open Nutrition Plan →", kind: "navigate", target: "nutrition" });
    }
  }
  if (/\b(doctor|specialist|clinician|cardiology|endocrinology|dermatology|neurology|psychiatry|orthopedics|ob-?gyn|gastroenterology|nephrology|urology|oncology|hematology|pulmonology|rheumatology|infectious|ophthalmology|ent|pediatrics|allergy)\b/i.test(combined)) {
    buttons.push({ label: "Find Nearby Specialists →", kind: "open_doctors", target: "doctors" });
  }
  return buttons.slice(0, 3);
}

export interface HybridAgentTurnResult extends AgentTurnResult {
  usedLiveAi: boolean;
  liveModel?: string;
}

/**
 * 3-Tier Hybrid Orchestrator:
 *   Tier 1: Instant local emergency triage & real workspace action tools (never delayed by network).
 *   Tier 2: Same-origin POST /api/chat (server-only GEMINI_API_KEY) with strictly de-identified context.
 *   Tier 3: Seamless offline fallback to upgraded pure `runMark2CareAgent`.
 */
export async function generateHybridAssistantReply(
  question: string,
  context: AssistantContext,
  history: AssistantMessage[] = [],
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<HybridAgentTurnResult> {
  // Tier 1: Emergency & direct local workspace tools always execute immediately offline
  if (isDirectLocalToolIntent(question, context.memory)) {
    const localResult = runMark2CareAgent(question, context);
    return { ...localResult, usedLiveAi: false };
  }

  // Tier 2: Attempt same-origin /api/chat (server-side GEMINI_API_KEY only; no client key headers)
  const fetchFn = options?.fetchImpl ?? (typeof fetch !== "undefined" ? fetch : undefined);
  if (fetchFn) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 15000);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };

      const deidentifiedContext = buildDeidentifiedAiContext({
        profile: context.profile,
        activeReport: context.activeReport,
        activeChart: context.activeChart,
      });

      const compactHistory = history.slice(-10).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 1500),
      }));

      const res = await fetchFn("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: question,
          history: compactHistory,
          deidentifiedContext,
        }),
        signal: controller.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as {
          configured?: boolean;
          fallback?: boolean;
          reply?: string;
          model?: string;
        };
        if (data.configured && !data.fallback && typeof data.reply === "string" && data.reply.trim()) {
          const citations: AssistantCitation[] = [
            { label: "Live AI Doctor · Gemini", kind: "evidence" },
            ...(context.activeReport
              ? [{ label: `Report: ${context.activeReport.title}`, kind: "report" as const }]
              : []),
          ];
          const actionButtons = buildSmartActionButtons(
            question,
            data.reply,
            context.activeReport,
            context.activeChart
          );
          return {
            usedLiveAi: true,
            liveModel: data.model,
            nextMemory: { ...(context.memory ?? {}) },
            message: {
              id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              role: "assistant",
              kind: "normal",
              createdAtIso: new Date().toISOString(),
              content: data.reply.trim(),
              citations,
              actionButtons: actionButtons.length ? actionButtons : undefined,
            },
          };
        }
      }
    } catch {
      // Silently fall through to Tier 3 offline clinical engine
    } finally {
      clearTimeout(timer);
    }
  }

  // Tier 3: Seamless upgraded offline fallback
  const fallbackResult = runMark2CareAgent(question, context);
  return { ...fallbackResult, usedLiveAi: false };
}
