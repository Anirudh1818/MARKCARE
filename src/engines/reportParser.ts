import {
  UNIVERSAL_LAB_CATALOG,
  classifyNumericLab,
  classifyQualitativeLab,
  type LabCatalogSpec,
} from "../data/labCatalog";
import type { BiomarkerPanel, ExtendedLabObservation } from "../types/mark2";
import { calculateCkdEpi2021Egfr, calculateEagFromA1c } from "./crossPanelEngine";
import {
  calculateBmiFromMetrics,
  convertHeightToCm,
  convertWeightToKg,
  normalizeUnitValue,
} from "./unitNormalizer";

export interface ParsedReportDraft {
  sourceType: "pdf" | "json" | "txt" | "csv" | "image";
  sourceFileName: string;
  title: string;
  biomarkers: BiomarkerPanel;
  detectedAgeYears?: number;
  detectedSex?: "Male" | "Female";
  detectedHeightCm?: number;
  detectedWeightKg?: number;
  piiRedacted: boolean;
  inequalityNotes: Partial<Record<keyof BiomarkerPanel, string>>;
  extendedLabs: ExtendedLabObservation[];
  conversionsApplied: string[];
  warnings: string[];
  rawPreview: string;
}

const KEY_ALIASES: Array<{ key: keyof BiomarkerPanel; regex: RegExp }> = [
  { key: "bmi_kg_m2", regex: /^(?:bmi|body\s*mass\s*index|bmi_kg_m2)$/i },
  { key: "waist_circumference_cm", regex: /^(?:waist(?:\s*circumference)?|waist_cm|waist_circumference_cm)$/i },
  { key: "systolic_mmhg", regex: /^(?:systolic(?:\s*bp|\s*blood\s*pressure)?|sbp|systolic_bp|systolic_mmhg)$/i },
  { key: "diastolic_mmhg", regex: /^(?:diastolic(?:\s*bp|\s*blood\s*pressure)?|dbp|diastolic_bp|diastolic_mmhg)$/i },
  { key: "fasting_glucose_mg_dl", regex: /^(?:fasting\s*(?:blood\s*)?(?:glucose|sugar)|bsf|fpg|fbs|fasting_glucose_mg_dl)$/i },
  { key: "post_prandial_glucose_mg_dl", regex: /^(?:post[\s-]*prandial\s*(?:blood\s*)?(?:glucose|sugar)|pp\s*(?:glucose|sugar)|ppbs|post_prandial_glucose_mg_dl)$/i },
  { key: "hba1c_percent", regex: /^(?:hba1c|hb\s*a1c|a1c|hemoglobin\s*a1c|glycated\s*hemoglobin|hba1c_pct|hba1c_percent)$/i },
  { key: "triglycerides_mg_dl", regex: /^(?:triglycerides?|tg|triglycerides_mg_dl)$/i },
  { key: "hdl_mg_dl", regex: /^(?:hdl(?:\s*cholesterol)?|hdl_mg_dl)$/i },
  { key: "ldl_mg_dl", regex: /^(?:ldl(?:\s*cholesterol)?|ldl_mg_dl)$/i },
  { key: "sodium_mmol_l", regex: /^(?:(?:serum\s*)?sodium|na\+?|\bna\b|sodium_mmol_l)$/i },
  { key: "potassium_mmol_l", regex: /^(?:(?:serum\s*)?potassium|k\+?|potassium_mmol_l)$/i },
];

const VAL_TOKEN = "([<>]=?)?\\s*([0-9]+(?:\\.[0-9]+)?)";

const CORE_PATTERNS: Array<{ key: keyof BiomarkerPanel; regex: RegExp; defaultUnit: string }> = [
  { key: "bmi_kg_m2", regex: new RegExp(`\\b(?:bmi|body\\s+mass\\s+index)\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(kg\\/m2|kg\\/m²)?`, "i"), defaultUnit: "kg/m²" },
  { key: "waist_circumference_cm", regex: new RegExp(`\\bwaist(?:\\s+circumference)?\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(cm|in|inches|inch)?`, "i"), defaultUnit: "cm" },
  { key: "fasting_glucose_mg_dl", regex: new RegExp(`\\b(?:fasting\\s+(?:blood\\s+)?(?:glucose|sugar)|glucose[\\s,]+fasting|\\bbsf\\b|\\bfpg\\b|\\bfbs\\b)\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mg\\/dl|mmol\\/l)?`, "i"), defaultUnit: "mg/dL" },
  { key: "post_prandial_glucose_mg_dl", regex: new RegExp(`\\b(?:post[\\s-]*prandial\\s+(?:blood\\s+)?(?:glucose|sugar)|ppbs|pp\\s+glucose)\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mg\\/dl|mmol\\/l)?`, "i"), defaultUnit: "mg/dL" },
  { key: "hba1c_percent", regex: new RegExp(`\\b(?:hba1c|hb\\s*a1c|hemoglobin\\s+a1c|glycosylated\\s+ha?emoglobin|glycated\\s+ha?emoglobin|a1c)\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(%|mmol\\/mol)?`, "i"), defaultUnit: "%" },
  { key: "triglycerides_mg_dl", regex: new RegExp(`\\b(?:triglycerides?)\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mg\\/dl|mmol\\/l)?`, "i"), defaultUnit: "mg/dL" },
  { key: "hdl_mg_dl", regex: new RegExp(`\\b(?:hdl(?:\\s+cholesterol)?(?!\\s*\\/\\s*ldl))\\b(?<!non[\\s-]*)[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mg\\/dl|mmol\\/l)?`, "i"), defaultUnit: "mg/dL" },
  { key: "ldl_mg_dl", regex: new RegExp(`\\b(?:ldl(?:\\s+cholesterol)?(?!\\s*\\/\\s*hdl))\\b(?<!v)[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mg\\/dl|mmol\\/l)?`, "i"), defaultUnit: "mg/dL" },
  { key: "sodium_mmol_l", regex: new RegExp(`\\b(?:serum\\s+)?sodium\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mmol\\/l|meq\\/l)?`, "i"), defaultUnit: "mmol/L" },
  { key: "potassium_mmol_l", regex: new RegExp(`\\b(?:serum\\s+)?potassium\\b[^0-9<>]{0,26}${VAL_TOKEN}\\s*(mmol\\/l|meq\\/l)?`, "i"), defaultUnit: "mmol/L" },
  { key: "systolic_mmhg", regex: /\bsystolic(?:\s+bp|\s+blood\s+pressure)?\b[^0-9]{0,22}([0-9]{2,3})\s*(mmhg|mm\s*hg)?/i, defaultUnit: "mmHg" },
  { key: "diastolic_mmhg", regex: /\bdiastolic(?:\s+bp|\s+blood\s+pressure)?\b[^0-9]{0,22}([0-9]{2,3})\s*(mmhg|mm\s*hg)?/i, defaultUnit: "mmHg" },
];

