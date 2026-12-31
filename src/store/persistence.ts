import { CORE_USDA_FOODS, getDefaultPricesMap } from "../data/usdaFoods";
import { detectRedFlags } from "../engines/redFlagEngine";
import type { WorkspaceState } from "../types/mark2";

export const WORKSPACE_SCHEMA_VERSION = 2;
const DB_NAME = "mark2-care-workspace";
const DB_STORE = "state";
const LEGACY_DB_KEY = "workspace_v1";
const LEGACY_LS_KEY = "mark2_care_workspace_v1";
const GUEST_MIGRATION_FLAG = "markcare:guest:legacy_migrated_v2";

export type WorkspaceScopeRole = "guest" | "patient" | "doctor";

export interface WorkspaceScope {
  role: WorkspaceScopeRole;
  uid: string | null;
}

export const DEFAULT_GUEST_SCOPE: WorkspaceScope = { role: "guest", uid: null };

export function getStorageKey(scope: WorkspaceScope): string {
  if (scope.role === "doctor" && scope.uid) {
    return `markcare:doctor:${scope.uid}:profile:v2`;
  }
  if (scope.role === "patient" && scope.uid) {
    return `markcare:patient:${scope.uid}:workspace:v2`;
  }
  return "markcare:guest:workspace:v2";
}

export function getScopeKey(scope: WorkspaceScope): string {
  return getStorageKey(scope);
}

export function createInitialWorkspaceState(): WorkspaceState {
  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    profile: {
      displayName: "Patient Demo",
      ageYears: null,
      isAdult20PlusConfirmed: true,
      heightCm: null,
      weightKg: null,
      defaultFoodPreference: "All foods",
      defaultExcludedAllergens: [],
      emergencyRegion: "US",
      emergencyArea: "US-ALL",
      customEmergencyNumber: "",
      themeMode: "light",
    },
    reports: [],
    activeReportId: null,
    nutritionPreferences: {
      selectedReportId: null,
      foodPreference: "All foods",
      days: 3,
      dailyBudgetUsd: 10,
      excludedAllergens: [],
      excludedFoodIds: [],
      includeExtendedStaples: false,
      hasComplexRestrictions: false, // MUST default to false
      confirmsAdult20Plus: true,
      exploringGeneralMealIdeas: true,
    },
    customFoodPrices: getDefaultPricesMap(CORE_USDA_FOODS),
    activeNutritionChart: null,
    savedNutritionCharts: [],
    accessPermissions: [],
    localMessages: [],
    careMessages: [],
    assistantMessages: [],
    lastUpdatedIso: new Date().toISOString(),
  };
}

/** Strips patient-only clinical records so a doctor scope never stores patient health data. */
export function sanitizeDoctorScopeState(state: WorkspaceState): WorkspaceState {
  const base = createInitialWorkspaceState();
  return {
    ...base,
    profile: {
      ...base.profile,
      themeMode: state.profile.themeMode,
      emergencyRegion: state.profile.emergencyRegion,
      emergencyArea: state.profile.emergencyArea,
      customEmergencyNumber: state.profile.customEmergencyNumber,
    },
    reports: [],
    activeReportId: null,
    activeNutritionChart: null,
    savedNutritionCharts: [],
    assistantMessages: [],
    localMessages: [],
    accessPermissions: state.accessPermissions ?? [],
    careMessages: state.careMessages ?? [],
    lastUpdatedIso: state.lastUpdatedIso,
  };
}

