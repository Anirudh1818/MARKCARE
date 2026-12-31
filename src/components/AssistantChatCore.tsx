import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadRegistrySnapshotListings, PROTOTYPE_CLINICIANS } from "../data/clinicianDirectory";
import {
  buildProactiveGreeting,
  getContextAwarePrompts,
  routeFromTarget,
  type AgentMemory,
} from "../engines/assistantEngine";
import { generateHybridAssistantReply } from "../engines/hybridAiClient";
import { buildPrintableReportData, type PrintableReportData } from "../engines/reportExport";
import type { SpecialistRecommendation } from "../engines/reportExplanationEngine";
import { selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type {
  AssistantActionButton,
  AssistantMessage,
  ClinicianListing,
  NutritionChart,
  WorkspaceRoute,
} from "../types/mark2";

/** Safe React inline Markdown renderer (NO dangerouslySetInnerHTML). Handles **bold** & *italic*. */
function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) tokens.push(text.slice(last, match.index));
    const seg = match[0];
    if (seg.startsWith("**") && seg.endsWith("**")) {
      tokens.push(<strong key={idx++}>{seg.slice(2, -2)}</strong>);
    } else if (seg.startsWith("*") && seg.endsWith("*")) {
      tokens.push(<em key={idx++}>{seg.slice(1, -1)}</em>);
    }
    last = regex.lastIndex;
  }
  if (last < text.length) tokens.push(text.slice(last));
  return tokens;
}

/** Safe React block Markdown renderer: ### headings, bullets, numbered lists, paragraphs. */
export const SafeMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listKind: "ul" | "ol" | null = null;

  const flushList = (keyIdx: number) => {
    if (!listKind || listItems.length === 0) return;
    if (listKind === "ul") {
      blocks.push(
        <ul key={`ul-${keyIdx}`} className="agent-md-list">
          {listItems.map((it, i) => (
            <li key={i}>{renderInlineFormatting(it)}</li>
          ))}
        </ul>
      );
    } else {
      blocks.push(
        <ol key={`ol-${keyIdx}`} className="agent-md-list">
          {listItems.map((it, i) => (
            <li key={i}>{renderInlineFormatting(it)}</li>
          ))}
        </ol>
      );
    }
    listItems = [];
    listKind = null;
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(i);
      return;
    }
    if (line.startsWith("### ")) {
      flushList(i);
      blocks.push(
        <h4 key={`h-${i}`} className="agent-md-heading">
          {renderInlineFormatting(line.slice(4))}
        </h4>
      );
      return;
    }
    if (/^[•\-*]\s+/.test(line)) {
      if (listKind !== "ul") flushList(i);
      listKind = "ul";
      listItems.push(line.replace(/^[•\-*]\s+/, ""));
      return;
    }
    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listKind !== "ol") flushList(i);
      listKind = "ol";
      listItems.push(olMatch[1]);
      return;
    }
    flushList(i);
    blocks.push(
      <p key={`p-${i}`} className="agent-md-p">
        {renderInlineFormatting(line)}
      </p>
    );
  });
  flushList(lines.length);

  return <div className="agent-md-body">{blocks}</div>;
};

interface Props {
  navigate: (route: WorkspaceRoute) => void;
  compact?: boolean;
  onNavigateAway?: () => void;
  onOpenDoctorsPreset?: (rec: SpecialistRecommendation) => void;
}

