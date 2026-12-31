import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  query,
  type Unsubscribe,
} from "firebase/firestore";
import { getAccurateReportFocusLabel } from "../store/selectors";
import type {
  AccessPermission,
  CareMessage,
  ClinicianListing,
  NutritionChart,
  PatientProfile,
  ReviewedReport,
  WorkspaceState,
} from "../types/mark2";
import { getFirebaseDb } from "./firebase";

export interface CloudReportSummary {
  id: string;
  title: string;
  panelLabel: string;
  sourceType: ReviewedReport["sourceType"];
  reviewedAtIso: string;
  biomarkers: ReviewedReport["biomarkers"];
  extendedLabs: Array<{
    key: string;
    label: string;
    panel: string;
    value: number;
    displayValue?: string;
    unit: string;
    refText?: string;
    status?: string;
  }>;
  detectedAgeYears?: number;
  detectedSex?: "Male" | "Female";
  redFlags: ReviewedReport["redFlags"];
  primaryHealthFocus: ReviewedReport["primaryHealthFocus"];
}

export interface CloudNutritionSummary {
  id: string;
  reportTitle: string;
  daysRequested: NutritionChart["daysRequested"];
  foodPreference: NutritionChart["foodPreference"];
  dailyBudgetUsd: number;
  averageDailyCostUsd: number;
  excludedAllergens: string[];
  excludedFoodCount: number;
  verifiedZeroViolations: boolean;
}

export interface CloudWorkspacePayload {
  profile: PatientProfile;
  reportSummaries: CloudReportSummary[];
  activeReportId: string | null;
  activeNutritionSummary: CloudNutritionSummary | null;
  updatedAt: string;
}

export interface CloudAccessGrant {
  id: string;
  grantId: string;
  patientUid: string;
  patientName: string;
  patientEmail?: string;
  doctorUid: string;
  doctorEmail: string;
  clinicianId: string;
  clinicianName: string;
  clinicianSpecialty: string;
  specialty: string;
  status: "active" | "revoked";
  sharedReports: CloudReportSummary[];
  sharedReportSummaries: CloudReportSummary[];
  sharedNutritionChart: CloudNutritionSummary | null;
  sharedNutritionSummary: CloudNutritionSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface CloudOpResult {
  ok: boolean;
  error?: string;
}

/**
 * Deterministic cross-account grant document ID so duplicates can never occur
 * and both Patient & Doctor subscribe to the exact same Firestore document.
 */
export function buildDeterministicGrantId(patientUid: string, doctorUid: string): string {
  return `${patientUid.trim()}__${doctorUid.trim()}`;
}

/** Extracts a numeric timestamp for deterministic client-side message sorting. */
export function getMessageSortMs(msg: {
  clientCreatedAt?: string;
  createdAt?: unknown;
}): number {
  if (typeof msg.clientCreatedAt === "string") {
    const t = Date.parse(msg.clientCreatedAt);
    if (!Number.isNaN(t)) return t;
  }
  if (typeof msg.createdAt === "string") {
    const t = Date.parse(msg.createdAt);
    if (!Number.isNaN(t)) return t;
  }
  if (
    msg.createdAt &&
    typeof msg.createdAt === "object" &&
    "toMillis" in msg.createdAt &&
    typeof (msg.createdAt as { toMillis: () => number }).toMillis === "function"
  ) {
    return (msg.createdAt as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function sortCareMessagesChronologically(messages: CareMessage[]): CareMessage[] {
  return [...messages].sort((a, b) => getMessageSortMs(a) - getMessageSortMs(b));
}

export function mergeAndSortCareMessages(
  localMsgs: CareMessage[],
  cloudMsgs: CareMessage[]
): CareMessage[] {
  const byId = new Map<string, CareMessage>();
  for (const m of localMsgs) byId.set(m.id, m);
  for (const m of cloudMsgs) byId.set(m.id, m);
  return sortCareMessagesChronologically([...byId.values()]);
}

function readableError(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code: unknown }).code);
    if (code.includes("permission-denied")) {
      return "Permission denied by Firestore rules. Confirm access is active and your email is verified.";
    }
    if (code.includes("unavailable")) {
      return "Network unavailable — check your connection and try again.";
    }
  }
  return err instanceof Error ? err.message : fallback;
}

/**
 * Strips raw PDFs, photos, OCR text, and sourceLine before any cloud sync.
 */
