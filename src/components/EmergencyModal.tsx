import React from "react";
import { getEmergencyDisplay } from "../engines/redFlagEngine";
import { useWorkspace } from "../store/workspaceStore";
import { US_EMERGENCY_AREAS, US_NATIONAL_HELPLINES } from "../types/mark2";

export const EmergencyModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { state, updateProfile } = useWorkspace();
  if (!open) return null;

  const { emergencyRegion, emergencyArea, customEmergencyNumber } = state.profile;
  const info = getEmergencyDisplay(emergencyRegion, customEmergencyNumber, emergencyArea);
  const selectedArea =
    US_EMERGENCY_AREAS.find((a) => a.code === (emergencyArea || "US-ALL")) ?? US_EMERGENCY_AREAS[0];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emg-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <div>
            <p className="eyebrow">United States Urgent Care Coverage</p>
            <h2 id="emg-modal-title">{info.displayText}</h2>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="callout callout-danger">
          <strong>Important Disclaimer:</strong> No automatic hospital contact, location sharing, or ambulance dispatch is currently available. If you or someone near you has life-threatening symptoms, dial <strong>911</strong> directly on your phone.
        </div>

        <div className="callout callout-emerald small">
          <strong>Coverage confirmed:</strong> <strong>911</strong> emergency service applies across{" "}
          <strong>{selectedArea.name}</strong> (all 50 US states, Washington D.C., and US territories).
          Text-to-911 is available where locally supported.
        </div>

        <div className="mt-2">
          <label className="field">
            US State / Territory
            <select
              value={emergencyArea || "US-ALL"}
              onChange={(e) =>
                updateProfile({ emergencyRegion: "US", emergencyArea: e.target.value })
              }
            >
              <optgroup label="Nationwide">
                {US_EMERGENCY_AREAS.filter((a) => a.kind === "nationwide").map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="50 US States & Washington D.C.">
                {US_EMERGENCY_AREAS.filter((a) => a.kind === "state" || a.kind === "district").map(
                  (a) => (
                    <option key={a.code} value={a.code}>
                      {a.name}
                    </option>
                  )
                )}
              </optgroup>
              <optgroup label="US Territories">
                {US_EMERGENCY_AREAS.filter((a) => a.kind === "territory").map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>

        <h3 className="mt-3">US National Helplines</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {US_NATIONAL_HELPLINES.map((hl) => (
            <div
              key={hl.number}
              className="mini-card"
              style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}
            >
              <div>
                <strong>{hl.number} — {hl.name}</strong>
                <p className="small muted" style={{ margin: 0 }}>{hl.detail}</p>
              </div>
              <a
                className={`btn btn-sm ${hl.number === "911" ? "btn-danger" : "btn-secondary"}`}
                href={`tel:${hl.tel}`}
                style={{ flexShrink: 0 }}
              >
                Call {hl.number}
              </a>
            </div>
          ))}
        </div>

        <p className="small muted mt-2">
          Warning signs requiring immediate 911 evaluation include chest pain, shortness of breath, sudden weakness or numbness, confusion, difficulty speaking, vision loss, fainting, or severe allergic reaction.
        </p>

        <div className="btn-row mt-2">
          <a
            className="btn btn-secondary btn-sm"
            href="https://www.911.gov/calling-911/"
            target="_blank"
            rel="noopener noreferrer"
          >
            911.gov Guidance ↗
          </a>
          <a
            className="btn btn-secondary btn-sm"
            href="https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure"
            target="_blank"
            rel="noopener noreferrer"
          >
            AHA BP Emergency Guide ↗
          </a>
          <a
            className="btn btn-secondary btn-sm"
            href="https://www.cdc.gov/diabetes/about/low-blood-sugar-hypoglycemia.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            CDC Low Blood Sugar Guide ↗
          </a>
        </div>
      </div>
    </div>
  );
};
