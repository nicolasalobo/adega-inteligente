"use client";

import { Camera, Check, Grid2X2, Pencil, Plus, Search, Settings2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AddBottleFlow } from "@/components/AddBottleFlow";
import { AppSidebar, type View } from "@/components/AppSidebar";
import { AuthScreen } from "@/components/AuthScreen";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { MoveBottleModal, RemoveBottleModal } from "@/components/BottleActionModal";
import { CellarMap } from "@/components/CellarMap";
import { CellarSetupWizard } from "@/components/CellarSetupWizard";
import { CellarStatsRow } from "@/components/CellarStatsRow";
import { ConnectionErrorScreen, ConnectionStateScreen } from "@/components/ConnectionScreens";
import { HistoryView } from "@/components/HistoryView";
import { PositionPanel } from "@/components/PositionPanel";
import { InstallAppButton } from "@/components/PwaSupport";
import { ReviewModal } from "@/components/ReviewModal";
import { ShelfEditor } from "@/components/ShelfEditor";
import { WineList } from "@/components/WineList";
import { WineEditor } from "@/components/WineEditor";
import { useCellar } from "@/hooks/useCellar";
import { positionKey, type Bottle, type CellarState, type Shelf, type Wine } from "@/lib/cellar";
import type { BarcodeAssociation, ShelfInput } from "@/lib/cellar-repository";
import type { CellarSetup } from "@/lib/cellar-setup";
import { filterOptions, findWines, type BottleLocation } from "@/lib/find";
import { urgentDrinkingWineCount, winesReadyToDrink } from "@/lib/drinking-window";
import { normalizeEan13 } from "@/lib/identification/ean13";
import type { MoveTarget } from "@/lib/move";
import type { PositionDraft } from "@/lib/shelf";
import { bottlesByCountry, cellarStats, formatAverageRating } from "@/lib/stats";
import type { WineDraft } from "@/lib/wine";

function subscribeToYearChange(notify: () => void) {
  const timer = window.setInterval(notify, 60 * 60 * 1000);
  document.addEventListener("visibilitychange", notify);
  return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", notify); };
}
const currentBrowserYear = () => new Date().getFullYear();
const noServerYear = () => null;

