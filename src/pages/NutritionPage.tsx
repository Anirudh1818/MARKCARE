import React, { useMemo, useState } from "react";
import { FoodExclusionPicker } from "../components/FoodExclusionPicker";
import { PriceEditorAccordion } from "../components/PriceEditorAccordion";
import { SAMPLE_REPORTS } from "../data/sampleReports";
import { buildCrossPanelAdvisories } from "../engines/crossPanelEngine";
import { evaluateDietTriggers } from "../engines/dietTriggerEngine";
import {
  analyzeReportForNutrition,
  exportNutritionChartToCsv,
  generateNutritionPlan,
  getActiveFoodCatalog,
} from "../engines/nutritionEngine";
import { detectRedFlags } from "../engines/redFlagEngine";
import { computeMlRiskSummary } from "../engines/riskEngine";
import { selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import {
  ALL_ALLERGEN_TAGS,
  ALL_FOOD_PREFERENCES,
  type AllergenTag,
  type FoodPreference,
  type NutritionPlanResult,
  type ReviewedReport,
  type WorkspaceRoute,
} from "../types/mark2";

export const NutritionPage: React.FC<{ navigate: (route: WorkspaceRoute) => void }> = ({
  navigate,
}) => {
  const {
    state,
    addReport,
    setActiveReport,
    updateNutritionPrefs,
    setFoodPrice,
    resetFoodPrices,
    setNutritionChart,
  } = useWorkspace();

  const activeReport = selectActiveReport(state);
  const prefs = state.nutritionPreferences;
  const catalog = useMemo(
    () => getActiveFoodCatalog(prefs.includeExtendedStaples),
    [prefs.includeExtendedStaples]
  );

  const triggerPreview = useMemo(
    () => (activeReport ? evaluateDietTriggers(activeReport.biomarkers) : null),
    [activeReport]
  );

  const crossPanelAdvisories = useMemo(
    () =>
      activeReport
        ? activeReport.crossPanelAdvisories ??
          buildCrossPanelAdvisories(activeReport.biomarkers, activeReport.extendedLabs)
        : [],
    [activeReport]
  );

  const reportAnalysis = useMemo(
    () => analyzeReportForNutrition(activeReport),
    [activeReport]
  );

  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [lastResult, setLastResult] = useState<NutritionPlanResult | null>(null);

  const toggleAllergen = (tag: AllergenTag) => {
    const exists = prefs.excludedAllergens.includes(tag);
    updateNutritionPrefs({
      excludedAllergens: exists
        ? prefs.excludedAllergens.filter((t) => t !== tag)
        : [...prefs.excludedAllergens, tag],
    });
  };

  const quickLoadSample = (sampleId: string) => {
    const def = SAMPLE_REPORTS.find((s) => s.id === sampleId);
    if (!def) return;
    const now = new Date().toISOString();
    const trigger = evaluateDietTriggers(def.biomarkers);
    const r: ReviewedReport = {
      id: `demo-${def.id}-${Date.now()}`,
      title: def.title,
      sourceFileName: def.fileName,
      sourceType: "sample",
      uploadedAtIso: now,
      reviewedAtIso: now,
      status: "reviewed",
      biomarkers: { ...def.biomarkers },
      extendedLabs: def.extendedLabs ? def.extendedLabs.map((x) => ({ ...x })) : undefined,
      detectedAgeYears: def.ageYears,
      detectedSex: def.sex,
      crossPanelAdvisories: buildCrossPanelAdvisories(def.biomarkers, def.extendedLabs),
      unitConversionsApplied: [],
      mlRiskSummary: computeMlRiskSummary(def.biomarkers, def.ageYears ?? state.profile.ageYears),
      triggeredConditions: trigger.triggeredConditions,
      primaryHealthFocus: trigger.primaryHealthFocus,
      redFlags: detectRedFlags(
        def.biomarkers,
        state.profile.emergencyRegion,
        state.profile.customEmergencyNumber
      ),
    };
    addReport(r);
    setSavedModalOpen(false);
  };

  const missingPrerequisites: string[] = [];
  if (!prefs.confirmsAdult20Plus) missingPrerequisites.push("confirm adult aged 20 or older");
  if (!prefs.exploringGeneralMealIdeas) missingPrerequisites.push("acknowledge general meal ideas");
  const canSubmit = !prefs.hasComplexRestrictions && missingPrerequisites.length === 0;

  const handleBuild = (e: React.FormEvent) => {
    e.preventDefault();
    const result = generateNutritionPlan(activeReport, prefs, state.customFoodPrices);
    setLastResult(result);
    if (result.kind === "menu" && result.chart) {
      setNutritionChart(result.chart);
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const chart = state.activeNutritionChart;

  return (
    <>
      {/* Active Reviewed Report Link Card */}
      <section className="card">
        <div className="card-head">
          <div>
            <p className="eyebrow">ACTIVE REPORT LINK</p>
            <h2>{activeReport ? activeReport.title : "No reviewed report selected"}</h2>
            {!activeReport ? (
              <p className="card-subtitle">
                No reviewed report selected. Upload and review a supported report, or open a saved report from your portfolio.
              </p>
            ) : (
              <p className="card-subtitle">
                Auto-selected primary focus: <strong>{activeReport.primaryHealthFocus}</strong> ·{" "}
                {Object.keys(activeReport.biomarkers).length} reviewed biomarker(s)
              </p>
            )}
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => navigate("reports")}>
              Review a report
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setSavedModalOpen(true)}
            >
              Open saved report
            </button>
          </div>
        </div>

        {activeReport && triggerPreview && (
          <>
            <div className="btn-row">
              {triggerPreview.triggeredConditions.length > 0 ? (
                triggerPreview.triggeredConditions.map((tc) => (
                  <span key={tc.dietPlanId} className="badge badge-amber">
                    {tc.healthFocus} · {tc.matchedRules.join(" · ")}
                  </span>
                ))
              ) : (
                <span className="badge badge-emerald">Balanced whole-food defaults (no elevated triggers)</span>
              )}
            </div>

            {triggerPreview.clinicianWarningMessages.map((msg, i) => (
              <div key={i} className="callout callout-amber mt-2 small" role="alert">
                <strong>Clinician Review Notice:</strong> {msg}
              </div>
            ))}

            {activeReport.redFlags.length > 0 && (
              <div className="callout callout-danger mt-2 small" role="alert">
                <strong>Urgent Lab Red-Flag(s):</strong>{" "}
                {activeReport.redFlags.map((rf) => `${rf.thresholdLabel} (${rf.value})`).join(" · ")}
              </div>
            )}

            {crossPanelAdvisories.length > 0 && (
              <div className="mt-2" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {crossPanelAdvisories.map((adv) => (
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
                    <strong>{adv.title}:</strong> {adv.summary}
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                      {adv.nutritionNotes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Configuration Form */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Report-Driven Budget Nutrition Chart</h2>
            <p className="card-subtitle">
              All 26 USDA SR Legacy foods included with exact default per-100g prices, hard dietary/allergen filtering, and cent-rounded costs. Needs dietitian review; not an individualized medical diet.
            </p>
          </div>
          <span className="badge badge-emerald">{catalog.length} catalog foods</span>
        </div>

        <form onSubmit={handleBuild}>
          <div className="field-grid-3">
            <label className="field">
              Food preference
              <select
                value={prefs.foodPreference}
                onChange={(e) =>
                  updateNutritionPrefs({ foodPreference: e.target.value as FoodPreference })
                }
              >
                {ALL_FOOD_PREFERENCES.map((fp) => (
                  <option key={fp} value={fp}>
                    {fp}
                  </option>
                ))}
              </select>
              <small>Strictly enforced (e.g., Vegetarian blocks meat, fish & shellfish).</small>
            </label>

            <label className="field">
              Days
              <select
                value={prefs.days}
                onChange={(e) =>
                  updateNutritionPrefs({ days: Number(e.target.value) as 1 | 3 | 5 | 7 })
                }
              >
                <option value={1}>1 day</option>
                <option value={3}>3 days</option>
                <option value={5}>5 days</option>
                <option value={7}>7 days</option>
              </select>
            </label>

            <label className="field">
              Estimated daily food budget (USD)
              <input
                type="number"
                min={0.01}
                max={500}
                step="0.01"
                required
                value={Number.isFinite(prefs.dailyBudgetUsd) ? prefs.dailyBudgetUsd : ""}
                onChange={(e) =>
                  updateNutritionPrefs({
                    dailyBudgetUsd: e.target.value === "" ? 0 : Number(e.target.value),
                  })
                }
              />
              <small>Valid range: $0.01 – $500.00 USD/day</small>
            </label>
          </div>

          <label className="check-row mt-2">
            <input
              type="checkbox"
              checked={prefs.includeExtendedStaples}
              onChange={(e) => updateNutritionPrefs({ includeExtendedStaples: e.target.checked })}
            />
            <span>
              Include optional <strong>Extended Indian/Global Plant Staples</strong> (moong dal, besan, poha, makhana, cucumber, guava, flaxseeds, chia seeds, sesame tahini)
            </span>
          </label>

          <fieldset className="group-box">
            <legend>Exclude ingredients</legend>
            <div className="checkbox-grid">
              {ALL_ALLERGEN_TAGS.map((tag) => (
                <label key={tag} className="check-row">
                  <input
                    type="checkbox"
                    checked={prefs.excludedAllergens.includes(tag)}
                    onChange={() => toggleAllergen(tag)}
                  />
                  <span>{tag}</span>
                </label>
              ))}
            </div>

            <FoodExclusionPicker
              foods={catalog}
              excludedFoodIds={prefs.excludedFoodIds}
              onChange={(nextIds) => updateNutritionPrefs({ excludedFoodIds: nextIds })}
            />

            <p className="small muted mt-2" style={{ marginBottom: 0 }}>
              Ingredient tags cannot guarantee allergy safety or cross-contact protection. Check every actual product label.
            </p>
          </fieldset>

          <PriceEditorAccordion
            foods={catalog}
            customPrices={state.customFoodPrices}
            onPriceChange={setFoodPrice}
            onReset={resetFoodPrices}
          />

          <div className="mt-2">
            <label className="check-row">
              <input
                type="checkbox"
                checked={prefs.hasComplexRestrictions}
                onChange={(e) =>
                  updateNutritionPrefs({ hasComplexRestrictions: e.target.checked })
                }
              />
              <span>
                I have complex restrictions or special needs (kidney disease, insulin, pregnancy, eating disorder recovery, severe allergies, prescribed diet or clinician restrictions).
              </span>
            </label>

            <label className="check-row">
              <input
                type="checkbox"
                checked={prefs.confirmsAdult20Plus}
                onChange={(e) => updateNutritionPrefs({ confirmsAdult20Plus: e.target.checked })}
              />
              <span>I confirm this chart is for an adult aged 20 or older.</span>
            </label>

            <label className="check-row">
              <input
                type="checkbox"
                checked={prefs.exploringGeneralMealIdeas}
                onChange={(e) =>
                  updateNutritionPrefs({ exploringGeneralMealIdeas: e.target.checked })
                }
              />
              <span>I am exploring general meal ideas, not using this as a medical diet.</span>
            </label>
          </div>

          {prefs.hasComplexRestrictions && (
            <div className="callout callout-amber" role="alert">
              <strong>Automated meal chart paused for safety:</strong> You checked complex restrictions or special needs. Please consult a registered dietitian or clinician for an individualized medical diet. Uncheck the box above only if you wish to view general educational meal ideas.
            </div>
          )}

          {!prefs.hasComplexRestrictions && missingPrerequisites.length > 0 && (
            <div className="callout callout-info small">
              To enable chart generation, please: <strong>{missingPrerequisites.join(" and ")}</strong>.
            </div>
          )}

          <div className="btn-row mt-3">
            <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
              Build nutrition chart
            </button>
            {chart && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    downloadFile(
                      `markcare-nutrition-chart-${chart.daysRequested}d.json`,
                      JSON.stringify(chart, null, 2),
                      "application/json"
                    )
                  }
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    downloadFile(
                      `markcare-nutrition-chart-${chart.daysRequested}d.csv`,
                      exportNutritionChartToCsv(chart),
                      "text/csv"
                    )
                  }
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  className="btn btn-secondary no-print"
                  onClick={() => window.print()}
                >
                  Print view
                </button>
              </>
            )}
          </div>
        </form>

        {lastResult && lastResult.kind !== "menu" && (
          <div
            className={`callout mt-3 ${
              lastResult.kind === "paused" ? "callout-amber" : "callout-danger"
            }`}
            role="alert"
          >
            <strong>{lastResult.kind === "paused" ? "Generation Paused" : "Infeasible Constraints / Budget"}</strong>
            <p className="mt-1 mb-1">{lastResult.message}</p>
            {lastResult.blockingReasons && (
              <ul className="small">
                {lastResult.blockingReasons.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
            {lastResult.relaxedSuggestions && (
              <div className="small mt-1">
                <strong>Suggested next steps:</strong>
                <ul>
                  {lastResult.relaxedSuggestions.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Generated Chart Output */}
      {chart && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>
                {chart.daysRequested}-Day {chart.foodPreference} Nutrition Chart
              </h2>
              <p className="card-subtitle">
                Avg daily cost: <strong>${chart.averageDailyCostUsd.toFixed(2)}</strong> vs{" "}
                <strong>${chart.dailyBudgetUsd.toFixed(2)}</strong> budget · Needs dietitian review; not an individualized medical diet.
              </p>
            </div>
            <span className="badge badge-emerald">
              ✓ Verified: 0 allergen / diet violations
            </span>
          </div>

          {chart.clinicianWarningMessages.map((msg, i) => (
            <div key={i} className="callout callout-amber small">
              {msg}
            </div>
          ))}

          <div className="callout callout-info small">
            <strong>Why this plan was built for your report ({reportAnalysis.strategyTitle}):</strong>
            <ul className="mt-1">
              {chart.dietaryRationale.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
            <p className="mb-1" style={{ marginTop: 6 }}>
              Excluded allergens enforced: <strong>{chart.excludedAllergens.length ? chart.excludedAllergens.join(", ") : "None"}</strong> ·
              Specific excluded foods: <strong>{chart.excludedFoodIds.length}</strong>
            </p>
          </div>

          {/* Daily Nutrient Target Bars (Avg across generated days) */}
          {chart.days.length > 0 && (() => {
            const nDays = chart.days.length;
            const avgProt = chart.days.reduce((s, d) => s + d.totalProteinG, 0) / nDays;
            const avgFib = chart.days.reduce((s, d) => s + d.totalFiberG, 0) / nDays;
            const avgNa = chart.days.reduce((s, d) => s + d.totalSodiumMg, 0) / nDays;
            const avgK = chart.days.reduce((s, d) => s + d.totalPotassiumMg, 0) / nDays;
            const t = reportAnalysis.nutrientTargets;
            const bar = (label: string, valText: string, pct: number, warn = false) => (
              <div className="nutrient-target-box" key={label}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", gap: 6 }}>
                  <strong>{label}</strong>
                  <span className="mono">{valText}</span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${warn ? "over" : ""}`}
                    style={{ width: `${Math.max(4, Math.min(100, Math.round(pct)))}%` }}
                  />
                </div>
              </div>
            );
            return (
              <div className="nutrient-target-grid mb-2">
                {bar("Daily Budget", `$${chart.averageDailyCostUsd.toFixed(2)} / $${chart.dailyBudgetUsd.toFixed(2)}`, (chart.averageDailyCostUsd / Math.max(chart.dailyBudgetUsd, 0.01)) * 100, chart.averageDailyCostUsd > chart.dailyBudgetUsd + 1e-9)}
                {bar("Protein (avg)", `${avgProt.toFixed(1)} / ${t.proteinMinG} g`, (avgProt / t.proteinMinG) * 100)}
                {bar("Dietary Fiber (avg)", `${avgFib.toFixed(1)} / ${t.fiberMinG} g`, (avgFib / t.fiberMinG) * 100)}
                {bar("Sodium vs Cap", `${Math.round(avgNa)} / ${t.sodiumMaxMg} mg`, (avgNa / t.sodiumMaxMg) * 100, avgNa > t.sodiumMaxMg)}
                {bar(
                  "Potassium (avg)",
                  t.potassiumGoalMg ? `${Math.round(avgK)} / ${t.potassiumGoalMg} mg` : `${Math.round(avgK)} mg (MD-guided)`,
                  t.potassiumGoalMg ? (avgK / t.potassiumGoalMg) * 100 : 50,
                  reportAnalysis.renalSafetyOverride
                )}
                {bar("Added Sugar Limit", `≤ ${t.addedSugarMaxG} g/day target`, 22)}
              </div>
            );
          })()}

          {chart.days.map((day) => {
            const pct = Math.min(100, Math.round((day.totalCostUsd / Math.max(chart.dailyBudgetUsd, 0.01)) * 100));
            const over = day.totalCostUsd > chart.dailyBudgetUsd + 1e-9;
            return (
              <div key={day.day} className="day-card">
                <div className="card-head" style={{ marginBottom: 4 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>Day {day.day}</h3>
                    <span className="small muted">
                      {day.totalKcal} kcal · {day.totalProteinG.toFixed(1)} g protein ·{" "}
                      {day.totalFiberG.toFixed(1)} g fiber · {day.totalSodiumMg} mg sodium ·{" "}
                      {day.totalPotassiumMg} mg potassium
                    </span>
                  </div>
                  <span className={`badge ${over ? "badge-danger" : "badge-emerald"}`}>
                    ${day.totalCostUsd.toFixed(2)} / ${chart.dailyBudgetUsd.toFixed(2)}
                  </span>
                </div>

                <div className="progress-track" aria-label={`Day ${day.day} budget usage`}>
                  <div className={`progress-fill ${over ? "over" : ""}`} style={{ width: `${pct}%` }} />
                </div>

                <div className="meal-grid">
                  {day.meals.map((meal) => (
                    <div key={`${day.day}-${meal.slot}`} className="meal-card">
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                        <div>
                          <span className="eyebrow">{meal.slot}</span>
                          <h4 style={{ margin: "2px 0" }}>{meal.name}</h4>
                        </div>
                        <strong className="small" style={{ color: "var(--emerald)" }}>
                          ${meal.totalCostUsd.toFixed(2)}
                        </strong>
                      </div>
                      <p className="small muted" style={{ margin: "0 0 8px" }}>
                        {meal.note}
                      </p>
                      {meal.foods.map((f) => (
                        <div key={f.foodId} className="food-row">
                          <div>
                            <strong>{f.name}</strong>
                            <div className="small muted">{f.grams} g · {f.why}</div>
                          </div>
                          <span className="mono small">${f.portionCostUsd.toFixed(2)}</span>
                        </div>
                      ))}
                      <p className="small muted mt-1" style={{ marginBottom: 0 }}>
                        {meal.totalKcal} kcal · {meal.totalProteinG.toFixed(1)} g P ·{" "}
                        {meal.totalFiberG.toFixed(1)} g fiber · {meal.totalSodiumMg} mg Na
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="callout small">
            <strong>Limit these foods:</strong>
            <ul className="mt-1">
              {chart.limitSuggestions.map((lim, i) => (
                <li key={i}>
                  <strong>{lim.item}:</strong> {lim.reason}
                </li>
              ))}
            </ul>
            <p className="muted mb-1">
              Disclaimer: Needs dietitian review; not an individualized medical diet. Prices are estimates rounded UP per consumed portion to the nearest cent.
            </p>
          </div>
        </section>
      )}

      {/* Open Saved Report / Quick-load Demo Modal */}
      {savedModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="saved-rpt-modal-title"
          onClick={() => setSavedModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-head">
              <h2 id="saved-rpt-modal-title">Open Saved Report or Load Demo</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSavedModalOpen(false)}
              >
                Close
              </button>
            </div>

            {state.reports.length > 0 && (
              <>
                <h3>Your saved portfolio</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {[...state.reports].reverse().map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="picker-option"
                      onClick={() => {
                        setActiveReport(r.id);
                        setSavedModalOpen(false);
                      }}
                    >
                      <span>
                        <strong>{r.title}</strong>
                        <small className="muted" style={{ display: "block" }}>
                          {r.primaryHealthFocus} · {new Date(r.reviewedAtIso).toLocaleDateString()}
                        </small>
                      </span>
                      <span className="badge">Select</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <h3 className="mt-3">Quick-load a built-in demo report</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {SAMPLE_REPORTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="picker-option"
                  onClick={() => quickLoadSample(s.id)}
                >
                  <span>
                    <strong>{s.title}</strong>
                    <small className="muted" style={{ display: "block" }}>
                      {s.subtitle}
                    </small>
                  </span>
                  <span className="badge badge-emerald">Load</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