export const AssistantChatCore: React.FC<Props> = ({
  navigate,
  compact = false,
  onNavigateAway,
  onOpenDoctorsPreset,
}) => {
  const {
    state,
    addAssistantMessage,
    clearAssistantMessages,
    setNutritionChart,
    updateProfile,
  } = useWorkspace();

  const activeReport = selectActiveReport(state);
  const activeChart = state.activeNutritionChart;
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [memory, setMemory] = useState<AgentMemory>({});
  const [clinicians, setClinicians] = useState<ClinicianListing[]>(PROTOTYPE_CLINICIANS);
  const [printChart, setPrintChart] = useState<NutritionChart | null>(null);
  const [printReportData, setPrintReportData] = useState<PrintableReportData | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastSyncedReportIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    void loadRegistrySnapshotListings().then((snap) => {
      if (snap.length > 0) setClinicians([...PROTOTYPE_CLINICIANS, ...snap]);
    });
  }, []);

  // Proactive greeting synced strictly to activeReport?.id (never stale report citations)
  const greeting = useMemo(
    () => buildProactiveGreeting(activeReport, activeChart),
    [activeReport?.id, activeReport?.title, activeChart?.id]
  );

  // When user switches/uploads a new report, clear old report-specific memory & scroll greeting cleanly
  useEffect(() => {
    if (lastSyncedReportIdRef.current !== activeReport?.id) {
      lastSyncedReportIdRef.current = activeReport?.id;
      setMemory({});
    }
  }, [activeReport?.id]);

  const prompts = useMemo(
    () => getContextAwarePrompts(activeReport, activeChart),
    [activeReport?.id, activeReport?.title, activeChart?.id]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.assistantMessages.length, typing, greeting.id]);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove("printing-assistant-diet");
      document.body.classList.remove("printing-assistant-report");
      setPrintChart(null);
      setPrintReportData(null);
    };
    window.addEventListener("afterprint", cleanup);
    return () => window.removeEventListener("afterprint", cleanup);
  }, []);

  const triggerDietChartPdf = (chartToPrint: NutritionChart) => {
    setPrintReportData(null);
    setPrintChart(chartToPrint);
    document.body.classList.remove("printing-assistant-report");
    document.body.classList.add("printing-assistant-diet");
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove("printing-assistant-diet");
      }, 450);
    }, 150);
  };

  const triggerReportPdf = () => {
    if (!activeReport) return;
    setPrintChart(null);
    setPrintReportData(buildPrintableReportData(activeReport));
    document.body.classList.remove("printing-assistant-diet");
    document.body.classList.add("printing-assistant-report");
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove("printing-assistant-report");
      }, 450);
    }, 150);
  };

  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || typing) return;
    const historySnapshot = [...state.assistantMessages];
    addAssistantMessage({
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      role: "user",
      content: trimmed,
      citations: [],
      createdAtIso: new Date().toISOString(),
    });
    setInput("");
    setTyping(true);

    try {
      const result = await generateHybridAssistantReply(
        trimmed,
        {
          activeReport,
          activeChart,
          emergencyRegion: state.profile.emergencyRegion,
          customEmergencyNumber: state.profile.customEmergencyNumber,
          profile: state.profile,
          customFoodPrices: state.customFoodPrices,
          availableClinicians: clinicians,
          memory,
        },
        historySnapshot
      );
      setMemory(result.nextMemory);
      if (result.generatedChart) {
        setNutritionChart(result.generatedChart);
      }
      addAssistantMessage(result.message);
    } finally {
      setTyping(false);
    }
  };

  const handleAction = (btn: AssistantActionButton) => {
    if (btn.kind === "download_report_pdf") {
      triggerReportPdf();
      return;
    }
    if (btn.kind === "download_diet_pdf") {
      if (activeChart) triggerDietChartPdf(activeChart);
      return;
    }
    if (btn.kind === "toggle_theme") {
      const next = state.profile.themeMode === "dark" ? "light" : "dark";
      updateProfile({ themeMode: next });
      return;
    }
    if (btn.kind === "open_doctors") {
      if (onOpenDoctorsPreset && btn.payload?.specialty) {
        onOpenDoctorsPreset({
          specialty: btn.payload.specialty,
          careFocus: "All",
          reason: `Matched from MarkCare Agent${btn.payload.location ? ` near ${btn.payload.location}` : ""}.`,
        });
      }
      navigate("doctors");
      onNavigateAway?.();
      return;
    }
    if (btn.kind === "navigate") {
      navigate(routeFromTarget(btn.target));
      onNavigateAway?.();
    }
  };

  const renderMessage = (msg: AssistantMessage, isGreeting = false) => (
    <article
      key={msg.id}
      className={`bubble ${
        msg.role === "user"
          ? "user"
          : msg.isEmergency || msg.kind === "urgent"
          ? "urgent"
          : msg.kind === "safety_refusal"
          ? "refusal"
          : isGreeting
          ? "greeting"
          : ""
      }`}
    >
      <strong className="small" style={{ display: "block", marginBottom: 4 }}>
        {msg.role === "user" ? "You" : "✨ MarkCare Agent"}
      </strong>
      {msg.role === "user" ? <div>{msg.content}</div> : <SafeMarkdown text={msg.content} />}

      {msg.dietPlanPreview && (
        <div className="agent-preview-card mt-2">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <strong>{msg.dietPlanPreview.title}</strong>
            <span className="badge badge-emerald">0 violations ✓</span>
          </div>
          <div className="agent-preview-stats">
            <span><strong>{msg.dietPlanPreview.dailyCost}</strong> ({msg.dietPlanPreview.totalCost})</span>
            <span>Fiber ~{msg.dietPlanPreview.avgFiberG} g/d</span>
            <span>Protein ~{msg.dietPlanPreview.avgProteinG} g/d</span>
            <span>Sodium ~{msg.dietPlanPreview.avgSodiumMg} mg/d</span>
          </div>
          {msg.dietPlanPreview.allergensExcluded.length > 0 && (
            <div className="small muted">
              Excluded allergens: {msg.dietPlanPreview.allergensExcluded.join(", ")}
            </div>
          )}
          <div className="agent-sample-days">
            {msg.dietPlanPreview.sampleDays.map((sd) => (
              <div key={sd.day} className="small">
                <strong>Day {sd.day}:</strong> {sd.meals.join(" · ")}
              </div>
            ))}
          </div>
        </div>
      )}

      {msg.doctorCards && msg.doctorCards.length > 0 && (
        <div className="agent-doc-grid mt-2">
          {msg.doctorCards.map((d, i) => (
            <div key={i} className="agent-doc-card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                <strong>{d.name}</strong>
                {d.telehealth && <span className="badge badge-emerald">Telehealth</span>}
              </div>
              <div className="small" style={{ color: "var(--primary-text)", fontWeight: 700 }}>{d.specialty}</div>
              <div className="small muted">{d.cityState || "Nationwide / Virtual"}</div>
            </div>
          ))}
        </div>
      )}

      {msg.citations.length > 0 && (
        <div className="citation-row">
          {msg.citations.map((c, i) =>
            c.url ? (
              <a
                key={i}
                className="badge"
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                [{c.label}] ↗
              </a>
            ) : (
              <span key={i} className="badge badge-neutral">
                [{c.label}]
              </span>
            )
          )}
        </div>
      )}

      {msg.actionButtons && msg.actionButtons.length > 0 && (
        <div className="btn-row mt-2">
          {msg.actionButtons.map((btn, i) => (
            <button
              key={i}
              type="button"
              className={`btn btn-sm ${
                btn.kind === "download_diet_pdf" || btn.kind === "download_report_pdf"
                  ? "btn-primary"
                  : "btn-secondary"
              }`}
              onClick={() => handleAction(btn)}
            >
              {btn.label}
            </button>
          ))}
        </div>
      )}

      {!msg.actionButtons?.length && msg.suggestedActions && msg.suggestedActions.length > 0 && (
        <div className="btn-row mt-1">
          {msg.suggestedActions.map((act) => (
            <button
              key={act.label}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                navigate(act.route);
                onNavigateAway?.();
              }}
            >
              {act.label}
            </button>
          ))}
        </div>
      )}
    </article>
  );

  return (
    <div className={`assistant-core${compact ? " is-compact" : ""}`}>
      {/* Isolated printable Report PDF portaled to document.body */}
      {printReportData &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="print-only-assistant-report" aria-hidden="true">
            <div style={{ borderBottom: "2px solid #1e293b", paddingBottom: 10, marginBottom: 14 }}>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#475569" }}>
                MarkCare — Clinical Biomarker Report Summary
              </div>
              <h1 style={{ margin: "4px 0", fontSize: 22, color: "#0f172a" }}>{printReportData.title}</h1>
              <div style={{ fontSize: 12, color: "#334155" }}>
                <strong>{printReportData.explanation.reportTypeLabel}</strong> · Focus: {printReportData.focusLabel} · Reviewed {new Date(printReportData.reviewedAtIso).toLocaleString()}
              </div>
            </div>
            <p style={{ fontSize: 12, lineHeight: 1.5, margin: "0 0 12px" }}>{printReportData.explanation.executiveOverview}</p>
            {printReportData.sections.map((section) => (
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
            {printReportData.explanation.highRiskDeepAnalysis && (
              <div style={{ marginTop: 12, padding: "8px 10px", border: "1px solid #d97706", background: "#fffbeb" }}>
                <h3 style={{ fontSize: 13, margin: "0 0 6px" }}>High-Risk &amp; Flagged Marker Deep Analysis</h3>
                <ul style={{ fontSize: 11.5, lineHeight: 1.5, margin: "0 0 6px", paddingLeft: 18 }}>
                  {printReportData.explanation.highRiskDeepAnalysis.correlations.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
                <ol style={{ fontSize: 11.5, lineHeight: 1.5, margin: 0, paddingLeft: 18 }}>
                  {printReportData.explanation.highRiskDeepAnalysis.priorityRoadmap.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            <div style={{ marginTop: 12 }}>
              <h3 style={{ fontSize: 13, margin: "8px 0 4px" }}>Questions for Your Care Team</h3>
              <ul style={{ fontSize: 11.5, lineHeight: 1.5, margin: 0, paddingLeft: 18 }}>
                {printReportData.explanation.clinicianQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
            <p style={{ marginTop: 14, paddingTop: 8, borderTop: "1px solid #cbd5e1", fontSize: 10.5, color: "#475569" }}>
              {printReportData.explanation.boundaryNote}
            </p>
          </div>,
          document.body
        )}

      {/* Isolated printable Diet Chart PDF portaled to document.body so it prints cleanly from BOTH /assistant and the floating popup */}
      {printChart &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="print-only-assistant-diet" aria-hidden="true">
            <div style={{ borderBottom: "2px solid #0f172a", paddingBottom: 10, marginBottom: 14 }}>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#475569" }}>
                MarkCare — Personalized Nutrition Plan
              </div>
              <h1 style={{ margin: "4px 0", fontSize: 22, color: "#0f172a" }}>
                {printChart.daysRequested}-Day {printChart.foodPreference} Nutrition Plan
              </h1>
              <div style={{ fontSize: 12, color: "#334155" }}>
                Report: <strong>{printChart.reportTitle}</strong> · Avg ${printChart.averageDailyCostUsd.toFixed(2)}/day (Budget ${printChart.dailyBudgetUsd.toFixed(2)}/day) · Excluded allergens: {printChart.excludedAllergens.length ? printChart.excludedAllergens.join(", ") : "None"}
              </div>
            </div>
            {printChart.days.map((day) => (
              <div key={day.day} style={{ marginBottom: 14, breakInside: "avoid" }}>
                <h3 style={{ margin: "8px 0 4px", fontSize: 13 }}>
                  Day {day.day} — ${day.totalCostUsd.toFixed(2)} · {Math.round(day.totalKcal)} kcal · {day.totalProteinG.toFixed(1)} g protein · {day.totalFiberG.toFixed(1)} g fiber · {Math.round(day.totalSodiumMg)} mg sodium
                </h3>
                <table>
                  <thead>
                    <tr>
                      <th>Meal</th>
                      <th>Dish</th>
                      <th>Foods &amp; Portions</th>
                      <th>Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.meals.map((m) => (
                      <tr key={m.slot}>
                        <td style={{ textTransform: "capitalize" }}><strong>{m.slot}</strong></td>
                        <td>{m.name}</td>
                        <td>{m.foods.map((f) => `${f.name} (${f.grams}g)`).join(", ")}</td>
                        <td>${m.totalCostUsd.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            <p style={{ marginTop: 12, fontSize: 10.5, color: "#475569", borderTop: "1px solid #cbd5e1", paddingTop: 8 }}>
              Educational meal chart generated locally from USDA SR Legacy nutrition data. Always confirm allergen cross-contact on actual labels and review clinical restrictions with a registered dietitian or physician.
            </p>
          </div>,
          document.body
        )}

      <div className="chat-log" role="log" aria-live="polite" aria-label="MarkCare Agent conversation">
        {state.assistantMessages.length === 0 && renderMessage(greeting, true)}
        {state.assistantMessages.map((msg) => renderMessage(msg))}
        {typing && (
          <div className="bubble typing-bubble" aria-label="MarkCare Agent is thinking">
            <span className="small muted" style={{ marginRight: 4 }}>
              MarkCare Agent is thinking…
            </span>
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="prompt-chips" aria-label="Context-aware quick prompts">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="prompt-chip"
            onClick={() => void ask(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="assistant-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <textarea
          value={input}
          rows={compact ? 2 : 3}
          onChange={(e) => setInput(e.target.value)}
          maxLength={600}
          placeholder="Ask about your report, obesity science, build a Diet PDF, or find nearby doctors…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask(input);
            }
          }}
        />
        <div className="btn-row mt-1" style={{ justifyContent: "space-between" }}>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!input.trim() || typing}>
            Send
          </button>
          <div className="btn-row">
            {!compact && state.assistantMessages.length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearAssistantMessages}>
                Clear chat
              </button>
            )}
            <span className="small muted">
              Educational care assistant · Lab files &amp; personal details stay in your browser
            </span>
          </div>
        </div>
      </form>
    </div>
  );
};
