"use client";

import { Download, Share, X } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const PwaContext = createContext<{ installed: boolean; prompt: InstallPrompt | null; clearPrompt: () => void }>({
  installed: false, prompt: null, clearPrompt: () => {},
});

export function PwaProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const updateDisplay = () => setInstalled(displayMode.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const onPrompt = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    updateDisplay();
    displayMode.addEventListener("change", updateDisplay);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => { /* O app continua disponível online. */ });
    }
    return () => {
      displayMode.removeEventListener("change", updateDisplay);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return <PwaContext.Provider value={{ installed, prompt, clearPrompt: () => setPrompt(null) }}>{children}</PwaContext.Provider>;
}

export function InstallAppButton() {
  const { installed, prompt, clearPrompt } = useContext(PwaContext);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (!showHelp) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setShowHelp(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [showHelp]);

  async function install() {
    if (!prompt) { setShowHelp(true); return; }
    try { await prompt.prompt(); await prompt.userChoice; }
    catch { setShowHelp(true); }
    finally { clearPrompt(); }
  }

  if (installed) return null;
  return <>
    <button type="button" className="install-app-button" onClick={() => void install()}><Download size={16} /> <span>Instalar app</span></button>
    {showHelp && <div className="modal-backdrop" role="presentation">
      <section className="modal-card install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title">
        <div className="modal-heading"><div><span className="modal-kicker">ACESSO NO CELULAR</span><h2 id="install-help-title">Instalar a adega</h2></div>
          <button type="button" className="icon-button modal-close" aria-label="Fechar" onClick={() => setShowHelp(false)}><X size={18} /></button></div>
        <p><strong>Android ou Chrome</strong> Abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.</p>
        <p><strong>iPhone ou iPad</strong> No Safari, toque em <Share size={15} aria-label="Compartilhar" /> Compartilhar e depois em “Adicionar à Tela de Início”.</p>
        <button type="button" className="primary-button" onClick={() => setShowHelp(false)}>Entendi</button>
      </section>
    </div>}
  </>;
}