const METHOD_NOISE_RE =
  /^(?:method|instrument|assay|technology|calculated|laser\s+flow|sheath\s+flow|modified\s+westergren|ifcc\s+without|hplc|cmia|clia|elisa|immunoturbidimetry|photometry|enzymatic|colorimetric|note|comment|interpretation|biological\s+ref|reference|normal\s+range|target|goal|terms|disclaimer|page\s+\d+|end\s+of\s+report)\b/i;

const REFERENCE_TABLE_RE =
  /\b(?:ada\s+guidelines|impaired\s+\d+|diabetes\s*[>=]|you\s*:\s*\d|deficient\s*[:<]|insufficient\s*\d|sufficient\s*\d|desirable\s*[<]|optimal\s*[<]|borderline\s+high|very\s+high\s*[>=]|average\s+risk|low\s+risk\s*[<]|trimester|cord\s+blood|ft4\s*&\s*ft3)\b/i;

const INTERPRETATION_CUTOFF_RE =
  /^\s*(?:interpretation\s*[:\-–]|method\s*[:\-–]|comments?\s*[:\-–]|note\s*[:\-–]|clinical\s+significance|reference\s+group|cord\s+blood|pregnancy\s*\(\s*as\s+per|therapeutic\s+goals|terms\s+and\s+conditions|end\s+of\s+report)\b/i;

const TABLE_RESUME_HEADER_RE =
  /\b(?:test\s+description|investigations?|test\s+name|observed\s+value|value\s*\(s\)|biological\s+ref(?:erence)?\s+interval)\b/i;

/** HIPAA-conscious local PII redactor applied before persisting any raw extracted preview. */
export function redactPiiText(raw: string): { redacted: string; didRedact: boolean } {
  let didRedact = false;
  const out = raw
    .split(/\r?\n/)
    .map((line) => {
      // Explicit PII headers (handles OCR dot separator "NAME . John Doe", "Mob.: 9876543210, 930824")
      if (
        /\b(?:patient\s+name|mrn|uhid|bar\s*code|accession\s*no|specimen\s*id|referred\s+by|street|pin\s*code|zip\s*code|phone)\b|\b(?:name|mob(?:ile)?|tel|contact|address)\s*[:.\-=]|\breg(?:istration)?\s*(?:no|id|#)|\blab\s*(?:id|no)\b|\bdr\.\s+[a-z]/i.test(
          line
        )
      ) {
        didRedact = true;
        return "[REDACTED — PII line removed locally]";
      }
      // Street / road address lines with PIN/ZIP or house/colony clues (never drops lab rows with units)
      const looksLikeLabLine = /\b(?:mg\/dl|mmol\/l|g\/dl|u\/l|k\/ul|m\/ul|miu\/l|uiu\/ml|ng\/ml|ng\/dl|pg\/ml|fl|mm\/hr|%|\/hpf|lakh|adults?)\b/i.test(line);
      if (!looksLikeLabLine && /\b(?:road|rd\.|avenue|ave\.|lane|ln\.|colony|nagar|sector\s+\d+|plot\s+no|house\s+no|rid\s*[-:]\s*\d{5,6})\b/i.test(line)) {
        didRedact = true;
        return "[REDACTED — Address removed locally]";
      }
      let cleaned = line;
      if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(cleaned)) {
        cleaned = cleaned.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "[REDACTED EMAIL]");
        didRedact = true;
      }
      // Redact alphanumeric specimen / lab IDs like "MPS0253150" without affecting lab ranges
      if (/\b[A-Z]{2,5}\d{5,}\b/.test(cleaned)) {
        cleaned = cleaned.replace(/\b[A-Z]{2,5}\d{5,}\b/g, "[REDACTED ID]");
        didRedact = true;
      }
      // Redact trailing 6-digit PIN codes on non-lab lines (e.g. "- 800008")
      if (!looksLikeLabLine && /(?:[-:]\s*|\bpin\s*[:\-]?\s*)\d{6}\b/i.test(cleaned)) {
        cleaned = cleaned.replace(/(?:[-:]\s*|\bpin\s*[:\-]?\s*)\d{6}\b/gi, "[REDACTED PIN]");
        didRedact = true;
      }
      // Preserve lab reference ranges (e.g. 4000-10000, 1000-3000, 2000-7000) & dates (01-08-2026)
      cleaned = cleaned.replace(/\+?\d[\d\s\-(),]{8,}\d/g, (match) => {
        const digitsOnly = match.replace(/\D/g, "");
        // Numeric lab reference range like "4000-10000" or "2000 - 7000"
        if (/^\s*\d{2,6}\s*[-–]\s*\d{2,6}\s*$/.test(match)) return match;
        // Date like "01-08-2026" or "12/31/2026"
        if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(match.trim())) return match;
        // Lab lines carrying units stay unredacted
        if (/\b(?:ref|range|adults?|mg\/dl|mmol\/l|u\/l|k\/ul|\/hpf|\/c\.?mm|lakh)/i.test(cleaned)) return match;
        // Redact only genuine 10+ digit phone / ID numbers (including comma-separated trailing phone digits)
        if (digitsOnly.length >= 10) {
          didRedact = true;
          return "[REDACTED PHONE/ID]";
        }
        return match;
      });
      return cleaned;
    })
    .join("\n");
  return { redacted: out, didRedact };
}

function stripHistoricalColumns(line: string): string {
  return line
    .replace(/\b(?:previous|prior|historical)\s+(?:result|value)?\s*[:=]?\s*[0-9./]+.*$/i, "")
    .trim();
}

