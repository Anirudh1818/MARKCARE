import React from "react";
import type { FoodCatalogItem } from "../types/mark2";

interface Props {
  foods: FoodCatalogItem[];
  customPrices: Record<string, number>;
  onPriceChange: (foodId: string, priceUsd: number) => void;
  onReset: () => void;
}

export const PriceEditorAccordion: React.FC<Props> = ({
  foods,
  customPrices,
  onPriceChange,
  onReset,
}) => {
  return (
    <details className="accordion">
      <summary>
        <span>Edit estimated food prices (USD per 100 g edible portion)</span>
        <span className="badge">{foods.length} items</span>
      </summary>
      <div className="accordion-body">
        <p className="small muted mt-2">
          Examples are estimates, not current store prices. Enter actual per-100 g prices to recalculate.
          The chart rounds each consumed-portion cost <strong>up</strong> to a cent; packages and checkout costs may be higher.
        </p>

        <div className="field-grid-3 mt-2">
          {foods.map((food) => {
            const val = customPrices[food.id] ?? food.defaultPricePer100gUsd;
            const changed = Math.abs(val - food.defaultPricePer100gUsd) > 0.0001;
            return (
              <label key={food.id} className="field">
                <span style={{ display: "flex", justifyContent: "space-between", gap: 6, fontSize: "0.82rem" }}>
                  <span>{food.name}</span>
                  {changed && <span className="badge badge-amber">edited</span>}
                </span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.01"
                  value={Number.isFinite(val) ? val : ""}
                  onChange={(e) => {
                    const parsed = e.target.value === "" ? 0 : Number(e.target.value);
                    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 500) {
                      onPriceChange(food.id, parsed);
                    }
                  }}
                />
                <small>
                  Default: ${food.defaultPricePer100gUsd.toFixed(2)}/100g
                  {food.isExtendedStaple ? " · Extended staple" : ""}
                </small>
              </label>
            );
          })}
        </div>

        <div className="btn-row mt-3">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onReset}>
            Reset estimates
          </button>
          <span className="small muted">Editing any price live-recalculates daily totals.</span>
        </div>
      </div>
    </details>
  );
};