export function sanitizeReportForCloud(report: ReviewedReport): CloudReportSummary {
  return {
    id: report.id,
    title: report.title,
    panelLabel: getAccurateReportFocusLabel(report),
    sourceType: report.sourceType,
    reviewedAtIso: report.reviewedAtIso,
    biomarkers: { ...report.biomarkers },
    extendedLabs: (report.extendedLabs ?? []).map((x) => ({
      key: x.key,
      label: x.label,
      panel: x.panel,
      value: x.value,
      ...(x.displayValue !== undefined ? { displayValue: x.displayValue } : {}),
      unit: x.unit,
      ...(x.refText ? { refText: x.refText } : {}),
      ...(x.status ? { status: x.status } : {}),
    })),
    ...(report.detectedAgeYears !== undefined ? { detectedAgeYears: report.detectedAgeYears } : {}),
    ...(report.detectedSex !== undefined ? { detectedSex: report.detectedSex } : {}),
    redFlags: report.redFlags ?? [],
    primaryHealthFocus: report.primaryHealthFocus,
  };
}

export function sanitizeNutritionForCloud(chart: NutritionChart | null): CloudNutritionSummary | null {
  if (!chart) return null;
  return {
    id: chart.id,
    reportTitle: chart.reportTitle,
    daysRequested: chart.daysRequested,
    foodPreference: chart.foodPreference,
    dailyBudgetUsd: chart.dailyBudgetUsd,
    averageDailyCostUsd: chart.averageDailyCostUsd,
    excludedAllergens: [...chart.excludedAllergens],
    excludedFoodCount: chart.excludedFoodIds.length,
    verifiedZeroViolations: chart.verifiedZeroViolations,
  };
}

/** Removes undefined values recursively so Firestore setDoc never throws. */
function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function buildCloudAccessGrantPayload(params: {
  patientUid: string;
  patientName: string;
  patientEmail?: string;
  doctorUid: string;
  doctorEmail?: string;
  permission: AccessPermission;
  reports: ReviewedReport[];
  activeChart: NutritionChart | null;
  existingCreatedAt?: string;
}): CloudAccessGrant {
  const now = new Date().toISOString();
  const grantId = buildDeterministicGrantId(params.patientUid, params.doctorUid);
  const sharedReports =
    params.permission.status === "active"
      ? params.reports
          .filter((r) => params.permission.grantedReportIds.includes(r.id))
          .map(sanitizeReportForCloud)
      : [];
  const sharedChart =
    params.permission.status === "active" && params.permission.includeActiveNutritionChart
      ? sanitizeNutritionForCloud(params.activeChart)
      : null;

  return {
    id: grantId,
    grantId,
    patientUid: params.patientUid,
    patientName: params.patientName || "Patient",
    ...(params.patientEmail ? { patientEmail: params.patientEmail.trim().toLowerCase() } : {}),
    doctorUid: params.doctorUid,
    doctorEmail: (params.doctorEmail || "").trim().toLowerCase(),
    clinicianId: params.permission.clinicianId,
    clinicianName: params.permission.clinicianName,
    clinicianSpecialty: params.permission.specialty,
    specialty: params.permission.specialty,
    status: params.permission.status,
    sharedReports,
    sharedReportSummaries: sharedReports,
    sharedNutritionChart: sharedChart,
    sharedNutritionSummary: sharedChart,
    createdAt: params.existingCreatedAt || now,
    updatedAt: now,
  };
}

export async function syncWorkspaceToCloud(uid: string, state: WorkspaceState): Promise<void> {
  const db = getFirebaseDb();
  if (!db || !uid) return;
  try {
    const payload: CloudWorkspacePayload = {
      profile: state.profile,
      reportSummaries: state.reports.map(sanitizeReportForCloud),
      activeReportId: state.activeReportId,
      activeNutritionSummary: sanitizeNutritionForCloud(state.activeNutritionChart),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, "users", uid, "workspace", "state"), stripUndefined(payload), {
      merge: true,
    });
  } catch {
    // Non-blocking: local namespaced IndexedDB/localStorage remains intact
  }
}

export async function fetchWorkspaceFromCloud(uid: string): Promise<CloudWorkspacePayload | null> {
  const db = getFirebaseDb();
  if (!db || !uid) return null;
  try {
    const snap = await getDoc(doc(db, "users", uid, "workspace", "state"));
    if (!snap.exists()) return null;
    return snap.data() as CloudWorkspacePayload;
  } catch {
    return null;
  }
}

