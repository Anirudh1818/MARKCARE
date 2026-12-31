import React, { useEffect, useMemo, useRef, useState } from "react";
import { RangeBar } from "../components/RangeBar";
import { LAB_PANEL_ORDER, UNIVERSAL_LAB_CATALOG } from "../data/labCatalog";
import { SAMPLE_REPORTS } from "../data/sampleReports";
import { buildCrossPanelAdvisories } from "../engines/crossPanelEngine";
import { evaluateDietTriggers } from "../engines/dietTriggerEngine";
import { analyzeReportForNutrition } from "../engines/nutritionEngine";
import { detectRedFlags, getEmergencyDisplay } from "../engines/redFlagEngine";
import {
  classifyDetectedReportType,
  generateDetailedReportExplanation,
  generateMarkerRemark,
  getMarkerClinicalDeepDive,
  isFlaggedStatus,
  recommendSpecialistForReport,
  type MarkerClinicalDeepDive,
  type MarkerRemarkContext,
  type SpecialistRecommendation,
} from "../engines/reportExplanationEngine";
import { buildPrintableReportData } from "../engines/reportExport";
import { parseUploadedReportFile } from "../engines/reportParser";
import { computeMlRiskSummary } from "../engines/riskEngine";
import {
  BIOMARKER_METADATA,
  calculateBmiFromMetrics,
  classifyBiomarkerValue,
} from "../engines/unitNormalizer";
import { selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type {
  BiomarkerPanel,
  CrossPanelAdvisory,
  DetailedReportExplanation,
  ExtendedLabObservation,
  ReviewedReport,
  WorkspaceRoute,
} from "../types/mark2";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function panelFlagCount(labs: ExtendedLabObservation[]): number {
  return labs.filter((l) => l.status && l.status !== "Normal").length;
}

function buildRemarkCtx(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = [],
  sex?: "Male" | "Female"
): MarkerRemarkContext {
  return {
    sex,
    wbcValue: extendedLabs.find((x) => x.key === "wbc_k_ul")?.value ?? null,
    hbValue: extendedLabs.find((x) => x.key === "hemoglobin_g_dl")?.value ?? null,
    plateletValue: extendedLabs.find((x) => x.key === "platelets_k_ul")?.value ?? null,
    tshValue: extendedLabs.find((x) => x.key === "tsh_miu_l")?.value ?? null,
    fastingGlucose: biomarkers.fasting_glucose_mg_dl ?? null,
    hba1c: biomarkers.hba1c_percent ?? null,
    triglycerides: biomarkers.triglycerides_mg_dl ?? null,
    creatinine: extendedLabs.find((x) => x.key === "creatinine_mg_dl")?.value ?? null,
  };
}

const SEX_SPECIFIC_KEYS = new Set([
  "uric_acid_mg_dl",
  "esr_mm_hr",
  "hemoglobin_g_dl",
  "creatinine_mg_dl",
  "ferritin_ng_ml",
]);

function buildDefaultExpandedMap(
  biomarkers: BiomarkerPanel,
  extendedLabs: ExtendedLabObservation[] = []
): Record<string, boolean> {
  const expanded: Record<string, boolean> = {};
  for (const meta of BIOMARKER_METADATA) {
    const val = biomarkers[meta.key];
    if (typeof val !== "number") continue;
    if (isFlaggedStatus(classifyBiomarkerValue(meta.key, val))) {
      expanded[meta.key] = true;
    }
  }
  for (const ex of extendedLabs) {
    if (isFlaggedStatus(ex.status)) {
      expanded[ex.key] = true;
    }
  }
  return expanded;
}

export const ReportsPage: React.FC<{
  navigate: (route: WorkspaceRoute) => void;
  onFindDoctors?: (rec: SpecialistRecommendation) => void;
}> = ({ navigate, onFindDoctors }) => {
  const { state, addReport, deleteReport, setActiveReport } = useWorkspace();
  const activeReport = selectActiveReport(state);
  const emergency = getEmergencyDisplay(
    state.profile.emergencyRegion,
    state.profile.customEmergencyNumber,
    state.profile.emergencyArea
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const verifierRef = useRef<HTMLElement>(null);
  const lastImageFileRef = useRef<File | null>(null);
  const [imageRotation, setImageRotation] = useState<0 | 90 | 180 | 270>(0);
  const [imageThumbUrl, setImageThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (imageThumbUrl) URL.revokeObjectURL(imageThumbUrl);
    };
  }, [imageThumbUrl]);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [uploadedFileMeta, setUploadedFileMeta] = useState<{
    name: string;
    sizeLabel: string;
    isImage: boolean;
    status: "reading" | "done" | "error";
    detail: string;
  } | null>(null);

  // Human-in-the-loop draft verification state
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSourceName, setDraftSourceName] = useState("");
  const [draftSourceType, setDraftSourceType] = useState<ReviewedReport["sourceType"]>("manual");
  const [draftAgeYears, setDraftAgeYears] = useState<string>(
    state.profile.ageYears !== null ? String(state.profile.ageYears) : ""
  );
  const [draftSex, setDraftSex] = useState<"Male" | "Female" | "">("");
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [draftInequalities, setDraftInequalities] = useState<Partial<Record<keyof BiomarkerPanel, string>>>({});
  const [draftExtended, setDraftExtended] = useState<ExtendedLabObservation[]>([]);
  const [draftConversions, setDraftConversions] = useState<string[]>([]);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);
  const [draftPiiRedacted, setDraftPiiRedacted] = useState(false);
  const [draftNotes, setDraftNotes] = useState("");
  const [draftPreview, setDraftPreview] = useState("");
  const [draftPanelTab, setDraftPanelTab] = useState<string>("ALL");
  const [activePanelTab, setActivePanelTab] = useState<string>("ALL");
  const [showManualAddCore, setShowManualAddCore] = useState(false);
  const [draftNonce, setDraftNonce] = useState(0);
  const [showEditor, setShowEditor] = useState(false);
  const [printTargetId, setPrintTargetId] = useState<string | null>(null);
  const [expandedDraftKeys, setExpandedDraftKeys] = useState<Record<string, boolean>>({});
  const [expandedActiveKeys, setExpandedActiveKeys] = useState<Record<string, boolean>>({});

  const toggleExpanded = (
    setter: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
    key: string
  ) => {
    setter((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderDeepDiveToggle = (
    status: string,
    expanded: boolean,
    onToggle: () => void
  ) => {
    const norm = status.toLowerCase();
    const isCritical = norm === "critical";
    const flagged = isFlaggedStatus(status);
    const cls = `deep-dive-toggle${isCritical ? " critical" : flagged ? " flagged" : ""}`;
    return (
      <button
        type="button"
        className={cls}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        {expanded ? "Hide clinical deep dive ▴" : flagged ? "Why is this flagged? Clinical deep dive ▾" : "Clinical deep dive ▾"}
      </button>
    );
  };

  const renderDeepDiveSubRow = (
    rowKey: string,
    status: string,
    deepDive: MarkerClinicalDeepDive
  ) => {
    const norm = status.toLowerCase();
    const toneClass =
      norm === "critical" ? " tone-critical" : isFlaggedStatus(status) ? " tone-flagged" : "";
    return (
      <tr key={`${rowKey}-deep-dive`} className="deep-dive-row">
        <td colSpan={4}>
          <div className={`deep-dive-panel${toneClass}`}>
            <div className="deep-dive-grid">
              <div className="deep-dive-box">
                <h4>Biological Role</h4>
                <p>{deepDive.biologicalRole}</p>
              </div>
              <div className="deep-dive-box">
                <h4>What This Result Means</h4>
                <p>{deepDive.statusMeaning}</p>
              </div>
            </div>

            <div className="deep-dive-grid">
              <div className="deep-dive-box">
                <h4>Common Causes Doctors Evaluate</h4>
                <ul>
                  {deepDive.commonCauses.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="deep-dive-box">
                <h4>What Doctors Check Next</h4>
                <ul>
                  {deepDive.whatDoctorsCheckNext.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="deep-dive-grid">
              <div className="deep-dive-box">
                <h4>How to Improve Safely</h4>
                <ul>
                  {deepDive.howToImproveSafely.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="callout callout-danger small" style={{ margin: 0 }}>
                <strong style={{ display: "block", marginBottom: 4 }}>Warning Signs to Watch</strong>
                <ul style={{ margin: 0, paddingLeft: 17 }}>
                  {deepDive.warningSignsToWatch.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="deep-dive-meta">
              <span>
                <strong>Typical retest window:</strong> {deepDive.typicalRetestWindow}
              </span>
              <span className="badge badge-neutral">{deepDive.clinicalSource}</span>
            </div>
          </div>
        </td>
      </tr>
    );
  };

  const hasDietPlanForReport = (reportId: string): boolean => {
    if (state.activeNutritionChart?.reportId === reportId) return true;
    return state.savedNutritionCharts.some((c) => c.reportId === reportId);
  };

  const handleDownloadPdf = (report: ReviewedReport) => {
    setActiveReport(report.id);
    setPrintTargetId(report.id);
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  useEffect(() => {
    const onAfterPrint = () => setPrintTargetId(null);
    window.addEventListener("afterprint", onAfterPrint);
    return () => window.removeEventListener("afterprint", onAfterPrint);
  }, []);

  const printableReport = useMemo(() => {
    if (printTargetId) {
      return state.reports.find((r) => r.id === printTargetId) ?? activeReport;
    }
    return activeReport;
  }, [printTargetId, state.reports, activeReport]);

  useEffect(() => {
    if (showEditor && draftNonce > 0) {
      const id = window.setTimeout(() => {
        verifierRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [showEditor, draftNonce]);

  useEffect(() => {
    if (activeReport) {
      setExpandedActiveKeys(buildDefaultExpandedMap(activeReport.biomarkers, activeReport.extendedLabs));
    } else {
      setExpandedActiveKeys({});
    }
  }, [activeReport?.id]);

  const openDraft = (params: {
    title: string;
    sourceFileName: string;
    sourceType: ReviewedReport["sourceType"];
    biomarkers: BiomarkerPanel;
    ageYears?: number | null;
    sex?: "Male" | "Female";
    piiRedacted?: boolean;
    inequalityNotes?: Partial<Record<keyof BiomarkerPanel, string>>;
    extendedLabs?: ExtendedLabObservation[];
    conversions?: string[];
    warnings?: string[];
    rawPreview?: string;
    expandManualCore?: boolean;
  }) => {
    const nextValues: Record<string, string> = {};
    for (const meta of BIOMARKER_METADATA) {
      const v = params.biomarkers[meta.key];
      nextValues[meta.key] = typeof v === "number" ? String(v) : "";
    }
    // Only auto-fill baseline BMI from profile when Core Metabolic values are present or user clicked Manual
    const hasAnyCore = Object.values(params.biomarkers).some((v) => typeof v === "number");
    if ((hasAnyCore || params.expandManualCore) && !nextValues.bmi_kg_m2) {
      const profileBmi = calculateBmiFromMetrics(state.profile.heightCm, state.profile.weightKg);
      if (profileBmi !== null) nextValues.bmi_kg_m2 = String(profileBmi);
    }
    setDraftTitle(params.title);
    setDraftSourceName(params.sourceFileName);
    setDraftSourceType(params.sourceType);
    setDraftAgeYears(
      params.ageYears !== undefined && params.ageYears !== null
        ? String(params.ageYears)
        : state.profile.ageYears !== null
        ? String(state.profile.ageYears)
        : ""
    );
    setDraftSex(params.sex ?? "");
    setDraftValues(nextValues);
    setDraftInequalities(params.inequalityNotes ?? {});
    setDraftExtended(params.extendedLabs ?? []);
    setDraftConversions(params.conversions ?? []);
    setDraftWarnings(params.warnings ?? []);
    setDraftPiiRedacted(Boolean(params.piiRedacted));
    setDraftPreview(params.rawPreview ?? "");
    setDraftPanelTab("ALL");
    setExpandedDraftKeys(buildDefaultExpandedMap(params.biomarkers, params.extendedLabs));
    setShowManualAddCore(Boolean(params.expandManualCore));
    setDraftNotes("");
    setErrorMsg("");
    setShowEditor(true);
    setDraftNonce((n) => n + 1);
  };

  const processFile = async (file: File, rotateDeg?: 0 | 90 | 180 | 270) => {
    const isImage = /\.(png|jpe?g|webp)$/i.test(file.name) || /^image\//i.test(file.type || "");
    if (isImage) {
      if (lastImageFileRef.current !== file) {
        if (imageThumbUrl) URL.revokeObjectURL(imageThumbUrl);
        setImageThumbUrl(URL.createObjectURL(file));
      }
      lastImageFileRef.current = file;
    } else {
      lastImageFileRef.current = null;
      if (imageThumbUrl) URL.revokeObjectURL(imageThumbUrl);
      setImageThumbUrl(null);
    }

    const sizeLabel = formatFileSize(file.size);
    setBusy(true);
    setErrorMsg("");
    setUploadedFileMeta({
      name: file.name,
      sizeLabel,
      isImage,
      status: "reading",
      detail: rotateDeg !== undefined ? `Re-scanning image rotated ${rotateDeg}°…` : "Reading file privately in this browser…",
    });
    setProgress("Reading file privately in this browser…");
    try {
      const draft = await parseUploadedReportFile(
        file,
        (msg) => {
          setProgress(msg);
          setUploadedFileMeta({ name: file.name, sizeLabel, isImage, status: "reading", detail: msg });
        },
        rotateDeg !== undefined ? { rotateDeg } : undefined
      );
      const coreCount = Object.keys(draft.biomarkers).length;
      const extCount = draft.extendedLabs.length;
      openDraft({
        title: draft.title,
        sourceFileName: draft.sourceFileName,
        sourceType: draft.sourceType,
        biomarkers: draft.biomarkers,
        ageYears: draft.detectedAgeYears,
        sex: draft.detectedSex,
        piiRedacted: draft.piiRedacted,
        inequalityNotes: draft.inequalityNotes,
        extendedLabs: draft.extendedLabs,
        conversions: draft.conversionsApplied,
        warnings: draft.warnings,
        rawPreview: draft.rawPreview,
        // STRICT upload-only clean view: NEVER auto-expand empty Core Metabolic boxes on file upload
        expandManualCore: false,
      });
      const totalFound = coreCount + extCount;
      const doneMsg = `Auto-detected ${totalFound} ${totalFound === 1 ? "marker" : "markers"}${draft.detectedAgeYears ? ` · Age ${draft.detectedAgeYears}` : ""}${draft.detectedSex ? ` · ${draft.detectedSex}` : ""}. Review remarks & explanation below.`;
      setProgress(doneMsg);
      setUploadedFileMeta({ name: file.name, sizeLabel, isImage, status: "done", detail: doneMsg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to read uploaded file.";
      setErrorMsg(msg);
      setProgress("");
      setUploadedFileMeta({ name: file.name, sizeLabel, isImage, status: "error", detail: msg });
      openDraft({
        title: file.name.replace(/\.[^.]+$/, ""),
        sourceFileName: file.name,
        sourceType: "manual",
        biomarkers: {},
        warnings: [msg],
        expandManualCore: false,
      });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageRotation(0);
    void processFile(file);
  };

  const handleRotateRescan = (delta: 90 | 270) => {
    const file = lastImageFileRef.current;
    if (!file || busy) return;
    const next = (((imageRotation + delta) % 360) as 0 | 90 | 180 | 270);
    setImageRotation(next);
    void processFile(file, next);
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_REPORTS.find((s) => s.id === sampleId);
    if (!sample) return;
    lastImageFileRef.current = null;
    setUploadedFileMeta(null);
    openDraft({
      title: sample.title,
      sourceFileName: sample.fileName,
      sourceType: "sample",
      biomarkers: sample.biomarkers,
      ageYears: sample.ageYears,
      sex: sample.sex,
      extendedLabs: sample.extendedLabs,
    });
    setProgress(`Loaded ${sample.title} into the smart verifier.`);
  };

  const handleStartManual = () => {
    lastImageFileRef.current = null;
    setUploadedFileMeta(null);
    openDraft({
      title: "Manual Lab Entry",
      sourceFileName: "manual-entry",
      sourceType: "manual",
      biomarkers: {},
      expandManualCore: true,
    });
    setProgress("Enter any measurements from your paper report and save.");
  };

  const draftBiomarkers: BiomarkerPanel = useMemo(() => {
    const out: BiomarkerPanel = {};
    for (const meta of BIOMARKER_METADATA) {
      const raw = draftValues[meta.key]?.trim();
      if (!raw) continue;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= meta.min && num <= meta.max) {
        out[meta.key] = num;
      }
    }
    return out;
  }, [draftValues]);

  const detectedCoreMeta = useMemo(
    () => BIOMARKER_METADATA.filter((m) => draftValues[m.key]?.trim() !== ""),
    [draftValues]
  );

  const draftRemarkCtx = useMemo(
    () => buildRemarkCtx(draftBiomarkers, draftExtended, draftSex || undefined),
    [draftBiomarkers, draftExtended, draftSex]
  );

  const draftExplanation = useMemo(
    () =>
      generateDetailedReportExplanation({
        biomarkers: draftBiomarkers,
        extendedLabs: draftExtended,
        sex: draftSex || undefined,
        ageYears: draftAgeYears ? Number(draftAgeYears) : undefined,
      }),
    [draftBiomarkers, draftExtended, draftSex, draftAgeYears]
  );

  const draftRedFlags = useMemo(
    () =>
      detectRedFlags(
        draftBiomarkers,
        state.profile.emergencyRegion,
        state.profile.customEmergencyNumber
      ),
    [draftBiomarkers, state.profile.emergencyRegion, state.profile.customEmergencyNumber]
  );

  const draftAdvisories = useMemo(
    () => buildCrossPanelAdvisories(draftBiomarkers, draftExtended),
    [draftBiomarkers, draftExtended]
  );

  const draftPanels = useMemo(() => {
    const grouped = new Map<string, ExtendedLabObservation[]>();
    for (const obs of draftExtended) {
      if (!grouped.has(obs.panel)) grouped.set(obs.panel, []);
      grouped.get(obs.panel)!.push(obs);
    }
    return LAB_PANEL_ORDER.filter((p) => grouped.has(p)).map((p) => ({
      panel: p,
      items: grouped.get(p)!,
      flagged: panelFlagCount(grouped.get(p)!),
    }));
  }, [draftExtended]);

  const activePanels = useMemo(() => {
    const labs = activeReport?.extendedLabs ?? [];
    const grouped = new Map<string, ExtendedLabObservation[]>();
    for (const obs of labs) {
      if (!grouped.has(obs.panel)) grouped.set(obs.panel, []);
      grouped.get(obs.panel)!.push(obs);
    }
    return LAB_PANEL_ORDER.filter((p) => grouped.has(p)).map((p) => ({
      panel: p,
      items: grouped.get(p)!,
      flagged: panelFlagCount(grouped.get(p)!),
    }));
  }, [activeReport]);

  const activeCoreMeta = useMemo(
    () =>
      activeReport
        ? BIOMARKER_METADATA.filter((m) => typeof activeReport.biomarkers[m.key] === "number")
        : [],
    [activeReport]
  );

  const activeRemarkCtx = useMemo(
    () =>
      activeReport
        ? buildRemarkCtx(activeReport.biomarkers, activeReport.extendedLabs, activeReport.detectedSex)
        : {},
    [activeReport]
  );

  // Always recompute live so already-saved reports in IndexedDB/localStorage pick up latest natural copy
  const activeExplanation: DetailedReportExplanation | null = useMemo(() => {
    if (!activeReport) return null;
    return generateDetailedReportExplanation({
      biomarkers: activeReport.biomarkers,
      extendedLabs: activeReport.extendedLabs,
      sex: activeReport.detectedSex,
      ageYears: activeReport.detectedAgeYears,
    });
  }, [activeReport]);

  const activeAdvisories: CrossPanelAdvisory[] = useMemo(() => {
    if (!activeReport) return [];
    return buildCrossPanelAdvisories(activeReport.biomarkers, activeReport.extendedLabs);
  }, [activeReport]);

  const activeHasMetabolicRisk = useMemo(() => {
    if (!activeReport) return false;
    const ml = activeReport.mlRiskSummary;
    return (
      ml.obesityRiskTier !== "insufficient_data" ||
      ml.hypertensionRiskTier !== "insufficient_data" ||
      ml.metabolicGlucoseRiskTier !== "insufficient_data" ||
      Boolean(ml.nhanesInference)
    );
  }, [activeReport]);

  const handleSaveReviewed = () => {
    if (Object.keys(draftBiomarkers).length === 0 && draftExtended.length === 0) {
      setErrorMsg("Enter at least one valid biomarker value before saving.");
      return;
    }
    const ageNum = draftAgeYears.trim() === "" ? state.profile.ageYears : Number(draftAgeYears);
    const validAge = typeof ageNum === "number" && Number.isFinite(ageNum) && ageNum >= 1 ? ageNum : null;
    const trigger = evaluateDietTriggers(draftBiomarkers);
    const advisories = buildCrossPanelAdvisories(draftBiomarkers, draftExtended);
    const detailedExplanation = generateDetailedReportExplanation({
      biomarkers: draftBiomarkers,
      extendedLabs: draftExtended,
      sex: draftSex || undefined,
      ageYears: validAge ?? undefined,
    });
    const now = new Date().toISOString();

    const inequalitySummary = Object.entries(draftInequalities)
      .filter(([, note]) => Boolean(note))
      .map(([, note]) => note!)
      .join("; ");
    const combinedNotes = [draftNotes.trim(), inequalitySummary ? `Inequality values: ${inequalitySummary}` : ""]
      .filter(Boolean)
      .join("\n");

    const report: ReviewedReport = {
      id: `rpt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: draftTitle.trim() || "Reviewed lab report",
      sourceFileName: draftSourceName || "manual-entry",
      sourceType: draftSourceType,
      uploadedAtIso: now,
      reviewedAtIso: now,
      status: "reviewed",
      rawExtractedTextPreview: draftPreview || undefined,
      biomarkers: draftBiomarkers,
      extendedLabs: draftExtended.length ? draftExtended : undefined,
      detectedAgeYears: validAge ?? undefined,
      detectedSex: draftSex || undefined,
      piiRedacted: draftPiiRedacted,
      crossPanelAdvisories: advisories,
      detailedExplanation,
      unitConversionsApplied: draftConversions,
      mlRiskSummary: computeMlRiskSummary(draftBiomarkers, validAge),
      triggeredConditions: trigger.triggeredConditions,
      primaryHealthFocus: trigger.primaryHealthFocus,
      redFlags: detectRedFlags(
        draftBiomarkers,
        state.profile.emergencyRegion,
        state.profile.customEmergencyNumber
      ),
      patientNotes: combinedNotes || undefined,
    };

    addReport(report);
    setActivePanelTab("ALL");
    setShowEditor(false);
    setErrorMsg("");
    setProgress(`Saved "${report.title}" locally and synced across Overview, Nutrition plan, and Assistant.`);
  };

  const statusBadgeClass = (status: string) => {
    if (status === "Critical" || status === "Abnormal") return "badge badge-danger";
    if (status === "Elevated" || status === "High" || status === "Low") return "badge badge-amber";
    if (status === "Borderline") return "badge";
    return "badge badge-emerald";
  };

  const tierBadgeClass = (tier: string) => {
    if (tier === "elevated") return "badge badge-danger";
    if (tier === "moderate") return "badge badge-amber";
    if (tier === "low") return "badge badge-emerald";
    return "badge badge-neutral";
  };

  const renderAdvisoryCards = (advisories: CrossPanelAdvisory[]) => {
    if (advisories.length === 0) return null;
    return (
      <div className="mt-2" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {advisories.map((adv) => (
          <div
            key={adv.id}
            className={`callout small ${
              adv.severity === "urgent"
                ? "callout-danger"
                : adv.severity === "warning"
                ? "callout-amber"
                : "callout-info"
            }`}
            style={{ margin: 0 }}
          >
            <strong>{adv.title}</strong>
            <p style={{ margin: "4px 0" }}>{adv.summary}</p>
            {adv.nutritionNotes.length > 0 && (
              <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
                {adv.nutritionNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
            <div className="muted">{adv.clinicianNote}</div>
          </div>
        ))}
      </div>
    );
  };

  const renderExtRangeBar = (ex: ExtendedLabObservation, sex?: "Male" | "Female") => {
    if (ex.valueType === "qualitative") return null;
    const spec = UNIVERSAL_LAB_CATALOG.find((s) => s.key === ex.key);
    if (!spec || (spec.refLow === undefined && spec.refHigh === undefined)) return null;
    const labelSuffix = !sex && SEX_SPECIFIC_KEYS.has(ex.key) ? "(M ref)" : "";
    const effectiveLow = sex === "Female" && spec.refLowFemale !== undefined ? spec.refLowFemale : spec.refLow;
    const effectiveHigh = sex === "Female" && spec.refHighFemale !== undefined ? spec.refHighFemale : spec.refHigh;
    return (
      <RangeBar
        value={ex.value}
        unit={ex.unit}
        refLow={effectiveLow}
        refHigh={effectiveHigh}
        status={ex.status || "Normal"}
        labelSuffix={labelSuffix}
      />
    );
  };

  const renderDietReadyCard = (reportLike: ReviewedReport, isDraft: boolean) => {
    const analysis = analyzeReportForNutrition(reportLike);
    const rec = recommendSpecialistForReport(reportLike.biomarkers, reportLike.extendedLabs);
    return (
      <div className="report-action-grid">
        <div className="diet-ready-card">
          <p className="eyebrow" style={{ color: "var(--emerald)" }}>PERSONALIZED NUTRITION READY</p>
          <h3 style={{ margin: "2px 0 6px" }}>Your Personalized Nutrition Plan Is Ready</h3>
          <p className="small muted" style={{ margin: 0 }}>
            Analyzed Strategy: <strong>{analysis.strategyTitle}</strong>
          </p>
          <div className="btn-row mt-2">
            {analysis.topPriorities.map((p) => (
              <span key={p} className="badge badge-emerald">{p}</span>
            ))}
          </div>
          {analysis.renalSafetyOverride && (
            <div className="callout callout-danger small mt-2" style={{ marginBottom: 0 }}>
              <strong>Renal Safety Override:</strong> High-potassium boosting is disabled based on kidney/electrolyte markers.
            </div>
          )}
          <div className="btn-row mt-3">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (isDraft) handleSaveReviewed();
                else setActiveReport(reportLike.id);
                navigate("nutrition");
              }}
            >
              Customize Preferences &amp; Build My Diet Plan →
            </button>
          </div>
        </div>

        <div className="doctor-ready-card">
          <p className="eyebrow" style={{ color: "var(--primary-text)" }}>CARE TEAM MATCH</p>
          <h3 style={{ margin: "2px 0 6px" }}>Discuss Results With a Nearby Doctor</h3>
          <p className="small muted" style={{ margin: 0 }}>
            Recommended specialty: <strong>{rec.specialty}</strong>
            {rec.secondarySpecialty ? ` / ${rec.secondarySpecialty}` : ""}
          </p>
          <p className="small mt-1" style={{ marginBottom: 0 }}>{rec.reason}</p>
          <div className="btn-row mt-3">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (isDraft) handleSaveReviewed();
                else setActiveReport(reportLike.id);
                if (onFindDoctors) onFindDoctors(rec);
                else navigate("doctors");
              }}
            >
              Find Nearby Doctors →
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderDetailedExplanationCard = (exp: DetailedReportExplanation) => (
    <div className="day-card mt-3" style={{ borderColor: "var(--primary-border)" }}>
      <div className="card-head" style={{ marginBottom: 8 }}>
        <div>
          <p className="eyebrow">DYNAMIC REPORT ANALYSIS</p>
          <h3 style={{ margin: "2px 0" }}>Detailed Report Summary &amp; Clinical Explanation</h3>
        </div>
        <div className="btn-row">
          {exp.totalDetectedMarkers === 0 ? (
            <span className="badge badge-neutral">No markers detected</span>
          ) : (
            <>
              <span className="badge badge-emerald">{exp.normalCount} Normal</span>
              {exp.flaggedCount > 0 && <span className="badge badge-amber">{exp.flaggedCount} Needs Attention</span>}
            </>
          )}
        </div>
      </div>

      <p style={{ margin: "0 0 12px" }}>{exp.executiveOverview}</p>

      {exp.totalDetectedMarkers === 0 ? (
        <div className="callout callout-amber small">
          <strong>Scan Recovery Tips</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            <li>If your photo looks sideways or upside down, use <strong>Rotate Left / Rotate Right &amp; Re-Scan</strong> above.</li>
            <li>For sharper accuracy, crop tightly around the lab table under even lighting without glare or diagonal shadows.</li>
            <li>You can also upload the lab&apos;s digital <strong>.pdf, .csv, .txt, or .json</strong> export, or click <strong>+ Add / edit additional lab values manually</strong> below.</li>
          </ul>
        </div>
      ) : (
        <>
          {exp.patternInsights.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }} className="mb-2">
              {exp.patternInsights.map((pi, i) => (
                <div
                  key={i}
                  className={`callout small ${
                    pi.tone === "urgent"
                      ? "callout-danger"
                      : pi.tone === "watch"
                      ? "callout-amber"
                      : "callout-emerald"
                  }`}
                  style={{ margin: 0 }}
                >
                  <strong>{pi.title}:</strong> {pi.detail}
                </div>
              ))}
            </div>
          )}

          <div className="card-grid-2 mt-2">
            <div className="mini-card">
              <strong style={{ color: "var(--emerald)" }}>✓ What Looks Good ({exp.looksGood.length})</strong>
              {exp.looksGood.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No markers currently classified as normal.</p>
              ) : (
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {exp.looksGood.slice(0, 14).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                  {exp.looksGood.length > 14 && (
                    <li className="muted">
                      …and {exp.looksGood.length - 14} more normal {exp.looksGood.length - 14 === 1 ? "marker" : "markers"}.
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="mini-card">
              <strong style={{ color: "var(--amber)" }}>⚠ What Needs Attention ({exp.needsAttention.length})</strong>
              {exp.needsAttention.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No flagged or borderline markers detected on this report.</p>
              ) : (
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {exp.needsAttention.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {exp.highRiskDeepAnalysis && (
            <div className="callout callout-amber small mt-2">
              <strong style={{ display: "block", marginBottom: 6 }}>
                High-Risk &amp; Flagged Marker Deep Analysis
              </strong>
              <p className="small" style={{ margin: "0 0 4px", fontWeight: 700 }}>
                Multi-Marker Clinical Correlation
              </p>
              <ul style={{ margin: "0 0 8px", paddingLeft: 18 }}>
                {exp.highRiskDeepAnalysis.correlations.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
              <p className="small" style={{ margin: "0 0 4px", fontWeight: 700 }}>
                Priority Action Roadmap
              </p>
              <ol style={{ margin: 0, paddingLeft: 18 }}>
                {exp.highRiskDeepAnalysis.priorityRoadmap.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          <div className="callout callout-info small mt-2">
            <strong>Questions for Your Care Team:</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {exp.clinicianQuestions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          </div>
        </>
      )}

      <p className="small muted" style={{ margin: "10px 0 0" }}>
        {exp.boundaryNote}
      </p>
    </div>
  );

  const renderPrintableReport = (report: ReviewedReport | null) => {
    if (!report) return null;
    const data = buildPrintableReportData(report);
    const { explanation: exp } = data;

    return (
      <div className="print-only-report" aria-hidden="true">
        <div style={{ borderBottom: "2px solid #1e293b", paddingBottom: 10, marginBottom: 14 }}>
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#475569" }}>
            MarkCare — Clinical Biomarker Report Summary
          </div>
          <h1 style={{ margin: "4px 0", fontSize: 22, color: "#0f172a" }}>{data.title}</h1>
          <div style={{ fontSize: 12, color: "#334155" }}>
            <strong>{exp.reportTypeLabel}</strong> · Focus: {data.focusLabel} · Reviewed {new Date(data.reviewedAtIso).toLocaleString()}
          </div>
        </div>

        <p style={{ fontSize: 12, lineHeight: 1.5, margin: "0 0 12px" }}>{exp.executiveOverview}</p>

        {data.sections.map((section) => (
          <div key={section.panel}>
            <h3 style={{ fontSize: 13, margin: "12px 0 4px" }}>{section.panel}</h3>
            <table>
              <thead>
                <tr>
                  <th>Test</th>
                  <th>Result</th>
                  <th>Reference Range</th>
                  <th>Status</th>
                  <th>Clinical Remark</th>
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row) => (
                  <tr key={row.key}>
                    <td><strong>{row.label}</strong></td>
                    <td>{row.resultText}</td>
                    <td>{row.refText}</td>
                    <td>{row.status}</td>
                    <td>{row.remark}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        {exp.patternInsights.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <h3 style={{ fontSize: 13, margin: "8px 0 4px" }}>Clinical Pattern Summary</h3>
            <ul style={{ fontSize: 11.5, lineHeight: 1.5, margin: 0, paddingLeft: 18 }}>
              {exp.patternInsights.map((pi, i) => (
                <li key={i}><strong>{pi.title}:</strong> {pi.detail}</li>
              ))}
            </ul>
          </div>
        )}

        {exp.highRiskDeepAnalysis && (
          <div style={{ marginTop: 12, padding: "8px 10px", border: "1px solid #d97706", background: "#fffbeb" }}>
            <h3 style={{ fontSize: 13, margin: "0 0 6px" }}>High-Risk &amp; Flagged Marker Deep Analysis</h3>
            <p style={{ fontSize: 11.5, fontWeight: 700, margin: "0 0 3px" }}>Multi-Marker Clinical Correlation</p>
            <ul style={{ fontSize: 11.5, lineHeight: 1.5, margin: "0 0 6px", paddingLeft: 18 }}>
              {exp.highRiskDeepAnalysis.correlations.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
            <p style={{ fontSize: 11.5, fontWeight: 700, margin: "0 0 3px" }}>Priority Action Roadmap</p>
            <ol style={{ fontSize: 11.5, lineHeight: 1.5, margin: 0, paddingLeft: 18 }}>
              {exp.highRiskDeepAnalysis.priorityRoadmap.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        <div style={{ marginTop: 12 }}>
          <h3 style={{ fontSize: 13, margin: "8px 0 4px" }}>Questions for Your Care Team</h3>
          <ul style={{ fontSize: 11.5, lineHeight: 1.5, margin: 0, paddingLeft: 18 }}>
            {exp.clinicianQuestions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </div>

        <p style={{ marginTop: 14, paddingTop: 8, borderTop: "1px solid #cbd5e1", fontSize: 10.5, color: "#475569" }}>
          {exp.boundaryNote}
        </p>
      </div>
    );
  };

  return (
    <>
      {renderPrintableReport(printableReport)}
      <div className="screen-only-report">
      {/* Upload & File Input Card */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Universal Private Browser Lab Reader</h2>
            <p className="card-subtitle">
              Upload any de-identified <strong>.pdf (up to 30 pages), .png, .jpg, .jpeg, .webp, .txt, .csv, or .json</strong> lab report. Auto-detects the report type and displays only the panels &amp; markers found — with specific English clinical remarks for every result.
            </p>
          </div>
          <span className="badge badge-emerald">100% client-side · Smart Auto-Detector</span>
        </div>

        <div className="field-grid">
          <label className="field">
            Upload report file (max 15 MB)
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.csv,.json,.png,.jpg,.jpeg,.webp"
              disabled={busy}
              onChange={handleFileUpload}
            />
            <small>Auto-rotates sideways photos, suppresses gridlines &amp; watermarks, normalizes clinical units &amp; computes BMI / CKD-EPI 2021 eGFR / Non-HDL / eAG.</small>
          </label>

          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}>
            <strong className="small">Or start without a file:</strong>
            <div className="btn-row">
              <button type="button" className="btn btn-secondary" onClick={handleStartManual}>
                + Manual structured entry
              </button>
            </div>
          </div>
        </div>

        {uploadedFileMeta && (
          <div
            className={`callout mt-2 small ${
              uploadedFileMeta.status === "error"
                ? "callout-danger"
                : uploadedFileMeta.status === "done"
                ? "callout-emerald"
                : "callout-info"
            }`}
            role="status"
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {uploadedFileMeta.isImage && imageThumbUrl && (
                <img
                  src={imageThumbUrl}
                  alt="Uploaded report preview"
                  className="upload-thumb"
                  style={{ transform: `rotate(${imageRotation}deg)` }}
                />
              )}
              <div>
                <strong>Uploaded file: {uploadedFileMeta.name}</strong> ({uploadedFileMeta.sizeLabel})
                {uploadedFileMeta.isImage && imageRotation !== 0 && (
                  <span className="badge badge-neutral" style={{ marginLeft: 6 }}>
                    Rotated {imageRotation}°
                  </span>
                )}
                <div>{uploadedFileMeta.detail}</div>
              </div>
            </div>
            <div className="btn-row">
              {uploadedFileMeta.isImage && lastImageFileRef.current && (
                <>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => handleRotateRescan(270)}>
                    ↺ Rotate Left &amp; Re-Scan
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => handleRotateRescan(90)}>
                    ↻ Rotate Right &amp; Re-Scan
                  </button>
                </>
              )}
              <span
                className={`badge ${
                  uploadedFileMeta.status === "error"
                    ? "badge-danger"
                    : uploadedFileMeta.status === "done"
                    ? "badge-emerald"
                    : ""
                }`}
              >
                {uploadedFileMeta.status === "error" ? "Error" : uploadedFileMeta.status === "done" ? "Ready" : "Processing…"}
              </span>
            </div>
          </div>
        )}

        {!uploadedFileMeta && progress && (
          <div className="callout callout-info mt-2 small" role="status">
            {progress}
          </div>
        )}
        {errorMsg && (
          <div className="callout callout-danger mt-2 small" role="alert">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Human-in-the-loop Smart Verifier — ONLY shows detected panels & rows by default */}
      {showEditor && (
        <section ref={verifierRef} className="card" style={{ borderColor: "var(--primary)", scrollMarginTop: 20 }}>
          <div className="card-head">
            <div>
              <p className="eyebrow">AUTO-DETECTED REPORT</p>
              <h2>Detected Report Type: {draftExplanation.reportTypeLabel}</h2>
              <p className="card-subtitle">
                Showing only the panels and biomarkers detected in your report — empty rows are hidden automatically to keep review clean.
              </p>
            </div>
            <div className="btn-row">
              <span className="badge badge-amber">Draft — not saved yet</span>
              {draftExplanation.totalDetectedMarkers === 0 ? (
                <span className="badge badge-neutral">No markers detected</span>
              ) : (
                <>
                  <span className="badge badge-emerald">{draftExplanation.normalCount} Normal</span>
                  {draftExplanation.flaggedCount > 0 && (
                    <span className="badge badge-amber">{draftExplanation.flaggedCount} Watchout / Abnormal</span>
                  )}
                </>
              )}
              {draftPiiRedacted && <span className="badge badge-emerald">De-identified locally</span>}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={draftExplanation.totalDetectedMarkers === 0}
                onClick={handleSaveReviewed}
              >
                Save to Portfolio
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowEditor(false)}>
                Cancel draft
              </button>
            </div>
          </div>

          {draftRedFlags.length > 0 && (
            <div className="callout callout-danger" role="alert">
              <strong>Urgent Red-Flag Alert ({emergency.displayText}):</strong>
              <ul className="mt-1 small">
                {draftRedFlags.map((rf) => (
                  <li key={rf.biomarker}>
                    <strong>{rf.thresholdLabel}:</strong> {rf.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {draftWarnings.map((w, i) => (
            <div key={i} className="callout callout-amber small">
              {w}
            </div>
          ))}

          {draftConversions.length > 0 && (
            <div className="callout callout-info small">
              <strong>Unit conversions &amp; auto-calculated indices:</strong>
              <ul className="mt-1">
                {draftConversions.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="field-grid-3 mb-2">
            <label className="field">
              Report title
              <input type="text" value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} maxLength={100} />
            </label>
            <label className="field">
              Age (years, used for eGFR &amp; ML)
              <input
                type="number"
                min={1}
                max={120}
                value={draftAgeYears}
                onChange={(e) => setDraftAgeYears(e.target.value)}
                placeholder="Optional (e.g., 21)"
              />
            </label>
            <label className="field">
              Sex (for sex-specific ref bands)
              <select value={draftSex} onChange={(e) => setDraftSex(e.target.value as "Male" | "Female" | "")}>
                <option value="">Not specified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </label>
          </div>

          {/* Smart Panel Filter Tabs — hides empty panels automatically */}
          {(detectedCoreMeta.length > 0 || draftPanels.length > 0) && (
            <div className="prompt-chips mb-2" aria-label="Filter detected panels">
              <button
                type="button"
                className="prompt-chip"
                style={draftPanelTab === "ALL" ? { background: "var(--primary)", color: "#fff" } : undefined}
                onClick={() => setDraftPanelTab("ALL")}
              >
                All Detected ({detectedCoreMeta.length + draftExtended.length})
              </button>
              {detectedCoreMeta.length > 0 && (
                <button
                  type="button"
                  className="prompt-chip"
                  style={draftPanelTab === "CORE" ? { background: "var(--primary)", color: "#fff" } : undefined}
                  onClick={() => setDraftPanelTab("CORE")}
                >
                  Core Metabolic ({detectedCoreMeta.length})
                </button>
              )}
              {draftPanels.map((p) => (
                <button
                  key={p.panel}
                  type="button"
                  className="prompt-chip"
                  style={draftPanelTab === p.panel ? { background: "var(--primary)", color: "#fff" } : undefined}
                  onClick={() => setDraftPanelTab(p.panel)}
                >
                  {p.panel} ({p.items.length}) {p.flagged > 0 ? `· ${p.flagged} ⚠` : "· ✓"}
                </button>
              ))}
            </div>
          )}

          {/* Core Metabolic Table — ONLY detected rows shown by default */}
          {detectedCoreMeta.length > 0 && (draftPanelTab === "ALL" || draftPanelTab === "CORE") && (
            <div className="mt-2">
              <h3 style={{ margin: "6px 0" }}>Core Metabolic &amp; Anthropometric ({detectedCoreMeta.length})</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Biomarker</th>
                      <th>Value</th>
                      <th>Reference Range</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detectedCoreMeta.map((meta) => {
                      const valStr = draftValues[meta.key] ?? "";
                      const numVal = Number(valStr);
                      const status = Number.isFinite(numVal) ? classifyBiomarkerValue(meta.key, numVal) : "Normal";
                      const ineqNote = draftInequalities[meta.key];
                      const remark = Number.isFinite(numVal)
                        ? generateMarkerRemark({
                            key: meta.key,
                            label: meta.label,
                            value: numVal,
                            unit: meta.unit,
                            refText: `${meta.refLow}–${meta.refHigh} ${meta.unit}`,
                            status,
                            ctx: draftRemarkCtx,
                          })
                        : "";
                      const isExpanded = Boolean(expandedDraftKeys[meta.key]);
                      const deepDive = isExpanded && Number.isFinite(numVal)
                        ? getMarkerClinicalDeepDive({
                            key: meta.key,
                            label: meta.label,
                            value: numVal,
                            unit: meta.unit,
                            refText: `${meta.refLow}–${meta.refHigh} ${meta.unit}`,
                            status,
                          })
                        : null;
                      return (
                        <React.Fragment key={meta.key}>
                          <tr>
                            <td>
                              <strong>{meta.label}</strong>
                              <div className="small muted">{meta.unit}</div>
                              {ineqNote && (
                                <div className="badge badge-amber mt-1" style={{ fontSize: "0.7rem" }}>
                                  {ineqNote}
                                </div>
                              )}
                              {remark && (
                                <p className="small muted" style={{ margin: "6px 0 0", lineHeight: 1.45 }}>
                                  {remark}
                                </p>
                              )}
                              {Number.isFinite(numVal) && (
                                <RangeBar
                                  value={numVal}
                                  unit={meta.unit}
                                  refLow={meta.refLow}
                                  refHigh={meta.refHigh}
                                  borderlineHigh={meta.borderlineHigh}
                                  status={status}
                                />
                              )}
                              {Number.isFinite(numVal) &&
                                renderDeepDiveToggle(status, isExpanded, () =>
                                  toggleExpanded(setExpandedDraftKeys, meta.key)
                                )}
                            </td>
                            <td style={{ minWidth: 130 }}>
                              <input
                                type="number"
                                step={meta.step}
                                min={meta.min}
                                max={meta.max}
                                aria-label={`${meta.label} (${meta.unit})`}
                                value={valStr}
                                onChange={(e) => setDraftValues((prev) => ({ ...prev, [meta.key]: e.target.value }))}
                              />
                            </td>
                            <td className="small muted" style={{ whiteSpace: "nowrap" }}>
                              {meta.refLow} – {meta.refHigh} {meta.unit}
                            </td>
                            <td>
                              <span className={statusBadgeClass(status)}>{status}</span>
                            </td>
                          </tr>
                          {deepDive && renderDeepDiveSubRow(meta.key, status, deepDive)}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Multi-Panel Extended Results with Per-Marker Dynamic Clinical Remarks */}
          {draftPanels
            .filter((p) => draftPanelTab === "ALL" || draftPanelTab === p.panel)
            .map((p) => (
              <div key={p.panel} className="mt-2">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <h3 style={{ margin: "6px 0" }}>{p.panel}</h3>
                  <span className={`badge ${p.flagged > 0 ? "badge-amber" : "badge-emerald"}`}>
                    {p.flagged > 0 ? `${p.flagged} ${p.flagged === 1 ? "watchout" : "watchouts"}` : "All within ref"}
                  </span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Test &amp; Clinical Remark</th>
                        <th>Value</th>
                        <th>Reference Range</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.items.map((ex) => {
                        const status = ex.status || "Normal";
                        const remark = generateMarkerRemark({
                          key: ex.key,
                          label: ex.label,
                          value: ex.value,
                          displayValue: ex.displayValue,
                          unit: ex.unit,
                          refText: ex.refText,
                          status,
                          ctx: draftRemarkCtx,
                        });
                        const isExpanded = Boolean(expandedDraftKeys[ex.key]);
                        const deepDive = isExpanded
                          ? getMarkerClinicalDeepDive({
                              key: ex.key,
                              label: ex.label,
                              value: ex.value,
                              displayValue: ex.displayValue,
                              unit: ex.unit,
                              refText: ex.refText,
                              status,
                            })
                          : null;
                        return (
                          <React.Fragment key={ex.key}>
                            <tr>
                              <td>
                                <strong>{ex.label}</strong>
                                {ex.isCalculated && (
                                  <span className="badge badge-neutral" style={{ marginLeft: 6, fontSize: "0.68rem" }}>
                                    Auto-calc
                                  </span>
                                )}
                                <p className="small muted" style={{ margin: "4px 0 0", lineHeight: 1.45 }}>
                                  {remark}
                                </p>
                                {renderExtRangeBar(ex, draftSex || undefined)}
                                {renderDeepDiveToggle(status, isExpanded, () =>
                                  toggleExpanded(setExpandedDraftKeys, ex.key)
                                )}
                              </td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <strong>{ex.displayValue ?? ex.value}</strong> {ex.unit}
                              </td>
                              <td className="small muted" style={{ whiteSpace: "nowrap" }}>{ex.refText || "—"}</td>
                              <td>
                                <span className={statusBadgeClass(status)}>{status}</span>
                              </td>
                            </tr>
                            {deepDive && renderDeepDiveSubRow(ex.key, status, deepDive)}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

          {/* Full Report-Level Detailed English Explanation Card */}
          {renderDetailedExplanationCard(draftExplanation)}

          {(detectedCoreMeta.length > 0 || draftExtended.length > 0) &&
            renderDietReadyCard(
              {
                id: "draft-preview",
                title: draftTitle,
                sourceFileName: draftSourceName,
                sourceType: draftSourceType,
                uploadedAtIso: "",
                reviewedAtIso: "",
                status: "draft_extracted",
                biomarkers: draftBiomarkers,
                extendedLabs: draftExtended,
                unitConversionsApplied: draftConversions,
                mlRiskSummary: computeMlRiskSummary(draftBiomarkers, draftAgeYears ? Number(draftAgeYears) : null),
                triggeredConditions: evaluateDietTriggers(draftBiomarkers).triggeredConditions,
                primaryHealthFocus: evaluateDietTriggers(draftBiomarkers).primaryHealthFocus,
                redFlags: draftRedFlags,
              },
              true
            )}

          {draftAdvisories.length > 0 && (
            <div className="mt-2">
              <h3>Cross-Panel Metabolic &amp; Nutrition Advisories</h3>
              {renderAdvisoryCards(draftAdvisories)}
            </div>
          )}

          {/* Optional Collapsed Manual Entry Drawer for extra Core Metabolic values */}
          <div className="mt-3">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowManualAddCore((v) => !v)}
            >
              {showManualAddCore
                ? "− Hide additional manual lab fields"
                : "+ Add / edit additional lab values manually (BMI, BP, Glucose, etc.)"}
            </button>
          </div>

          {showManualAddCore && (
            <div className="field-grid-3 mt-2 mini-card">
              {BIOMARKER_METADATA.map((meta) => (
                <label key={meta.key} className="field">
                  <span className="small">
                    {meta.label} ({meta.unit})
                  </span>
                  <input
                    type="number"
                    step={meta.step}
                    min={meta.min}
                    max={meta.max}
                    placeholder="Optional"
                    value={draftValues[meta.key] ?? ""}
                    onChange={(e) => setDraftValues((prev) => ({ ...prev, [meta.key]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
          )}

          {draftPreview && (
            <details className="accordion mt-2">
              <summary>
                <span>View raw extracted OCR / PDF text {draftPiiRedacted ? "(PII redacted locally)" : ""}</span>
                <span className="badge badge-neutral">{draftPreview.length} chars</span>
              </summary>
              <div className="accordion-body">
                <pre className="mono small" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "12px 0 0", maxHeight: 260, overflowY: "auto" }}>
                  {draftPreview}
                </pre>
              </div>
            </details>
          )}

          <label className="field mt-2">
            Personal notes (optional, local only)
            <textarea value={draftNotes} onChange={(e) => setDraftNotes(e.target.value)} placeholder="e.g., Fasting 10 hours before draw; recheck BP at home." />
          </label>

          <div className="btn-row mt-3">
            <button
              type="button"
              className="btn btn-primary"
              disabled={draftExplanation.totalDetectedMarkers === 0}
              onClick={handleSaveReviewed}
            >
              Save as Reviewed Report
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowEditor(false)}>
              Discard
            </button>
            {draftExplanation.totalDetectedMarkers === 0 && (
              <span className="small muted">Add or extract at least 1 marker to save</span>
            )}
          </div>
        </section>
      )}

      {/* Built-in Demo Sample Reports (Samples A–F) */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Built-in Demo Sample Reports (1-Click Testing)</h2>
            <p className="card-subtitle">Samples A–D cover core metabolic pillars. Samples E &amp; F demonstrate the full multi-panel lab reader &amp; cross-panel intelligence.</p>
          </div>
          <span className="badge">{SAMPLE_REPORTS.length} samples</span>
        </div>
        <div className="sample-grid">
          {SAMPLE_REPORTS.map((sample) => (
            <div key={sample.id} className="mini-card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <strong>{sample.title}</strong>
                <span className="badge">{sample.expectedFocusHint}</span>
              </div>
              <p className="small muted" style={{ margin: 0 }}>{sample.subtitle}</p>
              <div className="btn-row mt-1">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleLoadSample(sample.id)}>
                  Load into verifier
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Active Reviewed Report Summary + Per-Marker Remarks + Explanation */}
      {activeReport && activeExplanation && (
        <section className="card">
          <div className="card-head">
            <div>
              <div className="btn-row mb-1">
                <span className="badge">● Active Report</span>
                {hasDietPlanForReport(activeReport.id) ? (
                  <span className="badge badge-emerald">✓ Diet Plan Active</span>
                ) : (
                  <span className="badge badge-neutral">Diet Plan Ready</span>
                )}
              </div>
              <h2>{activeReport.title}</h2>
              <p className="card-subtitle">
                <strong>{activeExplanation.reportTypeLabel}</strong> · Primary focus: <strong>{evaluateDietTriggers(activeReport.biomarkers).displayFocusLabel}</strong> · Reviewed {new Date(activeReport.reviewedAtIso).toLocaleString()}
                {activeReport.piiRedacted ? " · De-identified locally" : ""}
              </p>
            </div>
            <div className="btn-row no-print">
              <button type="button" className="btn btn-primary" onClick={() => navigate("nutrition")}>
                Open in Nutrition Plan →
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownloadPdf(activeReport)}>
                Download PDF
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate("assistant")}>
                Ask Assistant
              </button>
            </div>
          </div>

          {activeReport.redFlags.length > 0 && (
            <div className="callout callout-danger" role="alert">
              <strong>Urgent Clinical Red-Flag Warning ({emergency.displayText})</strong>
              <ul className="mt-1 small">
                {activeReport.redFlags.map((rf) => (
                  <li key={rf.biomarker}>
                    <strong>{rf.thresholdLabel}:</strong> {rf.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {renderDetailedExplanationCard(activeExplanation)}
          {renderDietReadyCard(activeReport, false)}

          {(activeCoreMeta.length > 0 || activePanels.length > 0) && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }} className="mt-3 mb-2">
              <div className="prompt-chips" style={{ margin: 0 }} aria-label="Detected panels summary">
                <button
                  type="button"
                  className="prompt-chip"
                  style={activePanelTab === "ALL" ? { background: "var(--primary)", color: "#fff" } : undefined}
                  onClick={() => setActivePanelTab("ALL")}
                >
                  All Detected ({activeCoreMeta.length + (activeReport.extendedLabs?.length ?? 0)})
                </button>
                {activeCoreMeta.length > 0 && (
                  <button
                    type="button"
                    className="prompt-chip"
                    style={activePanelTab === "CORE" ? { background: "var(--primary)", color: "#fff" } : undefined}
                    onClick={() => setActivePanelTab("CORE")}
                  >
                    Core Metabolic ({activeCoreMeta.length})
                  </button>
                )}
                {activePanels.map((p) => (
                  <button
                    key={p.panel}
                    type="button"
                    className="prompt-chip"
                    style={activePanelTab === p.panel ? { background: "var(--primary)", color: "#fff" } : undefined}
                    onClick={() => setActivePanelTab(p.panel)}
                  >
                    {p.panel} ({p.items.length}) {p.flagged > 0 ? `· ${p.flagged} ⚠` : "· ✓"}
                  </button>
                ))}
              </div>
              <div className="btn-row no-print">
                {activeExplanation.flaggedCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      for (const m of activeCoreMeta) {
                        const v = activeReport.biomarkers[m.key];
                        if (typeof v === "number" && isFlaggedStatus(classifyBiomarkerValue(m.key, v))) {
                          next[m.key] = true;
                        }
                      }
                      for (const ex of activeReport.extendedLabs ?? []) {
                        if (isFlaggedStatus(ex.status)) next[ex.key] = true;
                      }
                      setExpandedActiveKeys(next);
                    }}
                  >
                    Expand flagged deep dives ({activeExplanation.flaggedCount})
                  </button>
                )}
                {Object.values(expandedActiveKeys).some(Boolean) && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setExpandedActiveKeys({})}
                  >
                    Collapse all
                  </button>
                )}
              </div>
            </div>
          )}

          {activeCoreMeta.length > 0 && (activePanelTab === "ALL" || activePanelTab === "CORE") && (
            <div className="mt-2">
              <h3 style={{ margin: "6px 0" }}>Core Metabolic Biomarkers</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Biomarker &amp; Clinical Remark</th>
                      <th>Result</th>
                      <th>Reference Range</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeCoreMeta.map((meta) => {
                      const val = activeReport.biomarkers[meta.key]!;
                      const status = classifyBiomarkerValue(meta.key, val);
                      const remark = generateMarkerRemark({
                        key: meta.key,
                        label: meta.label,
                        value: val,
                        unit: meta.unit,
                        refText: `${meta.refLow}–${meta.refHigh} ${meta.unit}`,
                        status,
                        ctx: activeRemarkCtx,
                      });
                      const isExpanded = Boolean(expandedActiveKeys[meta.key]);
                      const deepDive = isExpanded
                        ? getMarkerClinicalDeepDive({
                            key: meta.key,
                            label: meta.label,
                            value: val,
                            unit: meta.unit,
                            refText: `${meta.refLow}–${meta.refHigh} ${meta.unit}`,
                            status,
                          })
                        : null;
                      return (
                        <React.Fragment key={meta.key}>
                          <tr>
                            <td>
                              <strong>{meta.label}</strong>
                              <p className="small muted" style={{ margin: "4px 0 0", lineHeight: 1.45 }}>{remark}</p>
                              <RangeBar
                                value={val}
                                unit={meta.unit}
                                refLow={meta.refLow}
                                refHigh={meta.refHigh}
                                borderlineHigh={meta.borderlineHigh}
                                status={status}
                              />
                              {renderDeepDiveToggle(status, isExpanded, () =>
                                toggleExpanded(setExpandedActiveKeys, meta.key)
                              )}
                            </td>
                            <td style={{ whiteSpace: "nowrap" }}><strong>{val}</strong> {meta.unit}</td>
                            <td className="small muted" style={{ whiteSpace: "nowrap" }}>{meta.refLow}–{meta.refHigh} {meta.unit}</td>
                            <td><span className={statusBadgeClass(status)}>{status}</span></td>
                          </tr>
                          {deepDive && renderDeepDiveSubRow(meta.key, status, deepDive)}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activePanels
            .filter((p) => activePanelTab === "ALL" || activePanelTab === p.panel)
            .map((p) => (
              <div key={p.panel} className="mt-2">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <h3 style={{ margin: "6px 0" }}>{p.panel}</h3>
                  <span className={`badge ${p.flagged > 0 ? "badge-amber" : "badge-emerald"}`}>
                    {p.flagged > 0 ? `${p.flagged} ${p.flagged === 1 ? "watchout" : "watchouts"}` : "All Normal"}
                  </span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Test &amp; Clinical Remark</th>
                        <th>Result</th>
                        <th>Reference Range</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.items.map((ex) => {
                        const status = ex.status || "Normal";
                        const remark = generateMarkerRemark({
                          key: ex.key,
                          label: ex.label,
                          value: ex.value,
                          displayValue: ex.displayValue,
                          unit: ex.unit,
                          refText: ex.refText,
                          status,
                          ctx: activeRemarkCtx,
                        });
                        const isExpanded = Boolean(expandedActiveKeys[ex.key]);
                        const deepDive = isExpanded
                          ? getMarkerClinicalDeepDive({
                              key: ex.key,
                              label: ex.label,
                              value: ex.value,
                              displayValue: ex.displayValue,
                              unit: ex.unit,
                              refText: ex.refText,
                              status,
                            })
                          : null;
                        return (
                          <React.Fragment key={ex.key}>
                            <tr>
                              <td>
                                <strong>{ex.label}</strong>
                                {ex.isCalculated && (
                                  <span className="badge badge-neutral" style={{ marginLeft: 6, fontSize: "0.68rem" }}>
                                    Auto-calc
                                  </span>
                                )}
                                <p className="small muted" style={{ margin: "4px 0 0", lineHeight: 1.45 }}>{remark}</p>
                                {renderExtRangeBar(ex, activeReport.detectedSex)}
                                {renderDeepDiveToggle(status, isExpanded, () =>
                                  toggleExpanded(setExpandedActiveKeys, ex.key)
                                )}
                              </td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <strong>{ex.displayValue ?? ex.value}</strong> {ex.unit}
                              </td>
                              <td className="small muted" style={{ whiteSpace: "nowrap" }}>{ex.refText || "—"}</td>
                              <td><span className={statusBadgeClass(status)}>{status}</span></td>
                            </tr>
                            {deepDive && renderDeepDiveSubRow(ex.key, status, deepDive)}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

          {activeAdvisories.length > 0 && (
            <>
              <h3 className="mt-3">Cross-Panel Clinical Context &amp; Nutrition Advisories</h3>
              {renderAdvisoryCards(activeAdvisories)}
            </>
          )}

          {activeHasMetabolicRisk ? (
            <>
              <h3 className="mt-3">Client-Side Risk Tiers &amp; NHANES Research Model</h3>
              <div className="field-grid-3 mt-1">
                <div className="mini-card">
                  <span className="small muted">Obesity &amp; weight care</span>
                  <span className={tierBadgeClass(activeReport.mlRiskSummary.obesityRiskTier)}>
                    {activeReport.mlRiskSummary.obesityRiskTier.replace("_", " ")}
                  </span>
                </div>
                <div className="mini-card">
                  <span className="small muted">High blood pressure</span>
                  <span className={tierBadgeClass(activeReport.mlRiskSummary.hypertensionRiskTier)}>
                    {activeReport.mlRiskSummary.hypertensionRiskTier.replace("_", " ")}
                  </span>
                </div>
                <div className="mini-card">
                  <span className="small muted">Blood sugar &amp; metabolic</span>
                  <span className={tierBadgeClass(activeReport.mlRiskSummary.metabolicGlucoseRiskTier)}>
                    {activeReport.mlRiskSummary.metabolicGlucoseRiskTier.replace("_", " ")}
                  </span>
                </div>
              </div>

              <div className="callout callout-info small mt-2">
                <strong>Confidence &amp; Scope Note:</strong> {activeReport.mlRiskSummary.confidenceNote}
              </div>

              {activeReport.mlRiskSummary.nhanesInference && (
                <div className="mini-card mt-2">
                  <div className="card-head" style={{ marginBottom: 6 }}>
                    <strong>NHANES L2 Logistic Regression (Preserved Artifact)</strong>
                    <span className="badge">
                      {(activeReport.mlRiskSummary.nhanesInference.probability * 100).toFixed(1)}% research score
                    </span>
                  </div>
                  <p className="small muted" style={{ margin: 0 }}>
                    {activeReport.mlRiskSummary.nhanesInference.endpoint} · {activeReport.mlRiskSummary.nhanesInference.note}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="callout callout-info small mt-3" style={{ marginBottom: 0 }}>
              <strong>Client-Side Risk Tiers &amp; NHANES Model:</strong> Metabolic screening risk tiers &amp; NHANES model activate when BMI, waist circumference, blood pressure, fasting glucose/HbA1c, or lipid panel markers are present.
            </div>
          )}
        </section>
      )}

      {/* Portfolio list */}
      <section className="card no-print">
        <div className="card-head">
          <div>
            <h2>Saved Report Portfolio</h2>
            <p className="card-subtitle">
              {state.reports.length} reviewed {state.reports.length === 1 ? "report" : "reports"} persisted in this browser.
            </p>
          </div>
        </div>

        {state.reports.length === 0 ? (
          <div className="empty-state">
            No reviewed reports saved yet. Upload a report or click any demo sample above to populate your portfolio.
          </div>
        ) : (
          <div className="sample-grid">
            {[...state.reports].reverse().map((r) => {
              const isActive = activeReport?.id === r.id;
              const dietActive = hasDietPlanForReport(r.id);
              const typeLabel = classifyDetectedReportType(r.biomarkers, r.extendedLabs);
              const focusLabel = evaluateDietTriggers(r.biomarkers).displayFocusLabel;
              return (
                <div
                  key={r.id}
                  className={`mini-card portfolio-card${isActive ? " is-active" : ""}`}
                >
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                      <strong>{r.title}</strong>
                      <div className="btn-row">
                        {isActive && <span className="badge">● Active Report</span>}
                        {dietActive ? (
                          <span className="badge badge-emerald">✓ Diet Plan Active</span>
                        ) : (
                          <span className="badge badge-neutral">Diet Plan Ready</span>
                        )}
                      </div>
                    </div>
                    <p className="small muted" style={{ margin: "4px 0 0" }}>
                      {typeLabel} · {focusLabel}
                    </p>
                    <p className="small muted" style={{ margin: "2px 0 0" }}>
                      Reviewed {new Date(r.reviewedAtIso).toLocaleString()}
                    </p>
                  </div>

                  <div className="portfolio-actions">
                    <div className="portfolio-action-row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setActiveReport(r.id);
                          navigate("nutrition");
                        }}
                      >
                        Open in Nutrition Plan →
                      </button>
                      {!isActive && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveReport(r.id)}>
                          Set Active
                        </button>
                      )}
                    </div>

                    <div className="portfolio-action-row">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownloadPdf(r)}>
                        Download PDF
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => deleteReport(r.id)}>
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      </div>
    </>
  );
};
