"use client";

import { validateDrinkingWindow, type DrinkingWindow } from "@/lib/drinking-window";

export function DrinkingWindowFields({ value, onChange }: { value: DrinkingWindow; onChange: (field: "drinkFromYear" | "drinkUntilYear", year: number | null) => void }) {
  const error = validateDrinkingWindow(value);
  return <fieldset className="drinking-window-fields">
    <legend>Janela de consumo <small>opcional</small></legend>
    <p>Informe os anos indicados para beber, se souber.</p>
    <div className="form-grid">
      <label className="field"><span>Beber a partir de</span><input type="number" inputMode="numeric" min={1900} max={9999} step={1} value={value.drinkFromYear ?? ""} onChange={(event) => onChange("drinkFromYear", event.target.value === "" ? null : Number(event.target.value))} /></label>
      <label className="field"><span>Beber até</span><input type="number" inputMode="numeric" min={1900} max={9999} step={1} value={value.drinkUntilYear ?? ""} onChange={(event) => onChange("drinkUntilYear", event.target.value === "" ? null : Number(event.target.value))} /></label>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
  </fieldset>;
}
