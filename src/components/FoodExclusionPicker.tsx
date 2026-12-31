import React, { useMemo, useState } from "react";
import type { FoodCatalogItem } from "../types/mark2";

interface Props {
  foods: FoodCatalogItem[];
  excludedFoodIds: string[];
  onChange: (nextIds: string[]) => void;
}

/**
 * Modern accessible searchable multi-select pill/tag picker
 * replacing the cramped native HTML <select multiple>.
 */
export const FoodExclusionPicker: React.FC<Props> = ({ foods, excludedFoodIds, onChange }) => {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return foods;
    return foods.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.group.toLowerCase().includes(q) ||
        f.allergens.some((a) => a.toLowerCase().includes(q))
    );
  }, [foods, query]);

  const toggle = (id: string) => {
    if (excludedFoodIds.includes(id)) {
      onChange(excludedFoodIds.filter((x) => x !== id));
    } else {
      onChange([...excludedFoodIds, id]);
    }
  };

  const selectedItems = foods.filter((f) => excludedFoodIds.includes(f.id));

  return (
    <div className="picker-box" role="group" aria-label="Exclude specific foods">
      <div className="card-head" style={{ marginBottom: 8 }}>
        <div>
          <strong className="small">Exclude specific foods (optional)</strong>{" "}
          <span className="badge badge-neutral">{excludedFoodIds.length} excluded</span>
        </div>
        {excludedFoodIds.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange([])}>
            Clear all
          </button>
        )}
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Type to filter foods (e.g., bread, tofu, salmon, oats)…"
        aria-label="Search foods to exclude"
      />

      {selectedItems.length > 0 && (
        <div className="picker-chips" aria-label="Currently excluded foods">
          {selectedItems.map((food) => (
            <span className="chip" key={food.id}>
              {food.name}
              <button
                type="button"
                aria-label={`Remove ${food.name} from exclusions`}
                onClick={() => toggle(food.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="picker-options">
        {filtered.length === 0 ? (
          <p className="small muted" style={{ gridColumn: "1 / -1", margin: "6px 0" }}>
            No foods match “{query}”.
          </p>
        ) : (
          filtered.map((food) => {
            const isSelected = excludedFoodIds.includes(food.id);
            return (
              <button
                key={food.id}
                type="button"
                className={`picker-option ${isSelected ? "selected" : ""}`}
                aria-pressed={isSelected}
                onClick={() => toggle(food.id)}
              >
                <span>
                  {food.name}
                  {food.allergens.length > 0 ? (
                    <small className="muted" style={{ display: "block", fontWeight: 400 }}>
                      Tags: {food.allergens.join(", ")}
                    </small>
                  ) : null}
                </span>
                <span aria-hidden="true">{isSelected ? "Excluded" : "+ Exclude"}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
