import React, { useEffect, useState } from "react";
import { isFlaggedStatus } from "../data/clinicalKnowledgeBase";
import { shortMarkerLabel } from "../engines/reportExplanationEngine";
import { BIOMARKER_METADATA, classifyBiomarkerValue } from "../engines/unitNormalizer";
import { selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { WorkspaceRoute } from "../types/mark2";
import { AssistantChatCore } from "./AssistantChatCore";

const NUDGE_DISMISS_KEY = "mark2_assistant_nudge_dismissed";

interface Props {
  route: WorkspaceRoute;
  navigate: (route: WorkspaceRoute) => void;
}

export const FloatingAssistantWidget: React.FC<Props> = ({ route, navigate }) => {
  const { state, clearAssistantMessages } = useWorkspace();
  const activeReport = selectActiveReport(state);
  const [open, setOpen] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.sessionStorage.getItem(NUDGE_DISMISS_KEY) === "1";
  });

  // Auto-hide completely on /assistant, /clinician, and /doctor-login
  const hidden = route === "assistant" || route === "clinician" || route === "doctor-login";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (hidden) return null;

  const flaggedNames: string[] = [];
  if (activeReport) {
    for (const m of BIOMARKER_METADATA) {
      const v = activeReport.biomarkers[m.key];
      if (typeof v === "number" && isFlaggedStatus(classifyBiomarkerValue(m.key, v))) {
        flaggedNames.push(m.label);
      }
    }
    for (const ex of activeReport.extendedLabs ?? []) {
      if (isFlaggedStatus(ex.status)) {
        flaggedNames.push(shortMarkerLabel(ex.label));
      }
    }
  }
  const hasFlagged = flaggedNames.length > 0;

  const nudgeText = activeReport
    ? hasFlagged
      ? `👋 Hi! Report "${activeReport.title}" has ${flaggedNames.length} flagged ${flaggedNames.length === 1 ? "marker" : "markers"} (${flaggedNames.slice(0, 2).join(", ")}). Ask me anything or build a Diet PDF!`
      : `👋 Your report "${activeReport.title}" is ready! Want a Diet Chart PDF or nearby doctors?`
    : "👋 Hi! I'm MarkCare AI — upload a lab report, ask obesity & health questions, or build a Diet PDF.";

  const dismissNudge = () => {
    setNudgeDismissed(true);
    try {
      window.sessionStorage.setItem(NUDGE_DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  return (
    <div className="floating-assistant-root no-print" aria-live="polite">
      {open && (
        <div
          className="floating-assistant-popup"
          role="dialog"
          aria-label="MarkCare Agent popup"
        >
          <div className="floating-assistant-header">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>✨ MarkCare Agent</div>
              <div className="small muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {activeReport ? `Synced: Report "${activeReport.title}"` : "Ready to help"}
              </div>
            </div>
            <div className="btn-row" style={{ flexWrap: "nowrap" }}>
              <button
                type="button"
                className="floating-icon-btn"
                title="Expand to full screen"
                aria-label="Expand to full screen assistant"
                onClick={() => {
                  setOpen(false);
                  navigate("assistant");
                }}
              >
                Expand ↗
              </button>
              {state.assistantMessages.length > 0 && (
                <button
                  type="button"
                  className="floating-icon-btn"
                  title="Clear chat"
                  aria-label="Clear chat"
                  onClick={clearAssistantMessages}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                className="floating-icon-btn"
                title="Close popup"
                aria-label="Close MarkCare Agent"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          <div className="floating-assistant-body">
            <AssistantChatCore
              navigate={navigate}
              compact
              onNavigateAway={() => setOpen(false)}
            />
          </div>
        </div>
      )}

      {!open && route === "overview" && !nudgeDismissed && (
        <div className="floating-assistant-nudge">
          <button
            type="button"
            className="floating-nudge-text"
            onClick={() => setOpen(true)}
          >
            {nudgeText}
          </button>
          <button
            type="button"
            className="floating-nudge-close"
            aria-label="Dismiss tip"
            onClick={dismissNudge}
          >
            ×
          </button>
        </div>
      )}

      <button
        type="button"
        className="floating-assistant-launcher"
        aria-expanded={open}
        aria-label="Open MarkCare Agent"
        onClick={() => setOpen((v) => !v)}
      >
        <span>{open ? "× Close" : "✨ Ask MarkCare"}</span>
        {!open && hasFlagged && <span className="launcher-dot" aria-label="Flagged markers on active report" />}
      </button>
    </div>
  );
};
