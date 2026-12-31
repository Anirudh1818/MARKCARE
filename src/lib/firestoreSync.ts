import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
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
  grantId: string;
  patientUid: string;
  patientName: string;
  clinicianId: string;
  clinicianName: string;
  specialty: string;
  doctorEmail?: string;
  status: "active" | "revoked";
  sharedReportSummaries: CloudReportSummary[];
  sharedNutritionSummary: CloudNutritionSummary | null;
  updatedAt: string;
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
    // Non-blocking: local IndexedDB/localStorage remains source of truth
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
  permission: AccessPermission;
  reports: ReviewedReport[];
  activeChart: NutritionChart | null;
  doctorEmail?: string;
}): Promise<void> {
  const db = getFirebaseDb();
  if (!db || !params.patientUid) return;
  try {
    const sharedReports = params.reports
      .filter((r) => params.permission.grantedReportIds.includes(r.id))
      .map(sanitizeReportForCloud);
    const grantDoc: CloudAccessGrant = {
      grantId: params.permission.id,
      patientUid: params.patientUid,
      patientName: params.patientName || "Patient",
      clinicianId: params.permission.clinicianId,
      clinicianName: params.permission.clinicianName,
      specialty: params.permission.specialty,
      ...(params.doctorEmail ? { doctorEmail: params.doctorEmail.trim().toLowerCase() } : {}),
      status: params.permission.status,
      sharedReportSummaries: params.permission.status === "active" ? sharedReports : [],
      sharedNutritionSummary:
        params.permission.status === "active" && params.permission.includeActiveNutritionChart
          ? sanitizeNutritionForCloud(params.activeChart)
          : null,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(
      doc(db, "accessGrants", params.permission.id),
      stripUndefined(grantDoc),
      { merge: true }
    );
  } catch {
    // Fail softly; local permission state stays intact
  }
}

export async function sendCareMessageCloud(params: {
  grantId: string;
  senderUid: string;
  message: CareMessage;
}): Promise<void> {
  const db = getFirebaseDb();
  if (!db || !params.grantId || !params.senderUid) return;
  try {
    await setDoc(
      doc(db, "accessGrants", params.grantId, "messages", params.message.id),
      stripUndefined({
        grantId: params.grantId,
        clinicianId: params.message.clinicianId,
        senderUid: params.senderUid,
        senderRole: params.message.senderRole,
        senderName: params.message.senderName,
        text: params.message.text.slice(0, 2000),
        createdAt: params.message.createdAt,
      })
    );
  } catch {
    // Non-blocking fallback
  }
}

export function subscribeCareMessagesCloud(
  grantId: string,
  onMessages: (messages: CareMessage[]) => void
): Unsubscribe | null {
  const db = getFirebaseDb();
  if (!db || !grantId) return null;
  try {
    const q = query(
      collection(db, "accessGrants", grantId, "messages"),
      orderBy("createdAt", "asc")
    );
    return onSnapshot(
      q,
      (snap) => {
        const list: CareMessage[] = snap.docs.map((d) => {
          const data = d.data() as Partial<CareMessage>;
          return {
            id: d.id,
            grantId: data.grantId || grantId,
            clinicianId: data.clinicianId || "",
            senderRole: data.senderRole === "doctor" ? "doctor" : "patient",
            senderName: data.senderName || "Participant",
            text: data.text || "",
            createdAt: data.createdAt || new Date().toISOString(),
          };
        });
        onMessages(list);
      },
      () => {
        // Ignore snapshot permission error gracefully when grant is revoked or rules block read
      }
    );
  } catch {
    return null;
  }
}

export function subscribeActiveGrantsForDoctorCloud(
  doctorEmail: string,
  onGrants: (grants: CloudAccessGrant[]) => void
): Unsubscribe | null {
  const db = getFirebaseDb();
  const email = doctorEmail.trim().toLowerCase();
  if (!db || !email) return null;
  try {
    const q = query(
      collection(db, "accessGrants"),
      where("doctorEmail", "==", email),
      where("status", "==", "active")
    );
    return onSnapshot(
      q,
      (snap) => {
        onGrants(snap.docs.map((d) => d.data() as CloudAccessGrant));
      },
      () => {
        // Graceful no-op when unconfigured or no matching grants
      }
    );
  } catch {
    return null;
  }
}

export interface PublicDoctorDirectoryEntry {
  id: string;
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
 * Publishes a registered doctor's public directory card to Firestore `doctors/{uid}`
 * so patients can find them in "Find a doctor" across devices.
 */
export async function upsertDoctorDirectoryCloud(entry: PublicDoctorDirectoryEntry): Promise<void> {
  const db = getFirebaseDb();
  if (!db || !entry.id) return;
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
  } catch {
    // Non-blocking fallback
  }
}

export function publicDoctorToListing(entry: PublicDoctorDirectoryEntry): ClinicianListing {
  const license = entry.licenseNumber?.trim();
  const bioParts = [
    entry.clinicName?.trim()
      ? `Registered MarkCare clinician at ${entry.clinicName.trim()}.`
      : "Registered MarkCare clinician.",
    license ? `License / NPI: ${license}.` : "",
    "Available for permission-gated report review & messaging.",
  ].filter(Boolean);

  return {
    id: entry.id,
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
    doctorEmail: entry.doctorEmail,
  };
}

export async function fetchRegisteredDoctorsCloud(): Promise<ClinicianListing[]> {
  const db = getFirebaseDb();
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, "doctors"));
    return snap.docs
      .map((d) => d.data() as PublicDoctorDirectoryEntry)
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
          .map((d) => d.data() as PublicDoctorDirectoryEntry)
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
  const seen = new Set<string>();
  const out: ClinicianListing[] = [];
  for (const docItem of [...localDoctors, ...cloudDoctors]) {
    const key = (docItem.doctorEmail || docItem.id).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(docItem);
  }
  return out;
}
