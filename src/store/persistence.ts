import { CORE_USDA_FOODS, getDefaultPricesMap } from "../data/usdaFoods";
import { detectRedFlags } from "../engines/redFlagEngine";
import type { WorkspaceState } from "../types/mark2";

export const WORKSPACE_SCHEMA_VERSION = 2;
const DB_NAME = "mark2-care-workspace";
const DB_STORE = "state";
const DB_KEY = "workspace_v1";
const LS_KEY = "mark2_care_workspace_v1";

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
    data.profile && typeof data.profile === "object" ? data.profile : ({} as Partial<WorkspaceState["profile"]>);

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

export async function loadWorkspaceState(): Promise<WorkspaceState> {
  let idbData: WorkspaceState | null = null;
  let lsData: WorkspaceState | null = null;

  // 1. Read IndexedDB
  const db = await openDb();
  if (db) {
    try {
      const stored = await new Promise<unknown>((resolve) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const req = tx.objectStore(DB_STORE).get(DB_KEY);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
      if (stored) idbData = migrateWorkspaceState(stored);
    } catch {
      // fall through to localStorage
    }
    db.close();
  }

  // 2. Read localStorage fallback/mirror
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(LS_KEY);
      if (raw) lsData = migrateWorkspaceState(JSON.parse(raw));
    } catch {
      // ignore corrupted entry
    }
  }

  // Pick whichever valid snapshot is newer (and never let an empty store erase saved reports)
  if (idbData && lsData) {
    if (idbData.reports.length === 0 && lsData.reports.length > 0) return lsData;
    if (lsData.reports.length === 0 && idbData.reports.length > 0) return idbData;
    const idbTime = Date.parse(idbData.lastUpdatedIso || "") || 0;
    const lsTime = Date.parse(lsData.lastUpdatedIso || "") || 0;
    return lsTime > idbTime ? lsData : idbData;
  }
  if (idbData) return idbData;
  if (lsData) return lsData;
  return createInitialWorkspaceState();
}

export async function saveWorkspaceState(state: WorkspaceState): Promise<void> {
  const payload: WorkspaceState = {
    ...state,
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    lastUpdatedIso: new Date().toISOString(),
  };

  // Always mirror synchronously to localStorage as fallback
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LS_KEY, JSON.stringify(payload));
    } catch {
      // quota or privacy mode
    }
  }

  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(payload, DB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function clearPersistedWorkspace(): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(LS_KEY);
    } catch {
      // ignore
    }
  }
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export function validateImportedWorkspaceJson(text: string): WorkspaceState {
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid workspace JSON file: expected an object at root.");
  }
  return migrateWorkspaceState(parsed);
}