export default function Home() {
  const currentYear = useSyncExternalStore(subscribeToYearChange, currentBrowserYear, noServerYear);
  const [view, setView] = useState<View>("map");
  const [activeShelfId, setActiveShelfId] = useState("shelf-main");
  const [search, setSearch] = useState("");
  const [searchScannerOpen, setSearchScannerOpen] = useState(false);
  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [grapeFilter, setGrapeFilter] = useState<string | null>(null);
  const [readyOnly, setReadyOnly] = useState(false);
  const [selectedPosition, setSelectedPosition] = useState<string | null>(null);
  const [showAddBottle, setShowAddBottle] = useState(false);
  const [preferredPositionKey, setPreferredPositionKey] = useState<string | null>(null);
  const [registrationSearch, setRegistrationSearch] = useState<{ query: string; ean: string }>({ query: "", ean: "" });
  const [showAddShelf, setShowAddShelf] = useState(false);
  const [showLocalSetup, setShowLocalSetup] = useState(false);
  const [editingShelf, setEditingShelf] = useState<Shelf | null>(null);
  const [toast, setToast] = useState("");
  const [reviewingBottle, setReviewingBottle] = useState<Bottle | null>(null);
  const [movingBottle, setMovingBottle] = useState<Bottle | null>(null);
  const [removingBottle, setRemovingBottle] = useState<Bottle | null>(null);
  const [editingWine, setEditingWine] = useState<Wine | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  const showFirstShelf = useCallback((next: CellarState) => {
    setActiveShelfId(next.shelves[0]?.id ?? "");
    setSelectedPosition(null);
  }, []);
  const store = useCellar(showFirstShelf);
  const { cellar, dataMode, neonClient } = store;
  const isRemote = dataMode === "remote";

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        searchInput.current?.focus();
      }
      if (event.key === "Escape") {
        setShowAddBottle(false);
        setShowAddShelf(false);
        setEditingShelf(null);
        setReviewingBottle(null);
        setEditingWine(null);
        setSearchScannerOpen(false);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const activeShelf = cellar.shelves.find((shelf) => shelf.id === activeShelfId) ?? cellar.shelves[0];
  const wineById = useMemo(() => new Map(cellar.wines.map((wine) => [wine.id, wine] as const)), [cellar.wines]);
  const bottleByPosition = useMemo(() => {
    const positions = new Map<string, Bottle>();
    cellar.bottles.forEach((bottle) => {
      positions.set(positionKey(bottle.shelfId, bottle.row, bottle.column), bottle);
    });
    return positions;
  }, [cellar.bottles]);
  const stats = cellarStats(cellar);
  const countries = bottlesByCountry(cellar);
  const selectedBottle = selectedPosition ? bottleByPosition.get(selectedPosition) : undefined;
  const selectedWine = selectedBottle ? wineById.get(selectedBottle.wineId) : undefined;
  const averageLabel = (wineId: string) => formatAverageRating(cellar.reviews ?? [], wineId);
  const readyWines = currentYear === null ? [] : winesReadyToDrink(cellar.wines, cellar.bottles, currentYear);
  const readyOrder = new Map(readyWines.map((wine, index) => [wine.id, index]));
  const urgentCount = currentYear === null ? 0 : urgentDrinkingWineCount(cellar.wines, cellar.bottles, currentYear);
  const matchingWines = findWines(cellar.wines, { query: search, country: countryFilter, grape: grapeFilter }, cellar.barcodes);
  const displayedWines = readyOnly ? matchingWines.filter((wine) => readyOrder.has(wine.id)).sort((a, b) => readyOrder.get(a.id)! - readyOrder.get(b.id)!) : matchingWines;
  const filters = useMemo(() => filterOptions(cellar), [cellar]);

  async function addBottles(draft: WineDraft, shelf: Shelf, positions: PositionDraft[], barcode?: BarcodeAssociation | null) {
    await store.addBottles(draft, shelf, positions, barcode);
    setActiveShelfId(shelf.id);
    setSelectedPosition(positions[0]?.key ?? null);
    setShowAddBottle(false);
    setPreferredPositionKey(null);
    setRegistrationSearch({ query: "", ean: "" });
    setToast(`${positions.length} ${positions.length === 1 ? "garrafa adicionada" : "garrafas adicionadas"} à adega`);
  }

  async function addShelf(input: ShelfInput) {
    const shelf = await store.addShelf(input);
    setActiveShelfId(shelf.id);
    setView("map");
    setSelectedPosition(null);
    setShowAddShelf(false);
    setToast("Prateleira criada");
  }

  async function completeSetup(setup: CellarSetup | null) {
    await store.completeSetup(setup);
    setShowLocalSetup(false);
    setView("map");
    if (setup) setToast("Adega configurada");
  }

  async function updateShelf(shelfId: string, input: ShelfInput) {
    await store.updateShelf(shelfId, input);
    setEditingShelf(null);
    setToast("Prateleira atualizada");
  }

  async function moveBottle(bottle: Bottle, target: MoveTarget, occupant?: Bottle) {
    await store.moveBottle(bottle, target, occupant);
    setActiveShelfId(target.shelf.id);
    setSelectedPosition(positionKey(target.shelf.id, target.row, target.column));
    setMovingBottle(null);
    setToast("Garrafa movida; movimentação registrada.");
  }

  async function removeBottle(bottle: Bottle, reason: string) {
    await store.removeBottle(bottle, reason);
    setSelectedPosition(null);
    setToast("Retirada registrada; posição liberada.");
  }

  async function saveReview(bottle: Bottle, rating: number, comment: string) {
    await store.saveReview(bottle, rating, comment);
    setToast("Avaliação salva para esta garrafa.");
    setReviewingBottle(null);
  }

  async function updateWine(wineId: string, draft: WineDraft) {
    await store.updateWine(wineId, draft);
    setEditingWine(null);
    setToast("Ficha atualizada; garrafas e histórico preservados.");
  }

  function resetExample() {
    if (!window.confirm("Restaurar os vinhos de exemplo vai substituir os dados desta demonstração neste navegador. Quer continuar?")) return;
    store.resetExample();
    setSearch("");
    setToast("Exemplo restaurado neste navegador");
  }

  async function signOut() {
    try {
      await store.signOut();
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Não foi possível sair da conta. Tente novamente.");
    }
  }

  function openLocalDemo() {
    store.openLocalDemo();
    setToast("Demonstração local aberta neste navegador");
  }

  function openBottleModal(positionKeyToPreselect: string | null = null) {
    setPreferredPositionKey(positionKeyToPreselect);
    setRegistrationSearch({ query: "", ean: "" });
    setShowAddBottle(true);
  }

  function registerFromSearch() {
    const ean = normalizeEan13(search);
    setPreferredPositionKey(null);
    setRegistrationSearch({ query: ean ? "" : search.trim(), ean: ean ?? "" });
    setShowAddBottle(true);
  }

  /** Abre o mapa na prateleira da garrafa, com a posição selecionada e rolada para a vista. */
  function openLocation(location: BottleLocation) {
    setActiveShelfId(location.shelf.id);
    setSelectedPosition(location.key);
    setView("map");
    window.setTimeout(() => {
      document.querySelector(`[data-position-key="${CSS.escape(location.key)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 0);
  }

  function selectShelf(shelfId: string) {
    setActiveShelfId(shelfId);
    setSelectedPosition(null);
  }

  function showReadyWines() {
    setSearch(""); setCountryFilter(null); setGrapeFilter(null); setReadyOnly(true); setView("wines");
  }

  if (dataMode === "checking" || (dataMode === "local" && !store.hydrated)) return <ConnectionStateScreen title="Abrindo sua adega" message="Estamos carregando suas prateleiras." />;
  if (dataMode === "signed-out" && neonClient) {
    return <AuthScreen client={neonClient} onAuthenticated={(user) => store.loadRemoteCellar(neonClient, user)} onOpenDemo={openLocalDemo} connectionWarning={store.connectionError} />;
  }
  if (dataMode === "error") return <ConnectionErrorScreen message={store.connectionError} onOpenDemo={openLocalDemo} />;
  if (store.setupPending || (dataMode === "local" && showLocalSetup)) {
    return <CellarSetupWizard initialName={store.cellarName} local={dataMode === "local"} onClose={dataMode === "local" ? () => setShowLocalSetup(false) : undefined} onSave={completeSetup} />;
  }
  if (!activeShelf) return null;

  return (
    <div className="app-shell">
      <AppSidebar
        cellar={cellar}
        view={view}
        activeShelfId={activeShelfId}
        isRemote={isRemote}
        onSelectView={(nextView) => { setReadyOnly(false); setView(nextView); }}
        onSelectShelf={(shelfId) => { selectShelf(shelfId); setView("map"); }}
        onAddShelf={() => setShowAddShelf(true)}
        onResetExample={resetExample}
      />

      <main className="main-content" id="inicio">
        <header className="topbar">
          <div className="breadcrumbs"><span>{store.cellarName}</span><span className="breadcrumb-slash">/</span><strong>{view === "map" ? "Mapa" : view === "history" ? "Histórico" : "Vinhos"}</strong></div>
          <div className="topbar-right">
            <span className="topbar-note"><span className="status-pulse" /> {isRemote ? "Sincronizado com sua conta" : store.isDemo ? "Demonstração temporária" : "Seus dados estão neste dispositivo"}</span>
            <InstallAppButton />
            {store.isDemo ? <button type="button" className="install-app-button" onClick={store.closeLocalDemo}>Voltar ao login</button> :
              <button className="profile-button" aria-label={isRemote ? `Sair da conta ${store.accountEmail}` : "Perfil da demonstração local"} title={isRemote ? "Sair da conta" : "Demonstração local"} onClick={() => { if (isRemote) void signOut(); }}>{isRemote ? (store.accountEmail[0]?.toLocaleUpperCase("pt-BR") ?? "V") : "N"}</button>}
          </div>
        </header>

        <div className="content-wrap">
          {store.isDemo && <p className="demo-notice" role="status">Demonstração com dados fictícios. As alterações são temporárias e não são enviadas ao servidor.</p>}
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> SUA COLEÇÃO, BEM CUIDADA</div>
              <h1>{view === "map" ? "A adega, do seu jeito." : view === "history" ? "Histórico da adega." : "Seus vinhos."}</h1>
              <p>{view === "map" ? "Cada garrafa no seu lugar. Cada história à mão." : "Um olhar claro sobre tudo o que você guardou."}</p>
            </div>
            <button className="primary-button" onClick={() => openBottleModal()}><Plus size={17} /> Registrar vinho</button>
          </section>

          <CellarStatsRow stats={stats} />
          <section className="country-summary" aria-labelledby="country-summary-title">
            <h2 id="country-summary-title">Garrafas por país</h2>
            {stats.bottleCount === 0 ? <p>Cadastre garrafas para ver a distribuição por país.</p> : (
              <ul>
                {countries.countries.map((country) => <li key={country.key}><span>{country.label}</span><strong>{country.bottleCount}</strong></li>)}
                {countries.unknownCount > 0 && <li><span>País não informado</span><strong>{countries.unknownCount}</strong></li>}
              </ul>
            )}
          </section>
          <div className="drinking-shortcuts"><button type="button" onClick={showReadyWines}>Prontos para beber <span>{readyWines.length}</span></button>{readyOnly && <button type="button" onClick={() => setReadyOnly(false)}>Ver todos os vinhos</button>}</div>
          {urgentCount > 0 && <button type="button" className="drinking-warning" onClick={showReadyWines}>{urgentCount} {urgentCount === 1 ? "vinho está" : "vinhos estão"} no último ano ou após a janela de consumo. Ver vinhos</button>}

          <section className="workspace-card">
            <div className="workspace-toolbar">
              <div className="section-title-wrap">
                <div className="section-icon"><Grid2X2 size={18} /></div>
                <div><h2>{view === "map" ? "Mapa de posições" : view === "history" ? "Movimentações" : readyOnly ? "Prontos para beber" : "Encontrar vinho"}</h2><p>{view === "map" ? "Escolha uma prateleira para ver cada garrafa." : view === "history" ? "Movimentos e retiradas registrados." : `${displayedWines.length} ${displayedWines.length === 1 ? "rótulo encontrado" : "rótulos encontrados"}. Toque em uma localização para ver no mapa.`}</p></div>
              </div>
              <div className="toolbar-actions">
                <label className="search-box">
                  <Search size={16} />
                  <input ref={searchInput} value={search} onChange={(event) => {
                    const value = event.target.value;
                    setSearch(value);
                    if (normalizeEan13(value) || (view === "map" && value.trim())) {
                      setCountryFilter(null); setGrapeFilter(null); setReadyOnly(false); setView("wines");
                    }
                  }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (search.trim() && view === "map") setView("wines"); } }}
                    placeholder="Nome ou código de barras" aria-label="Buscar vinho na adega" id="cellar-search" />
                  {search && <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Limpar busca"><X size={14} /></button>}
                  {!search && <kbd>Ctrl K</kbd>}
                </label>
                <button type="button" className="secondary-button collection-scanner-button" onClick={() => setSearchScannerOpen(true)} aria-label="Ler código para encontrar vinho"><Camera size={16} /> Ler código</button>
                {view === "map" && <>
                  {dataMode === "local" && <button className="secondary-button" onClick={() => setShowLocalSetup(true)}><Settings2 size={15} /> Configurar adega</button>}
                  <button className="secondary-button" onClick={() => setEditingShelf(activeShelf)}><Pencil size={15} /> Editar prateleira</button>
                  <button className="secondary-button" onClick={() => setShowAddShelf(true)}><Settings2 size={16} /> Nova prateleira</button>
                </>}
              </div>
            </div>

            {view === "wines" && normalizeEan13(search) && <p className="barcode-search-note" role="status">Busca por código na sua adega: aparecem os vinhos aos quais este código foi associado no cadastro.</p>}
            {view === "wines" && search.trim() && !displayedWines.length && !countryFilter && !grapeFilter && !readyOnly &&
              <div className="search-registration"><button type="button" className="secondary-button" onClick={registerFromSearch}>
                <Plus size={16} /> {normalizeEan13(search) ? "Cadastrar com este código" : "Buscar este nome no cadastro"}
              </button></div>}

            {view === "map" ? (
              <CellarMap
                cellar={cellar}
                shelf={activeShelf}
                bottleByPosition={bottleByPosition}
                wineById={wineById}
                search={search}
                selectedPosition={selectedPosition}
                currentYear={currentYear}
                onSelectShelf={selectShelf}
                onSelectPosition={(key) => {
                  setSelectedPosition(key);
                  if (window.matchMedia("(max-width: 900px)").matches) {
                    window.requestAnimationFrame(() => document.querySelector(".position-panel")?.scrollIntoView({ block: "start", behavior: "smooth" }));
                  }
                }}
                panel={<PositionPanel
                  shelf={activeShelf}
                  selectedPosition={selectedPosition}
                  bottle={selectedBottle}
                  wine={selectedWine}
                  averageLabel={selectedWine ? averageLabel(selectedWine.id) : ""}
                  isRemote={isRemote}
                  currentYear={currentYear}
                  onClose={() => setSelectedPosition(null)}
                  onReview={setReviewingBottle}
                  onEditWine={setEditingWine}
                  onMove={setMovingBottle}
                  onRemove={setRemovingBottle}
                  onAddHere={openBottleModal}
                />}
              />
            ) : view === "history" ? (
              <HistoryView cellar={cellar} wineById={wineById} search={search} currentUserId={store.accountUserId} currentEmail={store.accountEmail} onReview={setReviewingBottle} />
            ) : (
              <WineList
                cellar={cellar}
                wines={displayedWines}
                countryOptions={filters.countries}
                grapeOptions={filters.grapes}
                countryFilter={countryFilter}
                grapeFilter={grapeFilter}
                onCountryFilter={setCountryFilter}
                onGrapeFilter={setGrapeFilter}
                averageLabel={averageLabel}
                onOpenLocation={openLocation}
                onAddWine={() => openBottleModal()}
                onEditWine={setEditingWine}
                currentYear={currentYear}
              />
            )}
          </section>

          <footer className="page-footer"><span>Feito para cuidar bem do que vale a pena guardar.</span><span>Wine data powered by <a href="https://elid.wine" target="_blank" rel="noreferrer">ELID.wine</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></span></footer>
        </div>
      </main>

      {showAddBottle && <AddBottleFlow shelves={cellar.shelves} wines={cellar.wines} bottles={cellar.bottles} neonClient={neonClient} canIdentify={isRemote} initialShelfId={activeShelf.id} initialPositionKey={preferredPositionKey}
        initialQuery={registrationSearch.query} initialEan={registrationSearch.ean}
        onClose={() => { setShowAddBottle(false); setPreferredPositionKey(null); setRegistrationSearch({ query: "", ean: "" }); }} onSave={addBottles} />}
      {searchScannerOpen && <BarcodeScanner onCancel={() => setSearchScannerOpen(false)} onDetected={(ean13) => { setSearchScannerOpen(false); setSearch(ean13); setCountryFilter(null); setGrapeFilter(null); setReadyOnly(false); setView("wines"); }} />}
      {showAddShelf && <ShelfEditor onClose={() => setShowAddShelf(false)} onSave={addShelf} />}
      {reviewingBottle && <ReviewModal bottleName={wineById.get(reviewingBottle.wineId)?.name ?? "Garrafa"} review={(cellar.reviews ?? []).find(item => item.bottleId === reviewingBottle.id)} onClose={() => setReviewingBottle(null)} onSave={(rating, comment) => saveReview(reviewingBottle, rating, comment)} />}
      {movingBottle && <MoveBottleModal cellar={cellar} bottle={movingBottle} onClose={() => setMovingBottle(null)} onSave={(target, occupant) => moveBottle(movingBottle, target, occupant)} />}
      {removingBottle && <RemoveBottleModal wineName={wineById.get(removingBottle.wineId)?.name ?? "Garrafa"}
        location={`${cellar.shelves.find(shelf => shelf.id === removingBottle.shelfId)?.name ?? "Prateleira"} · Linha ${removingBottle.row} · Coluna ${removingBottle.column}`}
        onClose={() => setRemovingBottle(null)} onRemove={reason => removeBottle(removingBottle, reason)}
        onReview={() => { setReviewingBottle(removingBottle); setRemovingBottle(null); }} />}
      {editingWine && <WineEditor key={editingWine.id} wine={editingWine} shelves={cellar.shelves} bottles={cellar.bottles} onClose={() => setEditingWine(null)} onSave={(draft) => updateWine(editingWine.id, draft)} />}
      {editingShelf && <ShelfEditor key={editingShelf.id} shelf={editingShelf} onClose={() => setEditingShelf(null)} onSave={(shelf) => updateShelf(editingShelf.id, shelf)} />}
      {toast && <div className="toast-message" role="status"><span><Check size={15} /></span>{toast}</div>}
    </div>
  );
}
