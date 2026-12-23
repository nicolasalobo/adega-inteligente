"use client";

import { useState, type FormEvent } from "react";
import { CountryOptions } from "@/components/CountryOptions";
import type { ShelfAxis, WineCriterion } from "@/lib/cellar";
import type { ShelfInput } from "@/lib/cellar-repository";
import { cleanSetupShelf, newSetupShelf, setupRuleValues, validateCellarSetup, type CellarSetup } from "@/lib/cellar-setup";
import { normalizeCountry } from "@/lib/countries";
import { criterionNames } from "@/lib/shelf";
import { cleanText } from "@/lib/wine";

export function CellarSetupWizard({ initialName, local = false, onClose, onSave }: {
  initialName: string;
  local?: boolean;
  onClose?: () => void;
  onSave: (setup: CellarSetup | null) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [shelves, setShelves] = useState<ShelfInput[]>(() => [newSetupShelf(0)]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const finalStep = shelves.length + 1;
  const shelf = step > 0 && step < finalStep ? shelves[step - 1] : null;

  function changeCount(count: number) {
    setShelves(previous => Array.from({ length: count }, (_, index) => previous[index] ?? newSetupShelf(index)));
  }
  function changeShelf(next: ShelfInput) {
    setShelves(previous => previous.map((item, index) => index === step - 1 ? next : item));
    setError("");
  }
  function changeRule(criterion: WineCriterion, axis: ShelfAxis, rows: number, columns: number) {
    if (!shelf) return;
    const old = shelf.rule;
    changeShelf({ ...shelf, rows, columns, organization: "structured", rule: {
      criterion, axis, values: setupRuleValues(old?.axis === axis && old.criterion === criterion ? old.values : [], axis, rows, columns),
    } });
  }
  async function save(setup: CellarSetup | null) {
    setSaving(true);
    setError("");
    try { await onSave(setup); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar a configuração."); }
    finally { setSaving(false); }
  }
  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const setup = { name: cleanText(name), shelves: shelves.map(cleanSetupShelf) };
    if (step === 0) {
      if (!setup.name || setup.name.length > 120) { setError("Informe um nome de até 120 caracteres."); return; }
    } else if (shelf) {
      const invalid = validateCellarSetup({ name, shelves: [setup.shelves[step - 1]] });
      if (invalid) { setError(invalid); return; }
    } else {
      const invalid = validateCellarSetup(setup);
      if (invalid) { setError(invalid); return; }
      void save(setup);
      return;
    }
    setError("");
    setStep(step + 1);
  }
  return (
    <main className="connection-screen setup-screen">
      <section className="connection-card setup-card" aria-labelledby="setup-title">
        <p className="setup-progress">CONFIGURAÇÃO DA ADEGA · {step + 1} DE {finalStep + 1}</p>
        <h1 id="setup-title">{step === 0 ? "Vamos montar sua adega" : shelf ? `Prateleira ${step}` : "Confira sua adega"}</h1>
        <p>{step === 0 ? "Informe o nome e quantas prateleiras você quer organizar." : shelf ? "Defina o tamanho e como esta prateleira será organizada." : "Confira os dados antes de salvar a configuração."}</p>
        <form onSubmit={advance}>
          {step === 0 && <div className="form-grid">
            <label className="field full"><span>Nome da adega</span><input value={name} maxLength={120} required onChange={event => setName(event.target.value)} /></label>
            <label className="field full"><span>Número de prateleiras</span><select value={shelves.length} onChange={event => changeCount(Number(event.target.value))}>{Array.from({ length: 20 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>
          </div>}
          {shelf && <>
            <div className="form-grid">
              <label className="field full"><span>Nome da prateleira</span><input value={shelf.name} maxLength={120} required onChange={event => changeShelf({ ...shelf, name: event.target.value })} /></label>
              {(["rows", "columns"] as const).map(dimension => <label className="field" key={dimension}><span>{dimension === "rows" ? "Linhas" : "Colunas"}</span>
                <select value={shelf[dimension]} onChange={event => {
                  const next = { ...shelf, [dimension]: Number(event.target.value) };
                  if (next.rule) changeRule(next.rule.criterion, next.rule.axis, next.rows, next.columns);
                  else changeShelf(next);
                }}>{Array.from({ length: 20 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select>
              </label>)}
              <label className="field full"><span>Organização</span><select value={shelf.organization} onChange={event => {
                if (event.target.value === "free") { const { rule: _rule, ...rest } = shelf; void _rule; changeShelf({ ...rest, organization: "free" }); }
                else changeRule("country", "column", shelf.rows, shelf.columns);
              }}><option value="free">Livre</option><option value="structured">Por regra</option></select></label>
              {shelf.rule && <>
                <label className="field"><span>Critério</span><select value={shelf.rule.criterion} onChange={event => changeRule(event.target.value as WineCriterion, shelf.rule!.axis, shelf.rows, shelf.columns)}>{Object.entries(criterionNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                <label className="field"><span>Organizar por</span><select value={shelf.rule.axis} onChange={event => changeRule(shelf.rule!.criterion, event.target.value as ShelfAxis, shelf.rows, shelf.columns)}><option value="column">Colunas</option><option value="row">Linhas</option></select></label>
                {shelf.rule.values.map((value, index) => <label className="field" key={index}><span>{shelf.rule!.axis === "column" ? "Coluna" : "Linha"} {index + 1}</span>
                  <input value={value} list={shelf.rule!.criterion === "country" ? "setup-countries" : undefined} required onBlur={() => {
                    if (shelf.rule?.criterion !== "country") return;
                    const values = shelf.rule.values.map((item, i) => i === index ? normalizeCountry(item) : item);
                    changeShelf({ ...shelf, rule: { ...shelf.rule, values } });
                  }} onChange={event => {
                    const values = shelf.rule!.values.map((item, i) => i === index ? event.target.value : item);
                    changeShelf({ ...shelf, rule: { ...shelf.rule!, values } });
                  }} />
                </label>)}
                {shelf.rule.criterion === "country" && <CountryOptions id="setup-countries" />}
                <button type="button" className="secondary-button" disabled={!shelf.rule.values[0]?.trim()} onClick={() => changeShelf({ ...shelf, rule: { ...shelf.rule!, values: shelf.rule!.values.map(() => shelf.rule!.values[0]) } })}>Repetir primeiro valor</button>
              </>}
            </div>
          </>}
          {step === finalStep && <>
            <strong>{name}</strong>
            <ul className="setup-summary">{shelves.map((item, index) => <li key={index}>{item.name} · {item.rows} × {item.columns} · {item.organization === "free" ? "Livre" : "Por regra"} <button type="button" className="text-button" onClick={() => { setStep(index + 1); setError(""); }}>Editar</button></li>)}</ul>
            {local && <label className="duplicate-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> Substituir os dados da demonstração local por esta nova adega vazia.</label>}
          </>}
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="setup-actions">
            {step > 0 && <button type="button" className="text-button" disabled={saving} onClick={() => { setStep(step - 1); setError(""); }}>Voltar</button>}
            {step === 0 && (onClose ? <button type="button" className="text-button" onClick={onClose}>Cancelar</button> : <button type="button" className="text-button" disabled={saving} onClick={() => void save(null)}>Usar configuração padrão</button>)}
            <button className="primary-button" type="submit" disabled={saving || (local && step === finalStep && !confirmed)}>{saving ? "Salvando…" : step === finalStep ? "Salvar configuração" : "Continuar"}</button>
          </div>
        </form>
      </section>
    </main>
  );
}
