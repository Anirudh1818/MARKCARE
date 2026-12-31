import React from "react";
import { AssistantChatCore } from "../components/AssistantChatCore";
import { selectActiveReport } from "../store/selectors";
import { useWorkspace } from "../store/workspaceStore";
import type { WorkspaceRoute } from "../types/mark2";

export const AssistantPage: React.FC<{ navigate: (route: WorkspaceRoute) => void }> = ({
  navigate,
}) => {
  const { state, clearAssistantMessages } = useWorkspace();
  const activeReport = selectActiveReport(state);

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>✨ MarkCare Agent</h2>
          <p className="card-subtitle">
            Educational care assistant · Lab files &amp; personal details stay in your browser.
          </p>
        </div>
        <div className="btn-row">
          {activeReport && (
            <span className="badge badge-neutral">
              Synced: Report &quot;{activeReport.title}&quot;
            </span>
          )}
          {state.assistantMessages.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearAssistantMessages}>
              Clear chat
            </button>
          )}
        </div>
      </div>

      <AssistantChatCore navigate={navigate} />
    </section>
  );
};