function normalizeCommonOcrTypos(line: string, conversionsApplied?: string[]): string {
  let out = line
    .replace(/\bTotaln\s+Thyroxine\b/gi, "Total Thyroxine")
    .replace(/\bErythroctyes\b/gi, "Erythrocytes")
    // Strip generation / assay parentheticals BEFORE numeric matching so "TSH (3rd) 5.44" never extracts 3
    .replace(/\(\s*(?:1st|2nd|3rd|4th)\s*(?:gen(?:eration)?)?\s*\)/gi, "")
    .replace(/\b(?:1st|2nd|3rd|4th)\s+gen(?:eration)?\b/gi, "")
    // Normalize boxed thyroid descriptions cleanly
    .replace(/\bT3\s*\(\s*Total\s+Tri\s*-?\s*iodo\s*-?\s*Thyronine\s*\)/gi, "Total T3")
    .replace(/\bT4\s*\(\s*Total\s+Thyroxine\s*\)/gi, "Total T4")
    .replace(/\b(?:ultrasensitive\s+)?TSH\s*\(\s*Total\s*\)/gi, "TSH")
    // Clipped/noisy OCR CBC labels (left-margin crop / watermark recovery)
    .replace(/\bagecender\b|\bage\s*[/|]\s*cender\b|\bage\s*[/|]\s*sex\b/gi, "Age/Gender")
    .replace(/\bPABMOGLOBIN\b|\bHAEMOGLOSIN\b|\bHEMOSLOBIN\b/gi, "Hemoglobin")
    .replace(/(?<![A-Za-z])UTROPHILS\b/gi, "Neutrophils")
    .replace(/(?<![A-Za-z])(?:A)?TELET\s*COUNT\b/gi, "Platelet Count")
    .replace(/(?<![A-Za-z])(?:ABSO)?LUTE\s+(NEUTROPHIL|LYMPHOCYTE|MONOCYTE|EOSINOPHIL|BASOPHILS?)(?:\s+COUNT)?\b/gi, "Absolute $1 Count")
    .replace(/(?<![A-Za-z])(?:LEUCOC?|LEUKOC?|CY\s*TE)\s*COUNT\b/gi, "WBC Count")
    .replace(/\bmillions?\s*\/\s*cu\.?\s*mm\b/gi, "M/uL")
    .replace(/(\d{1,3})\s*[¥￥]\s*(?=\/|\s)/g, "$1Y")
    .replace(/\b(\d+(?:\.\d+)?)\s*iL\b/g, "$1 fL")
    .replace(/\bgm%/gi, "g/dL")
    .replace(/[µμ]/g, "u");

  // Dropped-decimal recovery for physiologically bounded markers
  out = out.replace(/\b(MCHC)\b([^0-9]{0,14})(\d{3})(?!\.\d)(\s*(?:%|g\/d[lL]|gm\/d[lL]))?/i, (full, lbl, sep, numStr, unit) => {
    const val = Number(numStr);
    if (val >= 250 && val <= 400) {
      const fixed = (val / 10).toFixed(1);
      conversionsApplied?.push(`OCR decimal recovered: MCHC ${numStr}${unit || ""} → ${fixed} g/dL`);
      return `${lbl}${sep}${fixed} g/dL`;
    }
    return full;
  });

  out = out.replace(/\b(MPV)\b([^0-9]{0,14})(\d{2,3})(?!\.\d)(\s*fL)?/i, (full, lbl, sep, numStr, unit) => {
    const val = Number(numStr);
    if (val >= 50 && val <= 200) {
      const fixed = (val / 10).toFixed(1);
      conversionsApplied?.push(`OCR decimal recovered: MPV ${numStr}${unit || ""} → ${fixed} fL`);
      return `${lbl}${sep}${fixed} fL`;
    }
    return full;
  });

  return out;
}

function extractAgeAndSex(lines: string[]): { age?: number; sex?: "Male" | "Female" } {
  let age: number | undefined;
  let sex: "Male" | "Female" | undefined;

  for (const line of lines) {
    // Compact forms: "21 Y/0M/0D Male", "21¥/0M/0D Male", "46Y/Female", "20 Y/Male", "17Y/Male"
    if (age === undefined || sex === undefined) {
      const compact = line.match(
        /\b(\d{1,3})\s*[Yy¥￥](?:ears?|rs?)?(?:\s*\/\s*\d+\s*M\s*\/\s*\d+\s*D)?(?:\s*[/ ]\s*(Male|Female|M|F)\b)?/i
      );
      if (compact) {
        const num = Number(compact[1]);
        if (age === undefined && num >= 1 && num <= 125) age = num;
        if (sex === undefined && compact[2]) {
          sex = /^f/i.test(compact[2]) ? "Female" : "Male";
        }
      }
    }
    if (age === undefined) {
      const ageMatch = line.match(/\bage(?:\s*[/|]\s*(?:gender|sex))?\b\s*[:=\t|]?\s*(\d{1,3})\s*(?:years?|yrs?|[y¥￥])?\b/i);
      if (ageMatch) {
        const num = Number(ageMatch[1]);
        if (num >= 1 && num <= 125) age = num;
      }
    }
    if (sex === undefined) {
      const sexMatch = line.match(/\b(?:sex|gender)\b\s*[:=\t|]?\s*(?:[0-9Yy¥￥/M D]+)?\s*(male|female|\bm\b|\bf\b)/i);
      if (sexMatch) {
        sex = /^f/i.test(sexMatch[1]) ? "Female" : "Male";
      } else if (/\b(male|female)\b/i.test(line) && /\b(?:age|gender|sex|\d+Y)\b/i.test(line)) {
        const inline = line.match(/\b(male|female)\b/i);
        if (inline) sex = /^f/i.test(inline[1]) ? "Female" : "Male";
      }
    }
  }

  return { age, sex };
}

