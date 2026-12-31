import React, { createContext, useCallback, useContext, useEffect, useReducer, useState } from "react";
import { EXTENDED_PLANT_STAPLES } from "../data/extendedFoods";
import { CORE_USDA_FOODS, getDefaultPricesMap } from "../data/usdaFoods";
import { recalculateChartPrices } from "../engines/nutritionEngine";
import { detectRedFlags } from "../engines/redFlagEngine";
import type {
  AccessPermission,
  AssistantMessage,
  CareMessage,
  LocalMessage,
  NutritionChart,
  NutritionPreferences,
  PatientProfile,
  ReviewedReport,
  WorkspaceState,
} from "../types/mark2";
import {
  DEFAULT_GUEST_SCOPE,
  clearPersistedWorkspace,
  createInitialWorkspaceState,
  loadWorkspaceState,
  sanitizeDoctorScopeState,
  saveWorkspaceState,
  type WorkspaceScope,
} from "./persistence";

type Action =
  | { type: "HYDRATE"; state: WorkspaceState }
  | { type: "UPDATE_PROFILE"; patch: Partial<PatientProfile> }
  | { type: "ADD_REPORT"; report: ReviewedReport }
  | { type: "DELETE_REPORT"; reportId: string }
  | { type: "SET_ACTIVE_REPORT"; reportId: string | null }
  | { type: "UPDATE_CLINICIAN_NOTE"; reportId: string; note: string }
  | { type: "UPDATE_NUTRITION_PREFS"; patch: Partial<NutritionPreferences> }
  | { type: "SET_FOOD_PRICE"; foodId: string; priceUsd: number }
  | { type: "RESET_FOOD_PRICES" }
  | { type: "SET_NUTRITION_CHART"; chart: NutritionChart | null }
  | { type: "UPSERT_ACCESS_PERMISSION"; permission: AccessPermission }
  | { type: "REVOKE_ACCESS_PERMISSION"; permissionId: string }
  | { type: "CLEAR_REVOKED_PERMISSIONS" }
  | { type: "ADD_LOCAL_MESSAGE"; message: LocalMessage }
  | { type: "DELETE_LOCAL_MESSAGE"; messageId: string }
  | { type: "SEND_CARE_MESSAGE"; message: CareMessage }
  | { type: "DELETE_CARE_MESSAGE"; messageId: string }
  | { type: "ADD_ASSISTANT_MESSAGE"; message: AssistantMessage }
  | { type: "CLEAR_ASSISTANT_MESSAGES" }
  | { type: "IMPORT_WORKSPACE"; state: WorkspaceState }
  | { type: "RESET_WORKSPACE" };

/**
 * Automatically replaces empty or placeholder display names ("Patient Demo", "Guest User")
 * with the signed-in patient's real full name while preserving custom user-entered names.
 */
export function resolvePatientDisplayName(
  currentDisplayName: string,
  authUserFullName?: string | null
): string {
  const cleanCurrent = (currentDisplayName || "").trim();
  const cleanAuth = (authUserFullName || "").trim();
  if (!cleanAuth) return currentDisplayName;
  if (
    !cleanCurrent ||
    cleanCurrent === "Patient Demo" ||
    cleanCurrent === "Guest User"
  ) {
    return cleanAuth;
  }
  return currentDisplayName;
}