export async function upsertAccessGrantCloud(params: {
  patientUid: string;
  patientName: string;
  patientEmail?: string;
  doctorUid: string;
  doctorEmail?: string;
  permission: AccessPermission;
  reports: ReviewedReport[];
  activeChart: NutritionChart | null;
  existingCreatedAt?: string;
}): Promise<CloudOpResult & { grantId?: string }> {
  const db = getFirebaseDb();
  if (!db) return { ok: false, error: "Firebase is not configured." };
  if (!params.patientUid || !params.doctorUid) {
    return { ok: false, error: "Cannot create cloud grant: missing patient or registered doctor UID." };
  }
  try {
    const grantPayload = buildCloudAccessGrantPayload(params);
    await setDoc(
      doc(db, "accessGrants", grantPayload.id),
      stripUndefined(grantPayload),
      { merge: true }
    );
    return { ok: true, grantId: grantPayload.id };
  } catch (err) {
    return { ok: false, error: readableError(err, "Could not save access grant to Firestore.") };
  }
}

export async function revokeAccessGrantCloud(grantId: string): Promise<CloudOpResult> {
  const db = getFirebaseDb();
  if (!db) return { ok: false, error: "Firebase is not configured." };
  if (!grantId) return { ok: false, error: "Missing grant ID." };
  try {
    await updateDoc(doc(db, "accessGrants", grantId), {
      status: "revoked",
      sharedReports: [],
      sharedReportSummaries: [],
      sharedNutritionChart: null,
      sharedNutritionSummary: null,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: readableError(err, "Could not revoke access grant in Firestore.") };
  }
}

export async function sendCareMessageCloud(params: {
  grantId: string;
  clinicianId: string;
  senderUid: string;
  senderRole: "patient" | "doctor";
  senderName: string;
  text: string;
}): Promise<CloudOpResult & { messageId?: string }> {
  const db = getFirebaseDb();
  if (!db) return { ok: false, error: "Firebase is not configured." };
  const cleaned = params.text.trim();
  if (!params.grantId || !params.senderUid || !cleaned) {
    return { ok: false, error: "Message text cannot be empty." };
  }
  const clientCreatedAt = new Date().toISOString();
  try {
    const ref = await addDoc(collection(db, "accessGrants", params.grantId, "messages"), {
      grantId: params.grantId,
      clinicianId: params.clinicianId,
      senderUid: params.senderUid,
      senderRole: params.senderRole,
      senderName: params.senderName.trim() || (params.senderRole === "doctor" ? "Clinician" : "Patient"),
      text: cleaned.slice(0, 4000),
      createdAt: serverTimestamp(),
      clientCreatedAt,
    });
    // Touch parent grant updatedAt so lists re-sort cleanly (non-fatal if doctor doesn't need it)
    try {
      await updateDoc(doc(db, "accessGrants", params.grantId), {
        updatedAt: clientCreatedAt,
      });
    } catch {
      // Ignore parent timestamp touch failure if restricted
    }
    return { ok: true, messageId: ref.id };
  } catch (err) {
    return { ok: false, error: readableError(err, "Failed to deliver message to Firestore.") };
  }
}

function normalizeCloudGrantDoc(docId: string, raw: Record<string, unknown>): CloudAccessGrant {
  const d = raw as Partial<CloudAccessGrant>;
  const reports = Array.isArray(d.sharedReports)
    ? d.sharedReports
    : Array.isArray(d.sharedReportSummaries)
    ? d.sharedReportSummaries
    : [];
  const chart = d.sharedNutritionChart ?? d.sharedNutritionSummary ?? null;
  return {
    id: d.id || docId,
    grantId: d.grantId || docId,
    patientUid: d.patientUid || "",
    patientName: d.patientName || "Patient",
    patientEmail: d.patientEmail,
    doctorUid: d.doctorUid || "",
    doctorEmail: (d.doctorEmail || "").trim().toLowerCase(),
    clinicianId: d.clinicianId || d.doctorUid || "",
    clinicianName: d.clinicianName || "Clinician",
    clinicianSpecialty: d.clinicianSpecialty || d.specialty || "Internal Medicine",
    specialty: d.specialty || d.clinicianSpecialty || "Internal Medicine",
    status: d.status === "revoked" ? "revoked" : "active",
    sharedReports: reports,
    sharedReportSummaries: reports,
    sharedNutritionChart: chart,
    sharedNutritionSummary: chart,
    createdAt: d.createdAt || d.updatedAt || new Date().toISOString(),
    updatedAt: d.updatedAt || d.createdAt || new Date().toISOString(),
  };
}

/**
 * Patient real-time listener (NO composite index required — sorts client-side by updatedAt desc).
 */
export function subscribePatientGrantsCloud(
  patientUid: string,
  onGrants: (grants: CloudAccessGrant[]) => void,
  onError?: (error: string) => void
): Unsubscribe | null {
  const db = getFirebaseDb();
  if (!db || !patientUid) return null;
  try {
    const q = query(
      collection(db, "accessGrants"),
      where("patientUid", "==", patientUid)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeCloudGrantDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
        onGrants(list);
      },
      (err) => {
        onError?.(readableError(err, "Unable to listen for patient access grants."));
      }
    );
  } catch (err) {
    onError?.(readableError(err, "Unable to subscribe to access grants."));
    return null;
  }
}

