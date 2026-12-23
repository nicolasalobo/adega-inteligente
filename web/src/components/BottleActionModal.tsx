"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import type { Bottle, CellarState } from "@/lib/cellar";
import { planMoveToTarget, type MoveTarget } from "@/lib/move";
import { MAX_REMOVAL_REASON_LENGTH } from "@/lib/stats";

function ModalFrame({ title, onClose, busy, children }: {
  title: string; onClose: () => void; busy: boolean; children: ReactNode;
}) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="modal-card bottle-action-modal" role="dialog" aria-modal="true" aria-labelledby="bottle-action-title"
      onKeyDown={event => { if (event.key === "Escape" && !busy) onClose(); }}>
      <div className="modal-heading"><div><span className="modal-kicker">MOVIMENTAÇÃO</span><h2 id="bottle-action-title">{title}</h2></div>
        <button className="icon-button modal-close" aria-label="Fechar" onClick={onClose} disabled={busy}><X size={18} /></button></div>
      {children}
    </section>
  </div>;
}

export function MoveBottleModal({ cellar, bottle, onClose, onSave }: {
  cellar: CellarState; bottle: Bottle; onClose: () => void;
  onSave: (target: MoveTarget, occupant?: Bottle) => Promise<void>;
}) {
  const source = cellar.shelves.find(shelf => shelf.id === bottle.shelfId);
  const [shelfId, setShelfId] = useState(bottle.shelfId);
  const [row, setRow] = useState(bottle.row);
  const [column, setColumn] = useState(bottle.column);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shelf = cellar.shelves.find(item => item.id === shelfId);
  const wineName = (id: string) => cellar.wines.find(wine => wine.id === id)?.name ?? "Garrafa";
  const plan = source && shelf ? planMoveToTarget(cellar, bottle, source, { shelf, row, column }) : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!plan?.ok) return;
    setBusy(true); setError("");
    try { await onSave(plan.target, plan.occupant); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível mover a garrafa."); }
    finally { setBusy(false); }
  }
  return <ModalFrame title="Mover garrafa" onClose={onClose} busy={busy}>
    <p>{wineName(bottle.wineId)} · {source?.name} · Linha {bottle.row} · Coluna {bottle.column}</p>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label className="field full"><span>Prateleira de destino</span><select autoFocus value={shelfId} disabled={busy} onChange={event => {
          setShelfId(event.target.value); setRow(1); setColumn(1); setError("");
        }}>{cellar.shelves.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="field"><span>Linha de destino</span><select value={row} disabled={busy} onChange={event => { setRow(Number(event.target.value)); setError(""); }}>
          {Array.from({ length: shelf?.rows ?? 0 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select></label>
        <label className="field"><span>Coluna de destino</span><select value={column} disabled={busy} onChange={event => { setColumn(Number(event.target.value)); setError(""); }}>
          {Array.from({ length: shelf?.columns ?? 0 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select></label>
      </div>
      {plan && !plan.ok && <p className="action-note" role="status">{plan.message}</p>}
      {plan?.ok && plan.occupant && <p className="action-note">A posição contém {wineName(plan.occupant.wineId)}. Ao confirmar, as duas garrafas trocarão de lugar.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" className="text-button" onClick={onClose} disabled={busy}>Cancelar</button>
        <button className="primary-button" disabled={busy || !plan?.ok}>{busy ? "Salvando…" : plan?.ok && plan.occupant ? "Confirmar troca" : "Confirmar movimento"}</button></div>
    </form>
  </ModalFrame>;
}

export function RemoveBottleModal({ wineName, location, onClose, onRemove, onReview }: {
  wineName: string; location: string; onClose: () => void; onRemove: (reason: string) => Promise<void>; onReview: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || removed) return;
    setBusy(true); setError("");
    try { await onRemove(reason); setRemoved(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível retirar a garrafa."); }
    finally { setBusy(false); }
  }
  return <ModalFrame title={removed ? "Garrafa retirada" : "Retirar garrafa"} onClose={onClose} busy={busy}>
    {removed ? <>
      <p><Check size={16} /> A posição foi liberada. Se quiser, avalie o vinho agora.</p>
      <div className="modal-actions"><button className="text-button" onClick={onClose}>Concluir sem avaliar</button><button className="primary-button" onClick={onReview}>Avaliar vinho</button></div>
    </> : <form onSubmit={submit}>
      <p>{wineName} · {location}</p>
      <label className="field full"><span>Motivo da retirada (opcional)</span><textarea value={reason} maxLength={MAX_REMOVAL_REASON_LENGTH} onChange={event => setReason(event.target.value)} placeholder="Ex.: vinho aberto" disabled={busy} /></label>
      <p className="action-note">A posição será liberada e a retirada ficará no histórico.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions"><button autoFocus type="button" className="text-button" onClick={onClose} disabled={busy}>Cancelar</button><button className="primary-button" disabled={busy}>{busy ? "Retirando…" : "Confirmar retirada"}</button></div>
    </form>}
  </ModalFrame>;
}
