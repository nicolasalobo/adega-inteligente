"use client";

import { ArrowDownRight, Check, Leaf, LoaderCircle, Plus, Search, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { BarcodeIdentification } from "@/components/BarcodeIdentification";
import { DrinkingWindowFields } from "@/components/DrinkingWindowFields";
import { CountryOptions } from "@/components/CountryOptions";
import { countryForShelf } from "@/lib/countries";
import { validateDrinkingWindow } from "@/lib/drinking-window";
import { findWines, noFilters } from "@/lib/find";
import { criterionLabel, type Bottle, type Shelf, type Wine } from "@/lib/cellar";
import type { BarcodeAssociation } from "@/lib/cellar-repository";
import type { IdentificationCandidate } from "@/lib/identification/contracts";
import { manualBarcodeAssociation } from "@/lib/identification/barcode-association";
import { requireAccessToken } from "@/lib/neon/cellar-data";
import type { NeonBrowserClient } from "@/lib/neon/client";
import {
  criterionNames,
  eligiblePositions as findEligiblePositions,
  isMissingRuleValue,
  isRuleField,
  occupiedPositionKeys,
  ruleValueAt,
  shelfPositions,
  type PositionDraft,
} from "@/lib/shelf";
import {
  catalogCandidateLocation,
  catalogReferenceName,
  draftFromCatalog,
  fetchWineCatalogDetail,
  searchOpenWineCatalog,
  searchWineCatalog,
  type WineCatalogCandidate,
} from "@/lib/wineapi-catalog";
import { blankWine, cleanWineDraft, draftFromIdentificationCandidate, findDuplicateWine, isValidVintage, mergeDraftWithExisting, type WineDraft } from "@/lib/wine";

/** Cadastro de garrafas: busca (EAN ou WineAPI) → revisão da ficha → posições → confirmação. */
export function AddBottleFlow({
  shelves,
  wines,
  bottles,
  neonClient,
  canIdentify,
  initialShelfId,
  initialPositionKey,
  initialQuery = "",
  initialEan = "",
  onClose,
  onSave,
}: {
  shelves: Shelf[];
  wines: Wine[];
  bottles: Bottle[];
  neonClient: NeonBrowserClient | null;
  canIdentify: boolean;
  initialShelfId: string;
  initialPositionKey: string | null;
  initialQuery?: string;
  initialEan?: string;
  onClose: () => void;
  onSave: (draft: WineDraft, shelf: Shelf, positions: PositionDraft[], barcode?: BarcodeAssociation | null) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<WineDraft>(blankWine);
  const [catalogQuery, setCatalogQuery] = useState(initialQuery);
  const [catalogResults, setCatalogResults] = useState<WineCatalogCandidate[]>([]);
  const [existingResults, setExistingResults] = useState<Wine[]>([]);
  const [catalogMessage, setCatalogMessage] = useState("");
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [loadingCandidateId, setLoadingCandidateId] = useState("");
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [shelfId, setShelfId] = useState(initialShelfId);
  const [quantity, setQuantity] = useState(1);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(initialPositionKey ? [initialPositionKey] : []);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [vintageUnknown, setVintageUnknown] = useState(false);
  const [vintageConfirmed, setVintageConfirmed] = useState(false);
  const [vintageFromCatalog, setVintageFromCatalog] = useState(false);
  const [confirmedDuplicateId, setConfirmedDuplicateId] = useState("");
  const [barcodeAssociation, setBarcodeAssociation] = useState<BarcodeAssociation | null>(() => manualBarcodeAssociation(initialEan, true));
  const [confirmBarcodeAssociation, setConfirmBarcodeAssociation] = useState(false);
  const shelf = shelves.find((item) => item.id === shelfId) ?? shelves[0];
  const normalizedDraft = { ...draft, country: countryForShelf(draft.country, shelf) };
  const reserved = useMemo(() => occupiedPositionKeys(bottles), [bottles]);
  const duplicateMatch = findDuplicateWine(wines, draft);
  // A RPC e o modo local reaproveitam a ficha existente sem alterar seus campos.
  // Portanto, as posições precisam ser calculadas com essa ficha, não com os
  // campos novos que serão descartados em caso de duplicata.
  const effectiveWine = duplicateMatch ?? mergeDraftWithExisting(normalizedDraft);
  const positions = shelf ? shelfPositions(shelf) : [];
  const eligiblePositions = shelf ? findEligiblePositions(shelf, effectiveWine, reserved) : [];
  const eligibleSet = new Set(eligiblePositions.map((position) => position.key));
  const visibleSelectedKeys = selectedKeys.filter((key) => eligibleSet.has(key)).slice(0, quantity);

  const duplicateWine = Boolean(duplicateMatch);
  const vintageReady = vintageUnknown ? !draft.vintage.trim() && !isRuleField(shelf, "vintage") : vintageConfirmed && isValidVintage(draft.vintage);
  const canSave = Boolean(draft.name.trim() && draft.producer.trim() && vintageReady && !validateDrinkingWindow(draft) && visibleSelectedKeys.length === quantity);

  function updateDraft(field: Exclude<keyof WineDraft, "drinkFromYear" | "drinkUntilYear">, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    if (field === "name" || field === "producer" || field === "vintage") {
      setConfirmBarcodeAssociation(false);
      setBarcodeAssociation((current) => current ? { ...current, sourceProvider: "user", sourceUrl: null } : null);
    }
    if (field === "vintage") {
      setVintageUnknown(false);
      setVintageConfirmed(Boolean(value.trim()));
      setVintageFromCatalog(false);
    }
    const ruleField = shelf?.rule?.criterion === "custom" ? "customValue" : shelf?.rule?.criterion;
    if (field === ruleField) setSelectedKeys([]);
    setError("");
  }

  async function searchCatalog() {
    const query = catalogQuery.trim();
    if (query.length < 2) {
      setCatalogMessage("Digite pelo menos 2 caracteres para pesquisar.");
      setCatalogResults([]);
      setExistingResults([]);
      return;
    }

    const existing = findWines(wines, { ...noFilters, query }).slice(0, 10);
    setExistingResults(existing);
    setSearchingCatalog(true);
    setCatalogMessage("");
    setCatalogResults([]);
    setSelectedCandidateId("");
    if (!canIdentify) {
      setCatalogMessage(existing.length ? "Encontramos fichas na sua adega. Confira a safra no rótulo antes de adicionar." : "Nenhuma ficha encontrada na sua adega. Você pode preencher os dados manualmente abaixo.");
      setSearchingCatalog(false);
      return;
    }
    try {
      const accessToken = await requireAccessToken(neonClient, "Entre na sua conta da adega para pesquisar vinhos.");
      let results: WineCatalogCandidate[] = [];
      let openCatalogAvailable = false;
      try { results = await searchOpenWineCatalog(accessToken, query); openCatalogAvailable = true; } catch { /* Outro catálogo pode estar disponível. */ }
      if (!results.length) {
        try { results = await searchWineCatalog(accessToken, query); }
        catch (error) { if (!openCatalogAvailable) throw error; }
      }
      setCatalogResults(results);
      if (!results.length) setCatalogMessage(existing.length ? "Nenhum outro resultado no catálogo. Confira as fichas da sua adega abaixo." : "Nenhum resultado. Você pode preencher a ficha manualmente abaixo.");
    } catch (searchError) {
      setCatalogMessage(existing.length ? "O catálogo está indisponível; você ainda pode usar as fichas da sua adega abaixo." : (searchError instanceof Error ? searchError.message : "Não foi possível pesquisar no catálogo. Preencha a ficha manualmente."));
    } finally {
      setSearchingCatalog(false);
    }
  }

  function chooseExistingWine(wine: Wine) {
    setDraft(cleanWineDraft(wine));
    setVintageUnknown(false);
    setVintageConfirmed(false);
    setVintageFromCatalog(true);
    setSelectedCandidateId("");
    setConfirmBarcodeAssociation(false);
    setBarcodeAssociation((current) => current ? { ...current, sourceProvider: "user", sourceUrl: null } : null);
    setSelectedKeys([]);
    setCatalogMessage("Ficha da sua adega selecionada. Confira os dados e confirme a safra no rótulo.");
  }

  async function chooseCatalogCandidate(candidate: WineCatalogCandidate) {
    setLoadingCandidateId(candidate.id);
    setSelectedCandidateId(candidate.id);
    setCatalogMessage("");
    try {
      const detail = candidate.source === "elid" ? {} : await fetchWineCatalogDetail(await requireAccessToken(neonClient, "Entre na sua conta da adega para carregar a ficha."), candidate.id);
      const catalogDraft = draftFromCatalog(detail, candidate);
      setDraft(catalogDraft);
      setConfirmBarcodeAssociation(false);
      setBarcodeAssociation((current) => current ? { ...current, sourceProvider: "user", sourceUrl: null } : null);
      setVintageUnknown(false);
      setVintageConfirmed(false);
      setVintageFromCatalog(true);
      setCatalogMessage(candidate.source === "elid" ? "Sugestão do ELID. Confira o rótulo e complete os dados, inclusive a safra."
        : catalogDraft.grape
        ? "Ficha preenchida. Revise os campos antes de adicionar as garrafas."
        : "A WineAPI não informou a uva para este vinho. Revise os campos e preencha a uva manualmente, se souber.");
      setSelectedKeys([]);
    } catch (selectionError) {
      setCatalogMessage(selectionError instanceof Error ? selectionError.message : "Falha ao carregar a ficha do vinho.");
    } finally {
      setLoadingCandidateId("");
    }
  }

  function togglePosition(position: PositionDraft) {
    setSelectedKeys((current) => {
      const validSelection = current.filter((key) => eligibleSet.has(key)).slice(0, quantity);
      if (validSelection.includes(position.key)) return validSelection.filter((key) => key !== position.key);
      if (validSelection.length >= quantity) return validSelection;
      return [...validSelection, position.key];
    });
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shelf) return;
    if (!vintageReady) {
      setError("Informe uma safra válida e confirmada ou marque que não sabe / não há safra.");
      return;
    }
    const windowError = validateDrinkingWindow(draft);
    if (windowError) { setError(windowError); return; }
    if (visibleSelectedKeys.length !== quantity) {
      setError(`Escolha ${quantity} ${quantity === 1 ? "posição livre" : "posições livres"} para continuar.`);
      return;
    }
    if (isMissingRuleValue(effectiveWine, shelf)) {
      setError(`Informe a ${criterionLabel(shelf.rule?.criterion ?? "custom")} usada nesta prateleira.`);
      return;
    }
    const selectedPositions = positions.filter((position) => visibleSelectedKeys.includes(position.key));
    if (!reviewing) {
      setConfirmedDuplicateId("");
      setReviewing(true);
      setError("");
      return;
    }
    if (duplicateMatch && confirmedDuplicateId !== duplicateMatch.id) {
      setError("Confirme se é o mesmo vinho antes de adicionar as garrafas.");
      return;
    }
    setSaving(true);
    try {
      await onSave(normalizedDraft, shelf, selectedPositions, confirmBarcodeAssociation ? barcodeAssociation : null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível salvar as garrafas.");
    } finally {
      setSaving(false);
    }
  }

  if (reviewing && shelf) {
    // Ao reaproveitar uma ficha, o banco preserva os dados existentes.
    const reviewedWine = duplicateMatch ?? normalizedDraft;
    const reviewFields: Array<[string, string]> = [
      ["Nome", reviewedWine.name], ["Produtor", reviewedWine.producer],
      ["Safra", reviewedWine.vintage || "Sem safra / não sei"], ["País", reviewedWine.country],
      ["Região", reviewedWine.region], ["Uva(s)", reviewedWine.grape],
      ["Beber a partir de", reviewedWine.drinkFromYear == null ? "" : String(reviewedWine.drinkFromYear)],
      ["Beber até", reviewedWine.drinkUntilYear == null ? "" : String(reviewedWine.drinkUntilYear)],
      ...(shelf.rule?.criterion === "custom" ? [["Categoria", reviewedWine.customValue ?? ""] as [string, string]] : []),
      ...(barcodeAssociation && confirmBarcodeAssociation ? [["Código de barras", barcodeAssociation.ean13] as [string, string]] : []),
    ];
    return <div className="modal-backdrop" role="presentation">
      <section className="modal-card add-bottle-modal" role="dialog" aria-modal="true" aria-labelledby="review-bottle-title">
        <div className="modal-heading"><div><span className="modal-kicker">CONFIRMAÇÃO</span><h2 id="review-bottle-title">Revise antes de salvar</h2><p>Confira a ficha e a localização das garrafas.</p></div></div>
        <form onSubmit={submit}>
          <dl className="bottle-review-fields">{reviewFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value?.trim() || <em>Não informado</em>}</dd></div>)}</dl>
          <div className="bottle-review-positions"><strong>{quantity} {quantity === 1 ? "garrafa" : "garrafas"} · {shelf.name}</strong><ul>{positions.filter((position) => visibleSelectedKeys.includes(position.key)).map((position) => <li key={position.key}>Linha {position.row} · Coluna {position.column}</li>)}</ul></div>
          {duplicateMatch && <label className="duplicate-confirm"><input type="checkbox" checked={confirmedDuplicateId === duplicateMatch.id} onChange={(event) => { setConfirmedDuplicateId(event.target.checked ? duplicateMatch.id : ""); setError(""); }} /> Este vinho já existe. Confirmo que é o mesmo rótulo e desejo adicionar garrafas à ficha acima.</label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions"><button type="button" className="text-button" onClick={() => { setReviewing(false); setError(""); }} disabled={saving}>Voltar e editar</button><button type="submit" className="primary-button" disabled={!canSave || saving || Boolean(duplicateMatch && confirmedDuplicateId !== duplicateMatch.id)}>{saving ? "Salvando…" : "Confirmar e adicionar"}</button></div>
        </form>
      </section>
    </div>;
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card add-bottle-modal" role="dialog" aria-modal="true" aria-labelledby="add-bottle-title">
        <div className="modal-heading"><div><span className="modal-kicker">BUSCA NO CATÁLOGO</span><h2 id="add-bottle-title">Adicionar à adega</h2><p>Pesquise o vinho ou preencha a ficha manualmente.</p></div><button className="icon-button modal-close" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
        <form onSubmit={submit}>
          <BarcodeIdentification
            client={neonClient}
            initialEan={initialEan}
            canPersist={true}
            canLookup={canIdentify}
            onAssociationChange={(association) => {
              setBarcodeAssociation(association);
              setConfirmBarcodeAssociation(false);
            }}
            onSelect={(candidate: IdentificationCandidate) => {
              setDraft(draftFromIdentificationCandidate(candidate));
              setVintageUnknown(false);
              setVintageConfirmed(false);
              setVintageFromCatalog(true);
              setSelectedCandidateId("");
              setSelectedKeys([]);
              setCatalogMessage("Ficha preenchida com um candidato. Revise e corrija cada campo; a safra continua sem confirmação automática.");
            }}
          />
          <section className="catalog-search" aria-label="Buscar vinho no catálogo">
            <p className="catalog-provider-note">Na conta conectada, o nome é enviado aos catálogos disponíveis. Confira os dados no rótulo antes de salvar.</p>
            <div className="catalog-search-row">
              <label className="field"><span>Nome, produtor ou safra</span><input value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchCatalog(); } }} placeholder="Ex.: Quara Estate Malbec 2016" /></label>
              <button type="button" className="secondary-button catalog-search-button" onClick={() => void searchCatalog()} disabled={searchingCatalog || loadingCandidateId !== ""}>
                {searchingCatalog ? <LoaderCircle size={15} className="spin" /> : <Search size={15} />} Buscar
              </button>
            </div>
            {catalogMessage && <p className="catalog-message" role="status">{catalogMessage}</p>}
            {existingResults.length > 0 && <div className="existing-wine-results" aria-label="Vinhos da sua adega">
              <strong>Na sua adega</strong>
              {existingResults.map((wine) => <button key={wine.id} type="button" onClick={() => chooseExistingWine(wine)}>
                <span>{wine.name}</span><small>{wine.producer} · {wine.vintage || "Safra não informada"}</small>
              </button>)}
            </div>}
            {catalogResults.length > 0 && <>
              <div className="catalog-results-heading" style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginTop: 2 }}><strong style={{ color: "#554b42", fontSize: 11, fontWeight: 650 }}>Resultados</strong><span style={{ color: "#9a9084", fontSize: 9 }}>{catalogResults.length} opções · selecione uma para carregar a ficha</span></div>
              <div className="catalog-results" role="list" aria-label="Resultados do catálogo" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 9, maxHeight: 300, overflowY: "auto", padding: "1px 3px 3px 1px", alignContent: "start" }}>
                {catalogResults.map((candidate) => {
                  const location = catalogCandidateLocation(candidate);
                  const selected = selectedCandidateId === candidate.id;
                  const tagStyle = { padding: "3px 6px", border: "1px solid #eee8df", borderRadius: 20, background: "#fbfaf7", color: "#84796d", fontSize: 8, lineHeight: 1.2 };
                  return <button key={candidate.id} type="button" role="listitem" className={"catalog-result" + (selected ? " selected" : "")} onClick={() => void chooseCatalogCandidate(candidate)} disabled={loadingCandidateId !== ""} aria-label={"Selecionar " + candidate.name} style={{ display: "flex", width: "100%", minWidth: 0, minHeight: 92, boxSizing: "border-box", alignItems: "flex-start", justifyContent: "space-between", gap: 9, padding: 11, overflow: "hidden", border: selected ? "1px solid #9b7471" : "1px solid #e9e2d8", borderRadius: 9, background: selected ? "#faf4f0" : "#fffefa", textAlign: "left", cursor: "pointer" }}>
                    <span className="catalog-result-main" style={{ display: "grid", flex: "1 1 auto", gap: 5, minWidth: 0 }}>
                      <strong style={{ color: "#403832", fontSize: 11, fontWeight: 650, lineHeight: 1.4, overflowWrap: "anywhere" }}>{candidate.name}</strong>
                      <span className="catalog-result-winery" style={{ display: "block", overflow: "hidden", color: "#897d70", fontSize: 9, lineHeight: 1.35, textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{catalogReferenceName(candidate.winery) || "Produtor não informado"}</span>
                      <span className="catalog-result-tags" style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
                        <span style={tagStyle}>{candidate.vintage == null ? "Safra não informada" : "Safra " + candidate.vintage}</span>
                        {candidate.source === "elid" && <span style={tagStyle}>ELID.wine</span>}
                        {location && <span style={tagStyle}>{location}</span>}
                        {candidate.type && <span style={tagStyle}>{candidate.type}</span>}
                      </span>
                    </span>
                    <span className="catalog-result-action" aria-hidden="true" style={{ display: "flex", flex: "0 0 auto", alignItems: "center", gap: 3, paddingTop: 2, color: "#8c6f58", fontSize: 8 }}>{loadingCandidateId === candidate.id ? <LoaderCircle size={16} className="spin" /> : selected ? <Check size={16} /> : <span>Ver ficha <ArrowDownRight size={14} /></span>}</span>
                  </button>;
                })}
              </div>
              <p className="catalog-results-note" style={{ margin: "-3px 0 0", color: "#70665d", fontSize: 11, lineHeight: 1.45 }}>Confira todas as informações no rótulo. Dados de vinhos fornecidos por <a href="https://elid.wine" target="_blank" rel="noreferrer">ELID.wine</a> quando indicado.</p>
            </>}
          </section>
          <div className="catalog-review-label">Ficha do vinho <span>Confira e complete antes de salvar</span></div>
          <div className="form-grid">
            <label className="field full"><span>Nome do vinho <i>*</i></span><input autoFocus value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} placeholder="Ex.: Malbec Reserva" required /></label>
            <label className="field full"><span>Produtor <i>*</i></span><input value={draft.producer} onChange={(event) => updateDraft("producer", event.target.value)} placeholder="Ex.: Bodega del Valle" required /></label>
            <div className="vintage-field"><label className="field"><span>Safra <i>*</i></span><input value={draft.vintage} onChange={(event) => updateDraft("vintage", event.target.value)} placeholder="Ex.: 2020" inputMode="numeric" maxLength={4} disabled={vintageUnknown} aria-invalid={Boolean(draft.vintage && !isValidVintage(draft.vintage))} /></label>
              <label className="vintage-choice"><input type="checkbox" checked={vintageUnknown} disabled={isRuleField(shelf, "vintage")} onChange={(event) => { setVintageUnknown(event.target.checked); setVintageConfirmed(false); setVintageFromCatalog(false); setConfirmBarcodeAssociation(false); if (event.target.checked) setDraft((current) => ({ ...current, vintage: "" })); }} /> Sem safra / não sei</label>
              {draft.vintage && !isValidVintage(draft.vintage) && <small className="form-error">Informe um ano entre 1900 e {new Date().getFullYear()}.</small>}
              {draft.vintage && isValidVintage(draft.vintage) && vintageFromCatalog && <label className="vintage-choice"><input type="checkbox" checked={vintageConfirmed} onChange={(event) => setVintageConfirmed(event.target.checked)} /> Confirmei a safra no rótulo</label>}
            </div>
            <label className="field"><span>País{isRuleField(shelf, "country") && <i>*</i>}</span><input list="add-wine-countries" value={draft.country} onChange={(event) => updateDraft("country", event.target.value)} onBlur={() => { const normalized = countryForShelf(draft.country, shelf); if (normalized !== draft.country) updateDraft("country", normalized); }} placeholder="Ex.: Argentina" required={isRuleField(shelf, "country")} /></label>
            <CountryOptions id="add-wine-countries" />
            <label className="field"><span>Região{isRuleField(shelf, "region") && <i>*</i>}</span><input value={draft.region} onChange={(event) => updateDraft("region", event.target.value)} placeholder="Ex.: Mendoza" required={isRuleField(shelf, "region")} /></label>
            <label className="field"><span>Uva(s){isRuleField(shelf, "grape") && <i>*</i>}</span><input value={draft.grape} onChange={(event) => updateDraft("grape", event.target.value)} placeholder="Ex.: Malbec" required={isRuleField(shelf, "grape")} /></label>
            {shelf?.organization === "structured" && shelf.rule?.criterion === "custom" && <label className="field full"><span>{criterionNames.custom} <i>*</i></span><input value={draft.customValue ?? ""} onChange={(event) => updateDraft("customValue", event.target.value)} placeholder="Informe o valor desta categoria" required={isRuleField(shelf, "customValue")} /></label>}
            <label className="field"><span>Prateleira</span><select value={shelfId} onChange={(event) => { const nextShelf = shelves.find((item) => item.id === event.target.value); setShelfId(event.target.value); setSelectedKeys([]); if (isRuleField(nextShelf, "vintage")) setVintageUnknown(false); }}>{shelves.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="field"><span>Quantidade</span><input type="number" min={1} max={shelf ? shelf.rows * shelf.columns : 1} step={1} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.floor(Number(event.target.value) || 1)))} /></label>
          </div>

          <DrinkingWindowFields value={draft} onChange={(field, year) => { setDraft((current) => ({ ...current, [field]: year })); setError(""); }} />

          {barcodeAssociation && <label className="barcode-association-confirm"><input type="checkbox" checked={confirmBarcodeAssociation} onChange={(event) => setConfirmBarcodeAssociation(event.target.checked)} /> Conferi no rótulo: ao salvar, associar o EAN-13 {barcodeAssociation.ean13} a esta ficha.</label>}

          {duplicateWine && <div className="duplicate-note"><Check size={14} /> Este rótulo já existe na coleção. As novas unidades usarão os dados da ficha existente; confira-os na próxima etapa.</div>}

          {shelf?.organization === "structured" && shelf.rule && <div className="structured-hint"><Leaf size={14} /> Esta prateleira é organizada por {criterionLabel(shelf.rule.criterion)}. Preencha esse campo para mostrar as posições compatíveis.</div>}

          <div className="position-picker-heading"><div><strong>Escolha as posições</strong><span>{visibleSelectedKeys.length} de {quantity} selecionada(s)</span></div><small>{eligiblePositions.length} livre(s) compatível(is)</small></div>
          {quantity > eligiblePositions.length && <p className="picker-shortage">Há {eligiblePositions.length} {eligiblePositions.length === 1 ? "posição livre compatível" : "posições livres compatíveis"} nesta prateleira. Reduza a quantidade ou escolha outra prateleira.</p>}
          <div className="position-picker-scroll"><div className="position-picker-grid" style={{ gridTemplateColumns: `repeat(${shelf?.columns ?? 1}, minmax(44px, 1fr))` }}>
            {positions.map((position) => {
              const occupied = reserved.has(position.key);
              const eligible = eligibleSet.has(position.key);
              const selected = visibleSelectedKeys.includes(position.key);
              const axisValue = shelf ? ruleValueAt(shelf, position.row, position.column) : undefined;
              return <button key={position.key} type="button" disabled={!eligible} aria-pressed={selected} aria-label={`Linha ${position.row}, coluna ${position.column}${occupied ? ", ocupada" : !eligible ? ", incompatível com a regra da prateleira" : selected ? ", selecionada" : ", disponível"}`} className={`picker-cell ${occupied ? "occupied" : ""} ${selected ? "selected" : ""} ${!eligible && !occupied ? "incompatible" : ""}`} onClick={() => togglePosition(position)} title={occupied ? `Ocupada · linha ${position.row}, coluna ${position.column}` : `${axisValue ? `${axisValue} · ` : ""}Linha ${position.row}, coluna ${position.column}`}>
                {selected ? <Check size={13} /> : `${position.row}.${position.column}`}
              </button>;
            })}
          </div></div>
          <div className="picker-legend"><span><i className="legend-pick empty" /> Disponível</span><span><i className="legend-pick chosen" /> Escolhida</span><span><i className="legend-pick unavailable" /> Indisponível</span></div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions"><button type="button" className="text-button" onClick={onClose} disabled={saving}>Cancelar</button><button type="submit" className="primary-button" disabled={!canSave || saving}><Plus size={16} /> Revisar cadastro</button></div>
        </form>
      </section>
    </div>
  );
}