/**
 * Doctor real-time listener keyed strictly by exact Firebase doctorUid
 * (filters status === "active" and sorts client-side — ZERO composite index required).
 */
export function subscribeActiveGrantsForDoctorCloud(
  doctorUid: string,
  onGrants: (grants: CloudAccessGrant[]) => void,
  onError?: (error: string) => void
): Unsubscribe | null {
  const db = getFirebaseDb();
  const uid = doctorUid.trim();
  if (!db || !uid) return null;
  try {
    const q = query(
      collection(db, "accessGrants"),
      where("doctorUid", "==", uid)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeCloudGrantDoc(d.id, d.data() as Record<string, unknown>))
          .filter((g) => g.status === "active")
          .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
        onGrants(list);
      },
      (err) => {
        onError?.(readableError(err, "Unable to load shared patient grants."));
      }
    );
  } catch (err) {
    onError?.(readableError(err, "Unable to subscribe to doctor grants."));
    return null;
  }
}

/**
 * Real-time listener for messages inside an active grant subcollection
 * (NO Firestore orderBy — sorted client-side by clientCreatedAt/serverTimestamp).
 */
export function subscribeCareMessagesCloud(
  grantId: string,
  onMessages: (messages: CareMessage[]) => void,
  onError?: (error: string) => void
): Unsubscribe | null {
  const db = getFirebaseDb();
  if (!db || !grantId) return null;
  try {
    const q = collection(db, "accessGrants", grantId, "messages");
    return onSnapshot(
      q,
      (snap) => {
        const list: CareMessage[] = snap.docs.map((d) => {
          const data = d.data() as {
            grantId?: string;
            clinicianId?: string;
            senderRole?: string;
            senderName?: string;
            text?: string;
            clientCreatedAt?: string;
            createdAt?: unknown;
          };
          const ms = getMessageSortMs(data);
          return {
            id: d.id,
            grantId: data.grantId || grantId,
            clinicianId: data.clinicianId || "",
            senderRole: data.senderRole === "doctor" ? "doctor" : "patient",
            senderName: data.senderName || "Participant",
            text: data.text || "",
            createdAt: new Date(ms).toISOString(),
          };
        });
        onMessages(sortCareMessagesChronologically(list));
      },
      (err) => {
        onError?.(readableError(err, "Unable to sync real-time care messages."));
      }
    );
  } catch (err) {
    onError?.(readableError(err, "Unable to subscribe to care messages."));
    return null;
  }
}

export interface PublicDoctorDirectoryEntry {
  id: string;
  doctorUid?: string;
  fullName: string;
  specialty: string;
  clinicName?: string;
  licenseNumber?: string;
  city?: string;
  state?: string;
  zip?: string;
  doctorEmail?: string;
  consultationMode: "Telehealth" | "In-person" | "Both";
  createdAt: string;
}

/**
 * Publishes a verified doctor's public directory card to Firestore `doctors/{uid}`
 * so patients can find them in "Find a doctor" across devices.
 */
