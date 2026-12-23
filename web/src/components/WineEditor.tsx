"use client";

import { Check, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Bottle, Shelf, Wine } from "@/lib/cellar";
import { DrinkingWindowFields } from "@/components/DrinkingWindowFields";
import { CountryOptions } from "@/components/CountryOptions";
import { countryForRules } from "@/lib/countries";
import { validateDrinkingWindow } from "@/lib/drinking-window";
import { isValidVintage, type WineDraft } from "@/lib/wine";

export function WineEditor({ wine, shelves, bottles, onClose, onSave }: { wine: Wine; shelves: Shelf[]; bottles: Bottle[]; onClose: () => void; onSave: (draft: WineDraft) => Promise<void> }) {
  const [draft, setDraft] = useState<WineDraft>({ name: wine.name, producer: wine.producer, vintage: wine.vintage, country: wine.country, region: wine.region, grape: wine.grape, customValue: wine.customValue ?? "", drinkFromYear: wine.drinkFromYear ?? null, drinkUntilYear: wine.drinkUntilYear ?? null });
  const [unknownVintage, setUnknownVintage] = useState(!wine.vintage);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const validVintage = unknownVintage ? !draft.vintage.trim() : isValidVintage(draft.vintage);
  const canSave = Boolean(draft.name.trim() && draft.producer.trim() && validVintage && !validateDrinkingWindow(draft));
  const assignedCountryRules = bottles.filter((bottle) => bottle.wineId === wine.id).flatMap((bottle) => {
    const shelf = shelves.find((item) => item.id === bottle.shelfId);
    if (shelf?.organization !== "structured" || shelf.rule?.criterion !== "country") return [];
    return [shelf.rule.values[(shelf.rule.axis === "row" ? bottle.row : bottle.column) - 1]].filter((value): value is string => Boolean(value));
  });

  function update(field: Exclude<keyof WineDraft, "drinkFromYear" | "drinkUntilYear">, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    if (field === "vintage") setUnknownVintage(false);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try { await onSave({ ...draft, country: countryForRules(draft.country, assignedCountryRules) }); }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Não foi possível editar a ficha."); }
    finally { setSaving(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section className="modal-card wine-editor-modal" role="dialog" aria-modal="true" aria-labelledby="wine-editor-title">
      <div className="modal-heading"><div><span className="modal-kicker">FICHA DO VINHO</span><h2 id="wine-editor-title">Editar vinho</h2><p>A alteração vale para todas as garrafas e códigos associados a esta ficha.</p></div><button type="button" className="icon-button modal-close" onClick={onClose} disabled={saving} aria-label="Fechar"><X size={18} /></button></div>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field full"><span>Nome do vinho <i>*</i></span><input value={draft.name} onChange={(event) => update("name", event.target.value)} required /></label>
          <label className="field full"><span>Produtor <i>*</i></span><input value={draft.producer} onChange={(event) => update("producer", event.target.value)} required /></label>
          <div className="vintage-field"><label className="field"><span>Safra <i>*</i></span><input value={draft.vintage} disabled={unknownVintage} onChange={(event) => update("vintage", event.target.value)} inputMode="numeric" maxLength={4} aria-invalid={Boolean(draft.vintage && !isValidVintage(draft.vintage))} /></label>
            <label className="vintage-choice"><input type="checkbox" checked={unknownVintage} onChange={(event) => { setUnknownVintage(event.target.checked); if (event.target.checked) setDraft((current) => ({ ...current, vintage: "" })); setError(""); }} /> Sem safra / não sei</label>
            {draft.vintage && !isValidVintage(draft.vintage) && <small className="form-error">Informe um ano entre 1900 e {new Date().getFullYear()}.</small>}
          </div>
          <label className="field"><span>País</span><input list="edit-wine-countries" value={draft.country} onChange={(event) => update("country", event.target.value)} onBlur={() => update("country", countryForRules(draft.country, assignedCountryRules))} /></label>
          <CountryOptions id="edit-wine-countries" />
          <label className="field"><span>Região</span><input value={draft.region} onChange={(event) => update("region", event.target.value)} /></label>
          <label className="field"><span>Uva(s)</span><input value={draft.grape} onChange={(event) => update("grape", event.target.value)} /></label>
          <label className="field full"><span>Categoria personalizada</span><input value={draft.customValue ?? ""} onChange={(event) => update("customValue", event.target.value)} /></label>
        </div>
        <DrinkingWindowFields value={draft} onChange={(field, year) => { setDraft((current) => ({ ...current, [field]: year })); setError(""); }} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="text-button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-button" disabled={!canSave || saving}>{saving ? "Salvando…" : <><Check size={16} /> Salvar ficha</>}</button></div>
      </form>
    </section>
  </div>;
}