export function workspaceReducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case "HYDRATE":
    case "IMPORT_WORKSPACE":
      return { ...action.state, lastUpdatedIso: new Date().toISOString() };

    case "RESET_WORKSPACE":
      return createInitialWorkspaceState();

    case "UPDATE_PROFILE": {
      const nextProfile = { ...state.profile, ...action.patch };
      // Re-evaluate emergency number strings in existing red flags if region changed
      const reports =
        action.patch.emergencyRegion !== undefined || action.patch.customEmergencyNumber !== undefined
          ? state.reports.map((r) => ({
              ...r,
              redFlags: detectRedFlags(
                r.biomarkers,
                nextProfile.emergencyRegion,
                nextProfile.customEmergencyNumber
              ),
            }))
          : state.reports;

      // Keep nutrition defaults synced when user updates baseline food pref / allergens explicitly
      const nextNutritionPrefs = {
        ...state.nutritionPreferences,
        ...(action.patch.defaultFoodPreference !== undefined
          ? { foodPreference: action.patch.defaultFoodPreference }
          : {}),
        ...(action.patch.defaultExcludedAllergens !== undefined
          ? { excludedAllergens: action.patch.defaultExcludedAllergens }
          : {}),
      };

      return {
        ...state,
        profile: nextProfile,
        reports,
        nutritionPreferences: nextNutritionPrefs,
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "ADD_REPORT": {
      const exists = state.reports.some((r) => r.id === action.report.id);
      const reports = exists
        ? state.reports.map((r) => (r.id === action.report.id ? action.report : r))
        : [...state.reports, action.report];
      return {
        ...state,
        reports,
        activeReportId: action.report.id,
        nutritionPreferences: {
          ...state.nutritionPreferences,
          selectedReportId: action.report.id,
        },
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "DELETE_REPORT": {
      const reports = state.reports.filter((r) => r.id !== action.reportId);
      const nextActive =
        state.activeReportId === action.reportId
          ? reports[reports.length - 1]?.id ?? null
          : state.activeReportId;
      const accessPermissions = state.accessPermissions.map((p) => ({
        ...p,
        grantedReportIds: p.grantedReportIds.filter((id) => id !== action.reportId),
      }));
      return {
        ...state,
        reports,
        activeReportId: nextActive,
        nutritionPreferences: {
          ...state.nutritionPreferences,
          selectedReportId: nextActive,
        },
        accessPermissions,
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "SET_ACTIVE_REPORT":
      return {
        ...state,
        activeReportId: action.reportId,
        nutritionPreferences: {
          ...state.nutritionPreferences,
          selectedReportId: action.reportId,
        },
        lastUpdatedIso: new Date().toISOString(),
      };

    case "UPDATE_CLINICIAN_NOTE":
      return {
        ...state,
        reports: state.reports.map((r) =>
          r.id === action.reportId ? { ...r, clinicianReviewNotes: action.note } : r
        ),
        lastUpdatedIso: new Date().toISOString(),
      };

    case "UPDATE_NUTRITION_PREFS":
      return {
        ...state,
        nutritionPreferences: { ...state.nutritionPreferences, ...action.patch },
        lastUpdatedIso: new Date().toISOString(),
      };

    case "SET_FOOD_PRICE": {
      const nextPrices = {
        ...state.customFoodPrices,
        [action.foodId]: action.priceUsd,
      };
      // Live-recalculate active chart totals without wiping the chart!
      const nextChart = state.activeNutritionChart
        ? recalculateChartPrices(
            state.activeNutritionChart,
            nextPrices,
            state.nutritionPreferences.includeExtendedStaples
          )
        : null;
      return {
        ...state,
        customFoodPrices: nextPrices,
        activeNutritionChart: nextChart,
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "RESET_FOOD_PRICES": {
      const defaults = getDefaultPricesMap([...CORE_USDA_FOODS, ...EXTENDED_PLANT_STAPLES]);
      const nextChart = state.activeNutritionChart
        ? recalculateChartPrices(
            state.activeNutritionChart,
            defaults,
            state.nutritionPreferences.includeExtendedStaples
          )
        : null;
      return {
        ...state,
        customFoodPrices: defaults,
        activeNutritionChart: nextChart,
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "SET_NUTRITION_CHART": {
      const savedNutritionCharts = action.chart
        ? [action.chart, ...state.savedNutritionCharts.filter((c) => c.id !== action.chart!.id)].slice(0, 10)
        : state.savedNutritionCharts;
      return {
        ...state,
        activeNutritionChart: action.chart,
        savedNutritionCharts,
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "UPSERT_ACCESS_PERMISSION": {
      // Replace any existing grant(s) for the same clinician so duplicate active grants never accumulate.
      const remaining = state.accessPermissions.filter(
        (p) => p.clinicianId !== action.permission.clinicianId
      );
      const accessPermissions = [action.permission, ...remaining];
      return {
        ...state,
        accessPermissions,
        lastUpdatedIso: new Date().toISOString(),
      };
    }

    case "REVOKE_ACCESS_PERMISSION":
      return {
        ...state,
        accessPermissions: state.accessPermissions.map((p) =>
          p.id === action.permissionId ? { ...p, status: "revoked" } : p
        ),
        lastUpdatedIso: new Date().toISOString(),
      };

    case "CLEAR_REVOKED_PERMISSIONS":
      return {
        ...state,
        accessPermissions: state.accessPermissions.filter((p) => p.status !== "revoked"),
        lastUpdatedIso: new Date().toISOString(),
      };

    case "ADD_LOCAL_MESSAGE":
      return {
        ...state,
        localMessages: [...state.localMessages, action.message],
        lastUpdatedIso: new Date().toISOString(),
      };

    case "DELETE_LOCAL_MESSAGE":
      return {
        ...state,
        localMessages: state.localMessages.filter((m) => m.id !== action.messageId),
        lastUpdatedIso: new Date().toISOString(),
      };

    case "SEND_CARE_MESSAGE":
      return {
        ...state,
        careMessages: [...(state.careMessages ?? []), action.message],
        lastUpdatedIso: new Date().toISOString(),
      };

    case "DELETE_CARE_MESSAGE":
      return {
        ...state,
        careMessages: (state.careMessages ?? []).filter((m) => m.id !== action.messageId),
        lastUpdatedIso: new Date().toISOString(),
      };

    case "ADD_ASSISTANT_MESSAGE":
      return {
        ...state,
        assistantMessages: [...state.assistantMessages.slice(-49), action.message],
        lastUpdatedIso: new Date().toISOString(),
      };

    case "CLEAR_ASSISTANT_MESSAGES":
      return {
        ...state,
        assistantMessages: [],
        lastUpdatedIso: new Date().toISOString(),
      };

    default:
      return state;
  }
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  scope: WorkspaceScope;
  hydrated: boolean;
  updateProfile: (patch: Partial<PatientProfile>) => void;
  addReport: (report: ReviewedReport) => void;
  deleteReport: (reportId: string) => void;
  setActiveReport: (reportId: string | null) => void;
  updateClinicianNote: (reportId: string, note: string) => void;
  updateNutritionPrefs: (patch: Partial<NutritionPreferences>) => void;
  setFoodPrice: (foodId: string, priceUsd: number) => void;
  resetFoodPrices: () => void;
  setNutritionChart: (chart: NutritionChart | null) => void;
  upsertPermission: (permission: AccessPermission) => void;
  revokePermission: (permissionId: string) => void;
  clearRevokedPermissions: () => void;
  addLocalMessage: (message: LocalMessage) => void;
  deleteLocalMessage: (messageId: string) => void;
  sendCareMessage: (
    grantId: string,
    clinicianId: string,
    senderRole: "patient" | "doctor",
    senderName: string,
    text: string
  ) => void;
  deleteCareMessage: (messageId: string) => void;
  addAssistantMessage: (message: AssistantMessage) => void;
  clearAssistantMessages: () => void;
  importWorkspace: (next: WorkspaceState) => void;
  resetWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{
  scope?: WorkspaceScope;
  children: React.ReactNode;
}> = ({ scope = DEFAULT_GUEST_SCOPE, children }) => {
  const [state, dispatch] = useReducer(workspaceReducer, undefined, createInitialWorkspaceState);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate strictly from this scope's isolated namespace
  useEffect(() => {
    let active = true;
    setHydrated(false);
    loadWorkspaceState(scope).then((loaded) => {
      if (!active) return;
      dispatch({
        type: "HYDRATE",
        state: scope.role === "doctor" ? sanitizeDoctorScopeState(loaded) : loaded,
      });
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [scope.role, scope.uid]);

  // Persist strictly inside this scope's isolated namespace
  useEffect(() => {
    if (!hydrated) return;
    void saveWorkspaceState(state, scope);
  }, [state, hydrated, scope.role, scope.uid]);

  // Sync theme mode onto <html data-theme="...">
  useEffect(() => {
    const mode = state.profile.themeMode;
    const apply = (resolved: "light" | "dark") => {
      document.documentElement.dataset.theme = resolved;
    };
    if (mode === "system" && typeof window !== "undefined" && window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      apply(mq.matches ? "dark" : "light");
      const listener = (e: MediaQueryListEvent) => apply(e.matches ? "dark" : "light");
      mq.addEventListener("change", listener);
      return () => mq.removeEventListener("change", listener);
    }
    apply(mode === "dark" ? "dark" : "light");
  }, [state.profile.themeMode]);

  const updateProfile = useCallback((patch: Partial<PatientProfile>) => dispatch({ type: "UPDATE_PROFILE", patch }), []);
  const addReport = useCallback((report: ReviewedReport) => dispatch({ type: "ADD_REPORT", report }), []);
  const deleteReport = useCallback((reportId: string) => dispatch({ type: "DELETE_REPORT", reportId }), []);
  const setActiveReport = useCallback((reportId: string | null) => dispatch({ type: "SET_ACTIVE_REPORT", reportId }), []);
  const updateClinicianNote = useCallback((reportId: string, note: string) => dispatch({ type: "UPDATE_CLINICIAN_NOTE", reportId, note }), []);
  const updateNutritionPrefs = useCallback((patch: Partial<NutritionPreferences>) => dispatch({ type: "UPDATE_NUTRITION_PREFS", patch }), []);
  const setFoodPrice = useCallback((foodId: string, priceUsd: number) => dispatch({ type: "SET_FOOD_PRICE", foodId, priceUsd }), []);
  const resetFoodPrices = useCallback(() => dispatch({ type: "RESET_FOOD_PRICES" }), []);
  const setNutritionChart = useCallback((chart: NutritionChart | null) => dispatch({ type: "SET_NUTRITION_CHART", chart }), []);
  const upsertPermission = useCallback((permission: AccessPermission) => dispatch({ type: "UPSERT_ACCESS_PERMISSION", permission }), []);
  const revokePermission = useCallback((permissionId: string) => dispatch({ type: "REVOKE_ACCESS_PERMISSION", permissionId }), []);
  const clearRevokedPermissions = useCallback(() => dispatch({ type: "CLEAR_REVOKED_PERMISSIONS" }), []);
  const addLocalMessage = useCallback((message: LocalMessage) => dispatch({ type: "ADD_LOCAL_MESSAGE", message }), []);
  const deleteLocalMessage = useCallback((messageId: string) => dispatch({ type: "DELETE_LOCAL_MESSAGE", messageId }), []);
  const sendCareMessage = useCallback(
    (
      grantId: string,
      clinicianId: string,
      senderRole: "patient" | "doctor",
      senderName: string,
      text: string
    ) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      dispatch({
        type: "SEND_CARE_MESSAGE",
        message: {
          id: `care-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          grantId,
          clinicianId,
          senderRole,
          senderName: senderName.trim() || (senderRole === "doctor" ? "Clinician" : "Patient"),
          text: cleaned,
          createdAt: new Date().toISOString(),
        },
      });
    },
    []
  );
  const deleteCareMessage = useCallback((messageId: string) => dispatch({ type: "DELETE_CARE_MESSAGE", messageId }), []);
  const addAssistantMessage = useCallback((message: AssistantMessage) => dispatch({ type: "ADD_ASSISTANT_MESSAGE", message }), []);
  const clearAssistantMessages = useCallback(() => dispatch({ type: "CLEAR_ASSISTANT_MESSAGES" }), []);
  const importWorkspace = useCallback((next: WorkspaceState) => dispatch({ type: "IMPORT_WORKSPACE", state: next }), []);
  const resetWorkspace = useCallback(async () => {
    await clearPersistedWorkspace(scope);
    dispatch({ type: "RESET_WORKSPACE" });
  }, [scope.role, scope.uid]);

  return (
    <WorkspaceContext.Provider
      value={{
        state,
        scope,
        hydrated,
        updateProfile,
        addReport,
        deleteReport,
        setActiveReport,
        updateClinicianNote,
        updateNutritionPrefs,
        setFoodPrice,
        resetFoodPrices,
        setNutritionChart,
        upsertPermission,
        revokePermission,
        clearRevokedPermissions,
        addLocalMessage,
        deleteLocalMessage,
        sendCareMessage,
        deleteCareMessage,
        addAssistantMessage,
        clearAssistantMessages,
        importWorkspace,
        resetWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