export async function upsertDoctorDirectoryCloud(entry: PublicDoctorDirectoryEntry): Promise<CloudOpResult> {
  const db = getFirebaseDb();
  if (!db || !entry.id) return { ok: false, error: "Firebase not configured." };
  try {
    await setDoc(
      doc(db, "doctors", entry.id),
      stripUndefined({
        id: entry.id,
        fullName: entry.fullName.trim().slice(0, 120),
        specialty: (entry.specialty || "Internal Medicine").trim().slice(0, 120),
        ...(entry.clinicName?.trim() ? { clinicName: entry.clinicName.trim().slice(0, 160) } : {}),
        ...(entry.licenseNumber?.trim()
          ? { licenseNumber: entry.licenseNumber.trim().slice(0, 60) }
          : {}),
        ...(entry.city?.trim() ? { city: entry.city.trim().slice(0, 80) } : {}),
        ...(entry.state?.trim() ? { state: entry.state.trim().toUpperCase().slice(0, 10) } : {}),
        ...(entry.zip?.trim() ? { zip: entry.zip.trim().slice(0, 12) } : {}),
        ...(entry.doctorEmail?.trim()
          ? { doctorEmail: entry.doctorEmail.trim().toLowerCase().slice(0, 254) }
          : {}),
        consultationMode: entry.consultationMode,
        createdAt: entry.createdAt,
      }),
      { merge: true }
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: readableError(err, "Could not publish doctor listing.") };
  }
}

export function publicDoctorToListing(entry: PublicDoctorDirectoryEntry): ClinicianListing {
  const license = entry.licenseNumber?.trim();
  const realUid = (entry.doctorUid || entry.id).trim();
  const bioParts = [
    entry.clinicName?.trim()
      ? `Registered MarkCare clinician at ${entry.clinicName.trim()}.`
      : "Registered MarkCare clinician.",
    license ? `License / NPI: ${license}.` : "",
    "Available for permission-gated report review & real-time messaging.",
  ].filter(Boolean);

  return {
    id: realUid,
    doctorUid: realUid,
    name: entry.fullName,
    credential: license ? `Lic/NPI ${license}` : "MD",
    specialty: entry.specialty || "Internal Medicine",
    careFocuses: [
      "Obesity & weight care",
      "High blood pressure",
      "Blood sugar & metabolic health",
    ],
    consultationMode: entry.consultationMode || "Both",
    address: entry.clinicName?.trim() || undefined,
    city: entry.city?.trim() || entry.clinicName?.trim() || "MarkCare Network",
    state: entry.state?.trim().toUpperCase() || "",
    zip: entry.zip?.trim() || undefined,
    npi: license || undefined,
    region: "United States",
    bio: bioParts.join(" "),
    isPrototypeListing: false,
    isRegisteredDoctor: true,
    doctorEmail: entry.doctorEmail?.trim().toLowerCase() || undefined,
  };
}

export async function fetchRegisteredDoctorsCloud(): Promise<ClinicianListing[]> {
  const db = getFirebaseDb();
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, "doctors"));
    return snap.docs
      .map((d) => ({ ...(d.data() as PublicDoctorDirectoryEntry), id: d.id, doctorUid: d.id }))
      .filter((d) => d && d.id && d.fullName)
      .map(publicDoctorToListing);
  } catch {
    return [];
  }
}

export function subscribeRegisteredDoctorsCloud(
  onDoctors: (doctors: ClinicianListing[]) => void
): Unsubscribe | null {
  const db = getFirebaseDb();
  if (!db) return null;
  try {
    return onSnapshot(
      collection(db, "doctors"),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as PublicDoctorDirectoryEntry), id: d.id, doctorUid: d.id }))
          .filter((d) => d && d.id && d.fullName)
          .map(publicDoctorToListing);
        onDoctors(list);
      },
      () => {
        // Ignore gracefully when rules haven't published yet
      }
    );
  } catch {
    return null;
  }
}

export function mergeRegisteredDoctors(
  localDoctors: ClinicianListing[],
  cloudDoctors: ClinicianListing[]
): ClinicianListing[] {
  // Prefer cloud doctors first so real Firebase Auth UID (`doctorUid`) wins over any stale local cache ID
  const seen = new Set<string>();
  const out: ClinicianListing[] = [];
  for (const docItem of [...cloudDoctors, ...localDoctors]) {
    const key = (docItem.doctorEmail || docItem.doctorUid || docItem.id).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(docItem);
  }
  return out;
}
