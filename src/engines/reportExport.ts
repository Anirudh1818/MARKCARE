import { LAB_PANEL_ORDER } from "../data/labCatalog";
import { evaluateDietTriggers } from "./dietTriggerEngine";
import {
  generateDetailedReportExplanation,
  generateMarkerRemark,
  type MarkerRemarkContext,
} from "./reportExplanationEngine";
import { redactPiiText } from "./reportParser";
import { BIOMARKER_METADATA, classifyBiomarkerValue } from "./unitNormalizer";
import type {
  DetailedReportExplanation,
  ExtendedLabObservation,
  ReviewedReport,
} from "../types/mark2";

export interface PrintableLabRow {
  key: string;
  label: string;
  resultText: string;
  refText: string;
  status: string;
  remark: string;
}

export interface PrintableLabSection {
  panel: string;
  rows: PrintableLabRow[];
}

export interface PrintableReportData {
  id: string;
  title: string;
  focusLabel: string;
  reviewedAtIso: string;
  deIdentified: true;
  explanation: DetailedReportExplanation;
  sections: PrintableLabSection[];
}

function buildRemarkCtx(report: ReviewedReport): MarkerRemarkContext {
  const ext = report.extendedLabs ?? [];
  return {
    sex: report.detectedSex,
    wbcValue: ext.find((x) => x.key === "wbc_k_ul")?.value ?? null,
    hbValue: ext.find((x) => x.key === "hemoglobin_g_dl")?.value ?? null,
    plateletValue: ext.find((x) => x.key === "platelets_k_ul")?.value ?? null,
    tshValue: ext.find((x) => x.key === "tsh_miu_l")?.value ?? null,
    fastingGlucose: report.biomarkers.fasting_glucose_mg_dl ?? null,
    hba1c: report.biomarkers.hba1c_percent ?? null,
    triglycerides: report.biomarkers.triglycerides_mg_dl ?? null,
    creatinine: ext.find((x) => x.key === "creatinine_mg_dl")?.value ?? null,
  };
}

/**
 * Builds a strictly de-identified, print-ready view model for PDF export via `@media print`.
 * Omits `rawExtractedTextPreview` and `sourceLine`, and redacts any PII patterns in title/text.
 */
export function buildPrintableReportData(report: ReviewedReport): PrintableReportData {
  const explanation = generateDetailedReportExplanation({
    biomarkers: report.biomarkers,
    extendedLabs: report.extendedLabs,
    sex: report.detectedSex,
    ageYears: report.detectedAgeYears,
  });
  const ctx = buildRemarkCtx(report);
  const safeTitle = redactPiiText(report.title || "Reviewed Lab Report").redacted;

  const sections: PrintableLabSection[] = [];

  const coreRows: PrintableLabRow[] = [];
  for (const m of BIOMARKER_METADATA) {
    const val = report.biomarkers[m.key];
    if (typeof val !== "number") continue;
    const status = classifyBiomarkerValue(m.key, val);
    const refText = `${m.refLow}–${m.refHigh} ${m.unit}`;
    coreRows.push({
      key: m.key,
      label: m.label,
      resultText: `${val} ${m.unit}`.trim(),
      refText,
      status,
      remark: generateMarkerRemark({
        key: m.key,
        label: m.label,
        value: val,
        unit: m.unit,
        refText,
        status,
        ctx,
      }),
    });
  }
  if (coreRows.length > 0) {
    sections.push({ panel: "Core Metabolic Biomarkers", rows: coreRows });
  }

  const extByPanel = new Map<string, ExtendedLabObservation[]>();
  for (const ex of report.extendedLabs ?? []) {
    if (!extByPanel.has(ex.panel)) extByPanel.set(ex.panel, []);
    extByPanel.get(ex.panel)!.push(ex);
  }
  for (const panel of LAB_PANEL_ORDER) {
    const items = extByPanel.get(panel);
    if (!items || items.length === 0) continue;
    sections.push({
      panel,
      rows: items.map((ex) => ({
        key: ex.key,
        label: ex.label,
        resultText: `${ex.displayValue ?? ex.value}${ex.unit ? " " + ex.unit : ""}`,
        refText: ex.refText || "—",
        status: ex.status || "Normal",
        remark: generateMarkerRemark({
          key: ex.key,
          label: ex.label,
          value: ex.value,
          displayValue: ex.displayValue,
          unit: ex.unit,
          refText: ex.refText,
          status: ex.status || "Normal",
          ctx,
        }),
      })),
    });
  }

  return {
    id: report.id,
    title: safeTitle,
    focusLabel: evaluateDietTriggers(report.biomarkers).displayFocusLabel,
    reviewedAtIso: report.reviewedAtIso,
    deIdentified: true,
    explanation,
    sections,
  };
}
