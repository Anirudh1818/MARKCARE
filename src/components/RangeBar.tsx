import React from "react";

export interface RangeBarProps {
  value: number;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  borderlineHigh?: number;
  status: string;
  mode?: "two-sided" | "upper-bound" | "lower-bound";
  /** Optional clarifying label suffix, e.g. "(M ref)" when sex is unspecified on sex-specific markers */
  labelSuffix?: string;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * Next-level horizontal red-amber-green spectrum range bar with:
 *  - Crisp segmented pill track (10px) + subtle inner sheen
 *  - Threshold tick hairlines marking reference boundaries
 *  - Floating value callout pill right above the indicator dot
 */
export const RangeBar: React.FC<RangeBarProps> = ({
  value,
  unit = "",
  refLow,
  refHigh,
  borderlineHigh,
  status,
  mode,
  labelSuffix = "",
}) => {
  const inferredMode: "two-sided" | "upper-bound" | "lower-bound" =
    mode ??
    (refLow !== undefined && refLow > 0 && refHigh !== undefined
      ? refHigh >= 100 && (refLow === 30 || refLow === 40 || refLow === 60)
        ? "lower-bound"
        : "two-sided"
      : refHigh !== undefined
      ? "upper-bound"
      : "lower-bound");

  let minScale = 0;
  let maxScale = 100;
  let segments: Array<{ color: string; widthPct: number }> = [];
  let ticks: number[] = [];
  let leftLabel = "";
  let midLabel = "";
  let rightLabel = "";

  if (inferredMode === "upper-bound" && refHigh !== undefined) {
    const amberEnd = borderlineHigh ?? refHigh * 1.25;
    minScale = 0;
    maxScale = Math.max(amberEnd * 1.35, value * 1.05, 1);
    const optPct = Math.max(15, Math.min(60, (refHigh / maxScale) * 100));
    const ambPct = Math.max(12, Math.min(35, ((amberEnd - refHigh) / maxScale) * 100));
    const redPct = Math.max(12, 100 - optPct - ambPct);
    segments = [
      { color: "var(--range-green)", widthPct: optPct },
      { color: "var(--range-amber)", widthPct: ambPct },
      { color: "var(--range-red-high)", widthPct: redPct },
    ];
    ticks = [optPct, optPct + ambPct];
    leftLabel = "0";
    midLabel = `Optimal <${fmt(refHigh)}${unit ? " " + unit : ""}`;
    rightLabel = `${fmt(amberEnd)}+`;
  } else if (inferredMode === "lower-bound" && refLow !== undefined) {
    const lowCut = refLow * 0.67;
    minScale = 0;
    maxScale = Math.max(refLow * 1.85, value * 1.08, 1);
    const redPct = Math.max(15, Math.min(35, (lowCut / maxScale) * 100));
    const ambPct = Math.max(12, Math.min(28, ((refLow - lowCut) / maxScale) * 100));
    const grnPct = Math.max(25, 100 - redPct - ambPct);
    segments = [
      { color: "var(--range-red)", widthPct: redPct },
      { color: "var(--range-amber)", widthPct: ambPct },
      { color: "var(--range-green)", widthPct: grnPct },
    ];
    ticks = [redPct, redPct + ambPct];
    leftLabel = `<${fmt(lowCut)}`;
    midLabel = `Target ≥${fmt(refLow)}${unit ? " " + unit : ""}`;
    rightLabel = `${fmt(maxScale)}+`;
  } else if (refLow !== undefined && refHigh !== undefined && refHigh > refLow) {
    const span = refHigh - refLow;
    const pad = Math.max(span * 0.48, refLow * 0.25, 0.2);
    minScale = Math.max(0, refLow - pad);
    maxScale = refHigh + pad;
    const total = maxScale - minScale;
    const lowPct = Math.max(15, Math.min(30, ((refLow - minScale) / total) * 100));
    const normPct = Math.max(36, Math.min(68, (span / total) * 100));
    const highPct = Math.max(15, 100 - lowPct - normPct);
    segments = [
      { color: "var(--range-red)", widthPct: lowPct },
      { color: "var(--range-green)", widthPct: normPct },
      { color: "var(--range-red-high)", widthPct: highPct },
    ];
    ticks = [lowPct, lowPct + normPct];
    leftLabel = `Low`;
    midLabel = `Normal ${fmt(refLow)}–${fmt(refHigh)}${labelSuffix ? ` ${labelSuffix}` : ""}`;
    rightLabel = `High`;
  } else {
    return null;
  }

  const rawRatio = (value - minScale) / Math.max(maxScale - minScale, 0.0001);
  const clampedPct = Math.max(5, Math.min(95, rawRatio * 100));
  const overflowLeft = rawRatio < 0;
  const overflowRight = rawRatio > 1;

  const pinColor =
    status === "Critical" || status === "Abnormal" || status === "High" || status === "Elevated" || status === "Low"
      ? "var(--range-red-high)"
      : status === "Borderline"
      ? "var(--range-amber)"
      : "var(--range-green)";

  // Edge-aware horizontal alignment so floating value pill never clips near 4%–16% or 84%–96%
  const calloutStyle: React.CSSProperties =
    clampedPct <= 16
      ? { left: "0%", transform: "translateX(0)", background: pinColor }
      : clampedPct >= 84
      ? { right: "0%", left: "auto", transform: "translateX(0)", background: pinColor }
      : { left: `${clampedPct}%`, transform: "translateX(-50%)", background: pinColor };

  return (
    <div
      className="range-bar-wrap"
      role="img"
      aria-label={`Result ${value} ${unit} relative to ${midLabel} (${status})`}
    >
      <div className="range-bar-track">
        <div className="range-bar-segments">
          {segments.map((seg, i) => (
            <span key={i} style={{ width: `${seg.widthPct}%`, background: seg.color }} />
          ))}
        </div>
        {ticks.map((pct, i) => (
          <span key={i} className="range-bar-tick" style={{ left: `${pct}%` }} aria-hidden="true" />
        ))}
        <span className="range-bar-callout" style={calloutStyle}>
          {overflowLeft ? "◀ " : ""}
          {fmt(value)}
          {overflowRight ? " ▶" : ""}
        </span>
        <span
          className="range-bar-pin"
          style={{ left: `${clampedPct}%`, background: pinColor }}
          title={`${fmt(value)}${unit ? " " + unit : ""} (${status})`}
        />
      </div>
      <div className="range-bar-labels">
        <span>{leftLabel}</span>
        <span>{midLabel}</span>
        <span>{rightLabel}</span>
      </div>
    </div>
  );
};