function extractGenericRow(
  line: string,
  seenKeys: Set<string>
): ExtendedLabObservation | null {
  // Capture unlisted US lab rows shaped like: "Test Name   12.4   mg/dL   5.0 - 20.0"
  const m = line.match(/^([A-Za-z][A-Za-z0-9 ()/\-,]{2,42}?)\s{2,}([<>]=?)?\s*([0-9]+(?:\.[0-9]+)?)\s+(mg\/dL|g\/dL|mmol\/L|mEq\/L|U\/L|IU\/L|ng\/mL|ng\/dL|pg\/mL|µg\/dL|ug\/dL|mIU\/L|µIU\/mL|uIU\/mL|%|fL|pg|K\/uL|M\/uL|mm\/hr|mg\/L)(?:\s+([0-9.<>=–\-\s]{1,24}))?$/i);
  if (!m) return null;
  const label = m[1].trim();
  if (/^(?:age|height|weight|waist|bmi|date|time|page|total|normal|impaired|diabetes|ref|range|sample|specimen|patient|method|male|female|adult|low|high|average)/i.test(label)) {
    return null;
  }
  const key = `other_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;
  if (!key || key === "other_" || seenKeys.has(key)) return null;
  const value = Number(m[3]);
  if (!Number.isFinite(value)) return null;
  const comp = m[2] || "";
  return {
    key,
    label,
    panel: "Other Detected Tests",
    value,
    displayValue: comp ? `${comp}${m[3]}` : undefined,
    valueType: "numeric",
    unit: m[4],
    refText: m[5]?.trim() || undefined,
    status: "Normal",
    sourceLine: line.slice(0, 140),
  };
}

const SHORT_ONCOLOGY_NUMERIC_UNITS = new Set([
  "ng/ml",
  "u/ml",
  "u/l",
  "iu/l",
  "mg/l",
  "pmol/l",
  "ug/l",
  "mcg/l",
]);

const SHORT_ONCOLOGY_NUMERIC_GUARDS: Record<string, RegExp> = {
  cea_ng_ml: /\bcarcinoembryonic\s+antigen\b/i,
  afp_ng_ml: /\balpha[\s-]*fetoprotein\b/i,
  ldh_u_l: /\blactate\s+dehydrogenase\b/i,
  he4_pmol_l: /\bhuman\s+epididymis\s+protein\s*4\b/i,
  b2m_mg_l: /\bbeta[\s-]*2[\s-]*microglobulin\b/i,
};

const STRICT_QUAL_ONCOLOGY_KEYS = new Set(["fit_fobt", "spep_m_protein"]);
const STRICT_QUAL_TOKEN_RE = /^(?:negative|neg|positive|pos|normal|abnormal|detected|not\s+detected|present|absent|equivocal|reactive|non[\s-]*reactive|trace|nil|none)\b/i;

function matchCatalogRow(
  line: string,
  spec: LabCatalogSpec,
  sex?: "Male" | "Female"
): { obs: ExtendedLabObservation; conversionNote?: string } | null {
  if (spec.kind === "qualitative") {
    const isStrictOncology = STRICT_QUAL_ONCOLOGY_KEYS.has(spec.key);
    const re = new RegExp(
      isStrictOncology
        ? `^\\s*${spec.pattern}\\b(?:\\s*[:=\\t|]\\s*|\\s{2,})(.+)$`
        : `^\\s*${spec.pattern}\\b\\s*[:=\\t|]?\\s+(.+)$`,
      "i"
    );
    const m = line.match(re);
    if (!m) {
      // Allow single-space delimiter for oncology qualitative markers ONLY when followed immediately by an explicit qualitative lab token
      if (isStrictOncology) {
        const strictSingle = line.match(
          new RegExp(`^\\s*${spec.pattern}\\b\\s+(negative|neg|positive|pos|not\\s+detected|detected|present|absent|equivocal|trace|nil|none)\\b`, "i")
        );
        if (strictSingle) {
          const rawVal = strictSingle[1].trim();
          return {
            obs: {
              key: spec.key,
              label: spec.label,
              panel: spec.panel,
              value: 0,
              displayValue: rawVal,
              valueType: "qualitative",
              unit: spec.unit,
              refText: spec.refText,
              status: classifyQualitativeLab(spec.key, rawVal),
              sourceLine: line.slice(0, 140),
            },
          };
        }
      }
      return null;
    }
    // Strip trailing reference columns ("Negative", "0-5 /hpf", "Pale Yellow")
    let rawVal = m[1]
      .replace(/\s{2,}(?:negative|nil|absent|none|clear|normal|pale\s+yellow|0\s*[-–]\s*\d+).*$/i, "")
      .replace(/\s*\|\s*.*$/, "")
      .trim();
    if (!rawVal || rawVal.length > 48) return null;
    if (/^(?:method|ref|note|unit)/i.test(rawVal)) return null;
    // Reject obvious headers
    if (rawVal === ":" || rawVal === "-") return null;
    if (isStrictOncology && !STRICT_QUAL_TOKEN_RE.test(rawVal)) return null;
    return {
      obs: {
        key: spec.key,
        label: spec.label,
        panel: spec.panel,
        value: 0,
        displayValue: rawVal,
        valueType: "qualitative",
        unit: spec.unit,
        refText: spec.refText,
        status: classifyQualitativeLab(spec.key, rawVal),
        sourceLine: line.slice(0, 140),
      },
    };
  }

  // Numeric catalog marker
  const re = new RegExp(`\\b${spec.pattern}\\b[^0-9<>]{0,28}${VAL_TOKEN}(?:\\s*([a-zA-Zµμ/%^0-9.]+))?`, "i");
  const m = line.match(re);
  if (!m) return null;

  // Special handling for Urine pH like "Acidic (6.0)"
  let comparator = m[1] || "";
  let rawNum = Number(m[2]);
  let rawUnit = (m[3] || "").trim();

  // Short oncology acronym guard: require valid clinical unit (unless full marker name is present)
  const fullNameRe = SHORT_ONCOLOGY_NUMERIC_GUARDS[spec.key];
  if (fullNameRe && !fullNameRe.test(line)) {
    const normUnit = rawUnit.toLowerCase().replace(/[µμ]/g, "u").replace(/\s+/g, "");
    if (!SHORT_ONCOLOGY_NUMERIC_UNITS.has(normUnit)) return null;
  }

  if (spec.key === "urine_ph") {
    const paren = line.match(/\(\s*([4-9](?:\.\d+)?)\s*\)/);
    if (paren) rawNum = Number(paren[1]);
  }

  if (!Number.isFinite(rawNum)) return null;
  if (spec.key !== "urine_ph" && spec.key !== "urine_specific_gravity" && rawNum < 0) return null;

  let value = rawNum;
  let conversionNote: string | undefined;

  if (spec.unitFactors && rawUnit) {
    const factor = spec.unitFactors[rawUnit.toLowerCase().replace(/\s+/g, "")];
    if (factor !== undefined && factor !== 1) {
      value = Math.round(rawNum * factor * 100) / 100;
      conversionNote = `${spec.label} converted from ${rawNum} ${rawUnit} to ${value} ${spec.unit}`;
    }
  }
  if (spec.normalizeValue) {
    const norm = spec.normalizeValue(value, rawUnit || spec.unit);
    value = norm.value;
    if (norm.note) conversionNote = norm.note;
  }

  if (spec.min !== undefined && value < spec.min) return null;
  if (spec.max !== undefined && value > spec.max) return null;

  const status = classifyNumericLab(value, spec, sex);
  return {
    obs: {
      key: spec.key,
      label: spec.label,
      panel: spec.panel,
      value: Math.round(value * 1000) / 1000,
      displayValue: comparator ? `${comparator}${m[2]}` : undefined,
      valueType: "numeric",
      unit: spec.unit,
      observedUnit: rawUnit || spec.unit,
      refText: spec.refText,
      status,
      sourceLine: line.slice(0, 140),
    },
    conversionNote,
  };
}

export function parsePlainTextLabReport(
  rawText: string,
  sourceFileName: string,
  sourceType: ParsedReportDraft["sourceType"] = "txt"
): ParsedReportDraft {
  const biomarkers: BiomarkerPanel = {};
  const inequalityNotes: Partial<Record<keyof BiomarkerPanel, string>> = {};
  const extendedLabs: ExtendedLabObservation[] = [];
  const seenExtKeys = new Set<string>();
  const conversionsApplied: string[] = [];
  const warnings: string[] = [];

  let detectedHeightCm: number | undefined;
  let detectedWeightKg: number | undefined;

  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => normalizeCommonOcrTypos(l.trim(), conversionsApplied))
    .filter(Boolean);

  const { age: detectedAgeYears, sex: detectedSex } = extractAgeAndSex(rawLines);

  const hasHistoricalHeader = rawLines.some((l) =>
    /\b(?:previous|prior|historical)\s+(?:result|value)s?\b/i.test(l)
  );
  if (hasHistoricalHeader) {
    warnings.push(
      "Historical/previous column labels detected — extracted current-column values only (column-safe mode). Verify every value against your original report."
    );
  }

  let inNarrativeFooter = false;
  for (const originalLine of rawLines) {
    // Demographics: Height & Weight (checked before cutoff)
    if (detectedHeightCm === undefined) {
      const hMatch = originalLine.match(/\bheight\b[^0-9]{0,16}([0-9]+(?:\.[0-9]+)?)\s*(cm|in|inches|inch|m)\b/i);
      if (hMatch) {
        const conv = convertHeightToCm(Number(hMatch[1]), hMatch[2]);
        if (conv.value >= 50 && conv.value <= 260) {
          detectedHeightCm = conv.value;
          if (conv.note) conversionsApplied.push(conv.note);
        }
      }
    }
    if (detectedWeightKg === undefined) {
      const wMatch = originalLine.match(/\bweight\b[^0-9]{0,16}([0-9]+(?:\.[0-9]+)?)\s*(kg|kgs|lbs|lb|pounds?)\b/i);
      if (wMatch) {
        const conv = convertWeightToKg(Number(wMatch[1]), wMatch[2]);
        if (conv.value >= 20 && conv.value <= 400) {
          detectedWeightKg = conv.value;
          if (conv.note) conversionsApplied.push(conv.note);
        }
      }
    }

    // Strict result-zone cutoff: stop reading Interpretation / Method / Trimester prose
    if (INTERPRETATION_CUTOFF_RE.test(originalLine)) {
      inNarrativeFooter = true;
      continue;
    }
    // Resume on the next page's lab result table header (multi-page PDFs)
    if (inNarrativeFooter) {
      if (TABLE_RESUME_HEADER_RE.test(originalLine)) {
        inNarrativeFooter = false;
      }
      continue;
    }

    // Skip method subtitles, marketing & ADA/NLA/ATA reference charts
    if (METHOD_NOISE_RE.test(originalLine) || REFERENCE_TABLE_RE.test(originalLine)) {
      continue;
    }

    // Skip prose lines that clearly discuss assays rather than reporting results (e.g. "FT4 & FT3 assay")
    if (/\b(?:assay|should\s+be|recommended|indicates?|associated\s+with|measured\s+by|patients?\s+with)\b/i.test(originalLine)) {
      continue;
    }

    const line = stripHistoricalColumns(originalLine);
    if (!line) continue;

    let matchedAny = false;

    // 1. Paired Blood Pressure
    const bpMatch = line.match(/\b(?:blood\s+pressure|bp)\b\s*[:=\t|]?\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*(?:mm\s*hg)?/i);
    if (bpMatch) {
      const sbp = Number(bpMatch[1]);
      const dbp = Number(bpMatch[2]);
      if (sbp >= 40 && sbp <= 350 && dbp >= 20 && dbp <= 250 && sbp > dbp) {
        if (biomarkers.systolic_mmhg === undefined) biomarkers.systolic_mmhg = sbp;
        if (biomarkers.diastolic_mmhg === undefined) biomarkers.diastolic_mmhg = dbp;
        matchedAny = true;
      }
      continue;
    }

    // 2. Core 12 Metabolic Biomarkers
    for (const pattern of CORE_PATTERNS) {
      if (biomarkers[pattern.key] !== undefined) continue;
      // Guard: avoid matching "Non-HDL" as "HDL" or "VLDL" as "LDL"
      if (pattern.key === "hdl_mg_dl" && /\bnon[\s-]*hdl\b/i.test(line)) continue;
      if (pattern.key === "ldl_mg_dl" && /\bvldl\b/i.test(line)) continue;
      // Guard: avoid matching "Urine Glucose" as "Fasting Glucose"
      if ((pattern.key === "fasting_glucose_mg_dl" || pattern.key === "post_prandial_glucose_mg_dl") && /\burine\b/i.test(line)) continue;
      // Guard: skip ADA summary chart lines like "HbA1c 6 -> 126"
      if (pattern.key === "hba1c_percent" && /(?:->|→)\s*\d/.test(line)) continue;

      const m = line.match(pattern.regex);
      if (!m) continue;

      let comparator = "";
      let rawNumStr = "";
      let unitStr = "";
      if (pattern.key === "systolic_mmhg" || pattern.key === "diastolic_mmhg") {
        rawNumStr = m[1];
        unitStr = m[2] || pattern.defaultUnit;
      } else {
        comparator = m[1] || "";
        rawNumStr = m[2];
        unitStr = m[3] || pattern.defaultUnit;
      }

      const rawVal = Number(rawNumStr);
      if (!Number.isFinite(rawVal) || rawVal <= 0) continue;
      // Sanity check HbA1c cannot be > 25 unless mmol/mol
      if (pattern.key === "hba1c_percent" && rawVal > 25 && !/mmol\/mol/i.test(unitStr)) continue;

      const norm = normalizeUnitValue(pattern.key, rawVal, unitStr);
      biomarkers[pattern.key] = norm.value;
      if (comparator) {
        inequalityNotes[pattern.key] = `Reported as ${comparator}${rawNumStr} ${unitStr}`;
      }
      if (norm.conversionNote) conversionsApplied.push(norm.conversionNote);
      matchedAny = true;
    }

    // 3. Universal 85+ US Lab Catalog (CBC, Lipid, Liver, Kidney, Thyroid, Vitamins, PSA, Urinalysis)
    for (const spec of UNIVERSAL_LAB_CATALOG) {
      if (seenExtKeys.has(spec.key)) continue;
      // Skip non-specific urinalysis keys on obvious blood serum lines
      if (spec.key === "urine_protein" && /\btotal\s+protein\b/i.test(line)) continue;
      if (spec.key === "urine_bilirubin" && /\b(?:total|direct|indirect)\s+bilirubin\b/i.test(line)) continue;

      const hit = matchCatalogRow(line, spec, detectedSex);
      if (!hit) continue;
      extendedLabs.push(hit.obs);
      seenExtKeys.add(spec.key);
      if (hit.conversionNote) conversionsApplied.push(hit.conversionNote);
      matchedAny = true;
    }

    // 4. Generic fallback catch-all for unlisted structured US lab rows
    if (!matchedAny) {
      const generic = extractGenericRow(line, seenExtKeys);
      if (generic) {
        extendedLabs.push(generic);
        seenExtKeys.add(generic.key);
      }
    }
  }

  // === Auto-Calculated Clinical Indices ===
  // A. BMI (if missing or clinically implausible <10 or >80)
  const rawBmi = biomarkers.bmi_kg_m2;
  const bmiImplausible = typeof rawBmi === "number" && (rawBmi < 10 || rawBmi > 80);
  const computedBmi = calculateBmiFromMetrics(detectedHeightCm ?? null, detectedWeightKg ?? null);
  if ((rawBmi === undefined || bmiImplausible) && computedBmi !== null) {
    if (bmiImplausible) {
      warnings.push(
        `Detected BMI (${rawBmi} kg/m²) looked clinically implausible — recalculated from Height (${detectedHeightCm} cm) & Weight (${detectedWeightKg} kg).`
      );
      conversionsApplied.push(
        `BMI replaced: implausible ${rawBmi} kg/m² → ${computedBmi} kg/m² (from ${detectedWeightKg} kg ÷ (${(detectedHeightCm! / 100).toFixed(2)} m)²)`
      );
    } else {
      conversionsApplied.push(
        `BMI auto-calculated as ${computedBmi} kg/m² (from ${detectedWeightKg} kg ÷ (${(detectedHeightCm! / 100).toFixed(2)} m)²)`
      );
    }
    biomarkers.bmi_kg_m2 = computedBmi;
  } else if (bmiImplausible) {
    warnings.push(`Detected BMI (${rawBmi} kg/m²) appears implausible (<10 or >80). Please verify against your original report.`);
  }

  // B. Race-free CKD-EPI 2021 eGFR if Creatinine + Age are available and eGFR not already listed
  const creatObs = extendedLabs.find((x) => x.key === "creatinine_mg_dl");
  if (!seenExtKeys.has("egfr_ml_min") && creatObs && detectedAgeYears !== undefined) {
    const egfr = calculateCkdEpi2021Egfr(creatObs.value, detectedAgeYears, detectedSex ?? "Male");
    if (egfr !== null) {
      extendedLabs.push({
        key: "egfr_ml_min",
        label: "eGFR (CKD-EPI 2021, Calculated)",
        panel: "Kidney / Renal & Electrolytes",
        value: egfr,
        valueType: "numeric",
        unit: "mL/min/1.73m²",
        refText: "≥60 mL/min/1.73m²",
        status: egfr < 60 ? "Low" : "Normal",
        isCalculated: true,
      });
      seenExtKeys.add("egfr_ml_min");
      conversionsApplied.push(
        `eGFR auto-calculated via race-free CKD-EPI 2021: ${egfr} mL/min/1.73m² (Creatinine ${creatObs.value} mg/dL, Age ${detectedAgeYears}${detectedSex ? `, ${detectedSex}` : ""})`
      );
    }
  }

  // C. Non-HDL Cholesterol (Total Cholesterol − HDL)
  const tcObs = extendedLabs.find((x) => x.key === "total_cholesterol_mg_dl");
  if (!seenExtKeys.has("non_hdl_mg_dl") && tcObs && typeof biomarkers.hdl_mg_dl === "number") {
    const nonHdl = Math.round((tcObs.value - biomarkers.hdl_mg_dl) * 10) / 10;
    if (nonHdl > 0) {
      extendedLabs.push({
        key: "non_hdl_mg_dl",
        label: "Non-HDL Cholesterol (Calculated)",
        panel: "Lipid & Cardiac Risk",
        value: nonHdl,
        valueType: "numeric",
        unit: "mg/dL",
        refText: "<130 mg/dL",
        status: nonHdl >= 130 ? "High" : "Normal",
        isCalculated: true,
      });
      seenExtKeys.add("non_hdl_mg_dl");
      conversionsApplied.push(`Non-HDL Cholesterol auto-calculated: ${nonHdl} mg/dL (${tcObs.value} − ${biomarkers.hdl_mg_dl})`);
    }
  }

  // D. Estimated Average Glucose (eAG) from HbA1c
  if (!seenExtKeys.has("eag_mg_dl") && typeof biomarkers.hba1c_percent === "number") {
    const eag = calculateEagFromA1c(biomarkers.hba1c_percent);
    if (eag !== null) {
      extendedLabs.push({
        key: "eag_mg_dl",
        label: "Estimated Average Glucose (eAG, Calculated)",
        panel: "Core Metabolic & Glycemic",
        value: eag,
        valueType: "numeric",
        unit: "mg/dL",
        refText: "<117 mg/dL (A1c <5.7%)",
        status: eag >= 117 ? "High" : "Normal",
        isCalculated: true,
      });
      seenExtKeys.add("eag_mg_dl");
      conversionsApplied.push(`eAG auto-calculated from HbA1c ${biomarkers.hba1c_percent}%: ${eag} mg/dL`);
    }
  }

  // E. Blood Urea -> BUN equivalence note
  const ureaObs = extendedLabs.find((x) => x.key === "blood_urea_mg_dl");
  if (ureaObs && !seenExtKeys.has("bun_mg_dl")) {
    const bunEst = Math.round((ureaObs.value / 2.14) * 10) / 10;
    conversionsApplied.push(`Blood Urea ${ureaObs.value} mg/dL ≈ BUN ${bunEst} mg/dL (÷ 2.14)`);
  }

  if (Object.keys(biomarkers).length === 0 && extendedLabs.length === 0) {
    warnings.push(
      "No supported lab markers were automatically detected. You can rotate sideways photos or enter values manually below."
    );
  }

  // HIPAA-conscious local PII stripping before storing raw preview
  const pii = redactPiiText(rawText.slice(0, 8000));

  return {
    sourceType,
    sourceFileName,
    title: sourceFileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") || "Uploaded lab report",
    biomarkers,
    detectedAgeYears,
    detectedSex,
    detectedHeightCm,
    detectedWeightKg,
    piiRedacted: pii.didRedact,
    inequalityNotes,
    extendedLabs,
    conversionsApplied,
    warnings,
    rawPreview: pii.redacted.slice(0, 6000),
  };
}

export function parseCsvLabReport(csvText: string, sourceFileName: string): ParsedReportDraft {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const convertedLines: string[] = [];
  for (const line of lines) {
    const parts = line.split(",").map((p) => p.replace(/^"|"$/g, "").trim());
    if (parts.length >= 2) {
      const unitPart = parts[2] ? ` ${parts[2]}` : "";
      convertedLines.push(`${parts[0]}: ${parts[1]}${unitPart}`);
    }
  }
  return parsePlainTextLabReport(convertedLines.join("\n"), sourceFileName, "csv");
}

export function parseJsonLabReport(jsonText: string, sourceFileName: string): ParsedReportDraft {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  const biomarkers: BiomarkerPanel = {};
  const inequalityNotes: Partial<Record<keyof BiomarkerPanel, string>> = {};
  const conversionsApplied: string[] = [];
  const warnings: string[] = [];

  const sourceObj =
    parsed.biomarkers && typeof parsed.biomarkers === "object"
      ? (parsed.biomarkers as Record<string, unknown>)
      : parsed;

  const unitsObj =
    parsed.units && typeof parsed.units === "object"
      ? (parsed.units as Record<string, string>)
      : {};

  for (const [rawKey, rawVal] of Object.entries(sourceObj)) {
    const match = KEY_ALIASES.find((a) => a.regex.test(rawKey.trim()));
    if (!match) continue;
    let num: number | null = null;
    let unit = unitsObj[rawKey] || "";
    let comparator = "";

    if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      num = rawVal;
    } else if (typeof rawVal === "string") {
      const m = rawVal.trim().match(/^([<>]=?)?\s*([0-9]+(?:\.[0-9]+)?)\s*(.*)$/);
      if (m) {
        comparator = m[1] || "";
        num = Number(m[2]);
        unit = m[3] || unit;
      }
    } else if (rawVal && typeof rawVal === "object") {
      const obj = rawVal as { value?: unknown; unit?: unknown };
      if (typeof obj.value === "number" && Number.isFinite(obj.value)) {
        num = obj.value;
        unit = typeof obj.unit === "string" ? obj.unit : unit;
      }
    }

    if (num === null) continue;
    const norm = normalizeUnitValue(match.key, num, unit);
    biomarkers[match.key] = norm.value;
    if (comparator) {
      inequalityNotes[match.key] = `Reported as ${comparator}${num} ${unit}`.trim();
    }
    if (norm.conversionNote) conversionsApplied.push(norm.conversionNote);
  }

  const bpStr = sourceObj.blood_pressure || sourceObj.bp;
  if (typeof bpStr === "string") {
    const m = bpStr.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
    if (m) {
      if (biomarkers.systolic_mmhg === undefined) biomarkers.systolic_mmhg = Number(m[1]);
      if (biomarkers.diastolic_mmhg === undefined) biomarkers.diastolic_mmhg = Number(m[2]);
    }
  }

  if (Object.keys(biomarkers).length === 0) {
    warnings.push("JSON loaded, but no recognized biomarker fields were found.");
  }

  const pii = redactPiiText(jsonText.slice(0, 6000));

  return {
    sourceType: "json",
    sourceFileName,
    title: typeof parsed.title === "string" && parsed.title.trim()
      ? parsed.title.trim()
      : sourceFileName.replace(/\.[^.]+$/, ""),
    biomarkers,
    piiRedacted: pii.didRedact,
    inequalityNotes,
    extendedLabs: [],
    conversionsApplied,
    warnings,
    rawPreview: pii.redacted,
  };
}

/**
 * Offscreen canvas pre-processing for lab photos:
 * - Optional rotation (0 / 90 / 180 / 270 degrees)
 * - ~2x upscale capped at 2800px max side
 * - Suppresses BOTH light-red/pink ("Sample Report") AND translucent blue-grey/stamp watermarks
 * - Normalizes uneven phone lighting & boosts dark-text contrast
 */
async function preprocessImageForOcr(
  file: File,
  rotateDeg: 0 | 90 | 180 | 270 = 0,
  mode: "gentle" | "cleaned" = "gentle"
): Promise<HTMLCanvasElement | File> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const maxDim = Math.max(bitmap.width, bitmap.height);
      const scale = Math.min(2, 2800 / Math.max(maxDim, 1));
      const drawW = Math.max(1, Math.round(bitmap.width * scale));
      const drawH = Math.max(1, Math.round(bitmap.height * scale));
      const swap = rotateDeg === 90 || rotateDeg === 270;
      const canvas = document.createElement("canvas");
      canvas.width = swap ? drawH : drawW;
      canvas.height = swap ? drawW : drawH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return file;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotateDeg * Math.PI) / 180);
      ctx.drawImage(bitmap, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];

        if (mode === "cleaned") {
          const isPinkWatermark = r > 155 && r - g > 30 && r - b > 20 && (g > 90 || b > 90);
          const isBlueStamp = b > 170 && b - r > 28 && g > 140 && r > 110;
          if (isPinkWatermark || isBlueStamp) {
            d[i] = 255;
            d[i + 1] = 255;
            d[i + 2] = 255;
            continue;
          }
        }

        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        let out = lum;
        if (mode === "gentle") {
          // Gentle grayscale + mild contrast stretch without erasing thin strokes
          out = Math.max(0, Math.min(255, (lum - 128) * 1.25 + 128));
        } else {
          if (lum > 195) out = 255;
          else if (lum < 115) out = Math.max(0, lum * 0.6);
          else out = Math.min(255, (lum - 115) * (255 / 80));
        }

        d[i] = out;
        d[i + 1] = out;
        d[i + 2] = out;
      }

      if (mode === "cleaned") {
        // Suppress long straight horizontal & vertical boxed-table gridlines only in "cleaned" fallback pass
        const gw = canvas.width;
        const gh = canvas.height;
        const isDark = (x: number, y: number) => d[(y * gw + x) * 4] < 130;
        const hRunMin = Math.max(40, Math.round(gw * 0.25));
        for (let y = 0; y < gh; y++) {
          let runStart = -1;
          for (let x = 0; x <= gw; x++) {
            if (x < gw && isDark(x, y)) {
              if (runStart < 0) runStart = x;
            } else if (runStart >= 0) {
              if (x - runStart >= hRunMin) {
                for (let rx = runStart; rx < x; rx++) {
                  const idx = (y * gw + rx) * 4;
                  d[idx] = 255;
                  d[idx + 1] = 255;
                  d[idx + 2] = 255;
                }
              }
              runStart = -1;
            }
          }
        }
        const vRunMin = Math.max(40, Math.round(gh * 0.25));
        for (let x = 0; x < gw; x++) {
          let runStart = -1;
          for (let y = 0; y <= gh; y++) {
            if (y < gh && isDark(x, y)) {
              if (runStart < 0) runStart = y;
            } else if (runStart >= 0) {
              if (y - runStart >= vRunMin) {
                for (let ry = runStart; ry < y; ry++) {
                  const idx = (ry * gw + x) * 4;
                  d[idx] = 255;
                  d[idx + 1] = 255;
                  d[idx + 2] = 255;
                }
              }
              runStart = -1;
            }
          }
        }
      }

      ctx.putImageData(img, 0, 0);
      return canvas;
    } finally {
      bitmap.close();
    }
  } catch {
    return file;
  }
}

export function isGibberishOcrText(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  // Detect repeated single-letter / H-E noise typical of mis-rotated boxed tables (e.g. "HERE HHEHRE E HR EEE ER HE")
  const shortTokens = tokens.filter((t) => /^[A-Za-z]{1,2}$/.test(t)).length;
  const heNoise = tokens.filter((t) => /^[HEReher]{2,}$/.test(t)).length;
  if (tokens.length >= 4 && (shortTokens / tokens.length > 0.5 || heNoise / tokens.length > 0.45)) {
    return true;
  }
  const hasRealWords = tokens.some((t) => /^[A-Za-z]{4,}$/.test(t) && !/^(.)\1{2,}$/.test(t) && !/^[HEReher]+$/.test(t));
  return !hasRealWords;
}

export function scoreOcrReadability(text: string): number {
  if (!text.trim() || isGibberishOcrText(text)) return -1;
  const keywords = [
    "hemoglobin", "glucose", "cholesterol", "triglyceride", "creatinine",
    "uric", "tsh", "t3", "t4", "thyroxine", "platelet", "wbc", "rbc", "bilirubin",
    "vitamin", "urine", "albumin", "calcium", "sodium", "potassium", "hba1c",
    "bmi", "psa", "reference", "cea", "afp", "ca19", "ca-125", "ldh", "fit", "esr",
  ];
  const lower = text.toLowerCase();
  const kwHits = keywords.reduce((sum, kw) => sum + (lower.includes(kw) ? 1 : 0), 0);
  const validWords = (text.match(/\b[A-Za-z]{3,}\b/g) || []).length;
  return kwHits * 10 + Math.min(validWords, 30) * 0.25;
}

/**
 * Fully browser-native file dispatcher (zero server upload).
 * Supports manual rotation override (0 / 90 / 180 / 270 deg) for sideways mobile photos.
 */
export async function parseUploadedReportFile(
  file: File,
  onProgress?: (msg: string) => void,
  options?: { rotateDeg?: 0 | 90 | 180 | 270 }
): Promise<ParsedReportDraft> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Choose a report smaller than 15 MB.");
  }
  const lower = file.name.toLowerCase();
  const mime = (file.type || "").toLowerCase();

  if (lower.endsWith(".json") || mime === "application/json") {
    onProgress?.("Parsing JSON report locally…");
    return parseJsonLabReport(await file.text(), file.name);
  }
  if (lower.endsWith(".csv") || mime === "text/csv") {
    onProgress?.("Parsing CSV report locally…");
    return parseCsvLabReport(await file.text(), file.name);
  }
  if (lower.endsWith(".txt") || mime === "text/plain") {
    onProgress?.("Reading text report locally…");
    return parsePlainTextLabReport(await file.text(), file.name, "txt");
  }
  if (lower.endsWith(".pdf") || mime === "application/pdf") {
    onProgress?.("Opening PDF privately in your browser (local PDF.js)…");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const vendorPdfUrl = `${window.location.origin}/vendor/pdfjs/pdf.min.mjs`;
    const workerUrl = `${window.location.origin}/vendor/pdfjs/pdf.worker.min.mjs`;
    try {
      const pdfjs = await import(/* @vite-ignore */ vendorPdfUrl);
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({
        data: bytes,
        cMapUrl: `${window.location.origin}/vendor/pdfjs/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${window.location.origin}/vendor/pdfjs/standard_fonts/`,
        isEvalSupported: false,
        enableXfa: false,
      });
      const pdf = await task.promise;
      const maxPages = Math.min(pdf.numPages, 30);
      const collected: string[] = [];

      for (let p = 1; p <= maxPages; p++) {
        onProgress?.(`Reading PDF page ${p} of ${maxPages}…`);
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const groups: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
        for (const item of content.items as Array<{ str?: string; transform?: number[] }>) {
          if (typeof item.str !== "string" || !item.str.trim() || !item.transform) continue;
          const x = item.transform[4];
          const y = item.transform[5];
          let g = groups.find((row) => Math.abs(row.y - y) < 3.0);
          if (!g) {
            g = { y, parts: [] };
            groups.push(g);
          }
          g.parts.push({ x, str: item.str });
        }
        const pageLines = groups
          .sort((a, b) => b.y - a.y)
          .map((g) => g.parts.sort((a, b) => a.x - b.x).map((part) => part.str).join(" ").trim());
        collected.push(...pageLines);
      }
      await task.destroy().catch(() => undefined);
      const draft = parsePlainTextLabReport(collected.join("\n"), file.name, "pdf");
      if (pdf.numPages > 30) {
        draft.warnings.push(`Read first 30 of ${pdf.numPages} pages. Remaining pages were skipped for browser performance.`);
      }
      if (collected.join(" ").trim().length < 40) {
        draft.warnings.push(
          "This PDF appears to contain very little selectable text (it may be scanned). Upload clear page photos or enter values manually below."
        );
      }
      return draft;
    } catch {
      return {
        sourceType: "pdf",
        sourceFileName: file.name,
        title: file.name.replace(/\.pdf$/i, ""),
        biomarkers: {},
        piiRedacted: false,
        inequalityNotes: {},
        extendedLabs: [],
        conversionsApplied: [],
        warnings: [
          "Local PDF worker could not decode this file directly. Enter the values manually below or upload a .txt/.csv/.json export.",
        ],
        rawPreview: "",
      };
    }
  }

  const isImageExt = /\.(png|jpe?g|webp)$/i.test(lower);
  const isImageMime = /^image\/(png|jpe?g|webp)$/i.test(mime);
  if (isImageExt || isImageMime) {
    const manualRotate = options?.rotateDeg;
    const baseAngle: 0 | 90 | 180 | 270 = manualRotate ?? 0;

    let worker: {
      setParameters?: (p: Record<string, string>) => Promise<unknown>;
      recognize: (img: HTMLCanvasElement | File) => Promise<{ data?: { text?: string } }>;
      terminate: () => Promise<unknown>;
    } | null = null;

    const runPass = async (angle: 0 | 90 | 180 | 270, mode: "gentle" | "cleaned") => {
      const prepared = await preprocessImageForOcr(file, angle, mode);
      const res = await worker!.recognize(prepared);
      if (typeof HTMLCanvasElement !== "undefined" && prepared instanceof HTMLCanvasElement) {
        prepared.width = 1;
        prepared.height = 1;
      }
      const text = res?.data?.text || "";
      const draft = parsePlainTextLabReport(text, file.name, "image");
      const markerCount = Object.keys(draft.biomarkers).length + draft.extendedLabs.length;
      const readability = scoreOcrReadability(text);
      return { angle, mode, text, draft, markerCount, readability };
    };

    try {
      const tessUrl = `${window.location.origin}/vendor/ocr/tesseract.esm.min.js`;
      const ocrModule = await import(/* @vite-ignore */ tessUrl);
      const createWorker = ocrModule.default?.createWorker ?? ocrModule.createWorker;
      worker = await createWorker("eng", 1, {
        workerPath: `${window.location.origin}/vendor/ocr/worker.min.js`,
        corePath: `${window.location.origin}/vendor/ocr/tesseract-core-lstm.wasm.js`,
        langPath: `${window.location.origin}/vendor/ocr/`,
        workerBlobURL: false,
        cacheMethod: "none",
      });
      await worker!.setParameters?.({ tessedit_pageseg_mode: "6" });

      // 1. Always scan upright (or user-selected angle) gently first
      onProgress?.(`Running local OCR (${baseAngle}° gentle pass)…`);
      let best = await runPass(baseAngle, "gentle");

      // 2. If 0 markers found, try cleaned gridline/watermark suppression at the SAME angle (never prefer gibberish)
      if (best.markerCount === 0) {
        onProgress?.(`Enhancing table contrast & retrying OCR (${baseAngle}°)…`);
        const cleaned = await runPass(baseAngle, "cleaned");
        const cleanedNotWorseGibberish = cleaned.readability >= 0 || best.readability < 0;
        if (
          cleanedNotWorseGibberish &&
          (cleaned.markerCount > best.markerCount ||
            (cleaned.markerCount === best.markerCount && cleaned.readability > best.readability))
        ) {
          best = cleaned;
        }
      }

      // 3. ONLY test 90°/270° when automatic mode & 0° yielded 0 markers AND low English readability
      if (manualRotate === undefined && best.markerCount === 0 && best.readability < 4) {
        for (const angle of [90, 270] as const) {
          onProgress?.(`Checking sideways orientation (${angle}°)…`);
          const alt = await runPass(angle, "gentle");
          // Strictly reject gibberish or lower-scoring rotations
          if (alt.readability < 0) continue;
          if (alt.markerCount > best.markerCount || (alt.markerCount === 0 && alt.readability > best.readability + 5)) {
            best = alt;
          }
          if (best.markerCount > 0) break;
        }
      }

      if (best.angle !== 0 && manualRotate === undefined) {
        best.draft.conversionsApplied.push(`Auto-rotated image by ${best.angle}° for clearer OCR readability.`);
      }
      return best.draft;
    } catch {
      return {
        sourceType: "image",
        sourceFileName: file.name,
        title: file.name.replace(/\.(png|jpe?g|webp)$/i, ""),
        biomarkers: {},
        piiRedacted: false,
        inequalityNotes: {},
        extendedLabs: [],
        conversionsApplied: [],
        warnings: [
          "Local OCR engine could not read this image. Try Rotate Left / Right or enter values manually below.",
        ],
        rawPreview: "",
      };
    } finally {
      if (worker) await worker.terminate().catch(() => undefined);
    }
  }

  throw new Error("Unsupported file type. Upload a .pdf, .txt, .csv, .json, .png, .jpg, .jpeg, or .webp report.");
}