export function migrateWorkspaceState(raw: unknown): WorkspaceState {
  const base = createInitialWorkspaceState();
  if (!raw || typeof raw !== "object") return base;
  const data = raw as Partial<WorkspaceState>;

  const mergedPrices = {
    ...base.customFoodPrices,
    ...(data.customFoodPrices && typeof data.customFoodPrices === "object"
      ? data.customFoodPrices
      : {}),
  };

  const oldVersion = typeof data.schemaVersion === "number" ? data.schemaVersion : 1;
  const rawProfile =
    data.profile && typeof data.profile === "object"
      ? data.profile
      : ({} as Partial<WorkspaceState["profile"]>);

  // Schema v1 -> v2 migration: convert legacy "IN" default to 100% US 911 coverage
  const shouldMigrateToUs = oldVersion < 2 && rawProfile.emergencyRegion === "IN";
  const nextEmergencyRegion = shouldMigrateToUs
    ? "US"
    : rawProfile.emergencyRegion || base.profile.emergencyRegion;
  const nextEmergencyArea =
    rawProfile.emergencyArea || base.profile.emergencyArea || "US-ALL";
  const nextProfile = {
    ...base.profile,
    ...rawProfile,
    emergencyRegion: nextEmergencyRegion,
    emergencyArea: nextEmergencyArea,
  };

  const migratedReports = Array.isArray(data.reports)
    ? data.reports.map((r) => ({
        ...r,
        unitConversionsApplied: Array.isArray(r.unitConversionsApplied) ? r.unitConversionsApplied : [],
        triggeredConditions: Array.isArray(r.triggeredConditions) ? r.triggeredConditions : [],
        redFlags: shouldMigrateToUs
          ? detectRedFlags(
              r.biomarkers,
              nextProfile.emergencyRegion,
              nextProfile.customEmergencyNumber
            )
          : Array.isArray(r.redFlags)
          ? r.redFlags
          : [],
        mlRiskSummary:
          r.mlRiskSummary && typeof r.mlRiskSummary === "object"
            ? {
                ...r.mlRiskSummary,
                explanations: Array.isArray(r.mlRiskSummary.explanations) ? r.mlRiskSummary.explanations : [],
              }
            : {
                obesityRiskTier: "insufficient_data" as const,
                hypertensionRiskTier: "insufficient_data" as const,
                metabolicGlucoseRiskTier: "insufficient_data" as const,
                confidenceNote: "Hydrated with default risk summary.",
                modelVersion: "mark2-v1",
                explanations: [],
              },
      }))
    : [];

  return {
    ...base,
    ...data,
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    profile: nextProfile,
    nutritionPreferences: {
      ...base.nutritionPreferences,
      ...(data.nutritionPreferences && typeof data.nutritionPreferences === "object"
        ? data.nutritionPreferences
        : {}),
    },
    customFoodPrices: mergedPrices,
    reports: migratedReports,
    savedNutritionCharts: Array.isArray(data.savedNutritionCharts) ? data.savedNutritionCharts : [],
    accessPermissions: Array.isArray(data.accessPermissions) ? data.accessPermissions : [],
    localMessages: Array.isArray(data.localMessages) ? data.localMessages : [],
    careMessages: Array.isArray(data.careMessages) ? data.careMessages : [],
    assistantMessages: Array.isArray(data.assistantMessages) ? data.assistantMessages : [],
    lastUpdatedIso:
      typeof data.lastUpdatedIso === "string" ? data.lastUpdatedIso : new Date().toISOString(),
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbKey(key: string): Promise<unknown> {
  const db = await openDb();
  if (!db) return null;
  try {
    return await new Promise<unknown>((resolve) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

async function writeIdbKey(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

async function deleteIdbKey(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

/**
 * Loads workspace state strictly from the caller's role + UID namespace.
 * One-time legacy v1 migration runs ONLY for `guest` — never into signed-in Patient or Doctor accounts.
 */
export async function loadWorkspaceState(
  scope: WorkspaceScope = DEFAULT_GUEST_SCOPE
): Promise<WorkspaceState> {
  const key = getStorageKey(scope);
  let idbData: WorkspaceState | null = null;
  let lsData: WorkspaceState | null = null;

  const storedIdb = await readIdbKey(key);
  if (storedIdb) idbData = migrateWorkspaceState(storedIdb);

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) lsData = migrateWorkspaceState(JSON.parse(raw));
    } catch {
      // ignore corrupted entry
    }
  }

  let resolved: WorkspaceState | null = null;
  if (idbData && lsData) {
    if (idbData.reports.length === 0 && lsData.reports.length > 0) resolved = lsData;
    else if (lsData.reports.length === 0 && idbData.reports.length > 0) resolved = idbData;
    else {
      const idbTime = Date.parse(idbData.lastUpdatedIso || "") || 0;
      const lsTime = Date.parse(lsData.lastUpdatedIso || "") || 0;
      resolved = lsTime > idbTime ? lsData : idbData;
    }
  } else {
    resolved = idbData ?? lsData;
  }

  // One-time legacy v1 -> Guest sandbox migration ONLY (never into signed-in Doctor or Patient!)
  if (!resolved && scope.role === "guest" && typeof window !== "undefined") {
    const alreadyMigrated = (() => {
      try {
        return window.localStorage.getItem(GUEST_MIGRATION_FLAG) === "1";
      } catch {
        return false;
      }
    })();

    if (!alreadyMigrated) {
      let legacy: WorkspaceState | null = null;
      const legacyIdb = await readIdbKey(LEGACY_DB_KEY);
      if (legacyIdb) legacy = migrateWorkspaceState(legacyIdb);
      if (!legacy) {
        try {
          const legacyLs = window.localStorage.getItem(LEGACY_LS_KEY);
          if (legacyLs) legacy = migrateWorkspaceState(JSON.parse(legacyLs));
        } catch {
          // ignore
        }
      }
      try {
        window.localStorage.setItem(GUEST_MIGRATION_FLAG, "1");
      } catch {
        // ignore
      }
      if (legacy) {
        await saveWorkspaceState(legacy, scope);
        return legacy;
      }
    }
  }

  const finalState = resolved ?? createInitialWorkspaceState();
  return scope.role === "doctor" ? sanitizeDoctorScopeState(finalState) : finalState;
}

export async function saveWorkspaceState(
  state: WorkspaceState,
  scope: WorkspaceScope = DEFAULT_GUEST_SCOPE
): Promise<void> {
  const key = getStorageKey(scope);
  const clean = scope.role === "doctor" ? sanitizeDoctorScopeState(state) : state;
  const payload: WorkspaceState = {
    ...clean,
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    lastUpdatedIso: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, JSON.stringify(payload));
    } catch {
      // quota or privacy mode
    }
  }

  await writeIdbKey(key, payload);
}

export async function clearPersistedWorkspace(
  scope: WorkspaceScope = DEFAULT_GUEST_SCOPE
): Promise<void> {
  const key = getStorageKey(scope);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
  await deleteIdbKey(key);
}

export interface MarkCareBackupEnvelope {
  schemaVersion: 2;
  app: "MarkCare";
  scopeRole: "patient" | "doctor";
  exportedAt: string;
  payload: unknown;
}

export function createBackupEnvelope(
  scopeRole: "patient" | "doctor",
  payload: unknown
): MarkCareBackupEnvelope {
  return {
    schemaVersion: 2,
    app: "MarkCare",
    scopeRole,
    exportedAt: new Date().toISOString(),
    payload,
  };
}

/**
 * Validates and unwraps a MarkCare v2 backup envelope OR a legacy v1 patient JSON backup.
 * Strictly rejects cross-role imports (e.g., patient backup into doctor profile or vice versa).
 */
export function validateImportedWorkspaceJson(
  text: string,
  expectedRole: "patient" | "doctor" = "patient"
): WorkspaceState {
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid workspace JSON file: expected an object at root.");
  }

  const obj = parsed as Partial<MarkCareBackupEnvelope>;
  if (obj.app === "MarkCare" && obj.schemaVersion === 2 && obj.scopeRole) {
    if (obj.scopeRole !== expectedRole) {
      throw new Error(
        `Role mismatch: this is a ${obj.scopeRole} backup and cannot be imported into a ${expectedRole} profile.`
      );
    }
    const migrated = migrateWorkspaceState(obj.payload);
    return expectedRole === "doctor" ? sanitizeDoctorScopeState(migrated) : migrated;
  }

  // Legacy v1 patient backups are allowed ONLY when importing into a patient/guest profile
  if (expectedRole === "doctor") {
    throw new Error(
      "Role mismatch: legacy v1 patient backups cannot be imported into a Doctor profile."
    );
  }
  return migrateWorkspaceState(parsed);
}
