"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Wine } from "lucide-react";
import { authMessage } from "@/lib/auth-messages";
import { createNeonPasswordClient, hasNeonConfig } from "@/lib/neon/client";

export function ResetPasswordForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(() => params.get("token"));
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // Keep the one-time token in memory and remove it from the address bar.
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy || done) return;
    if (password !== confirmation) { setError("As senhas precisam ser iguais."); return; }
    setError(""); setBusy(true);
    try {
      const { error: resetError } = await createNeonPasswordClient().auth.resetPassword({ newPassword: password, token });
      if (resetError) throw resetError;
      setToken(null);
      setPassword(""); setConfirmation(""); setDone(true);
    } catch (cause) { setError(authMessage(cause)); }
    finally { setBusy(false); }
  }

  return <main className="auth-screen">
    <section className="auth-card">
      <div className="auth-emblem"><Wine size={23} /></div>
      <h1>{done ? "Senha atualizada" : "Definir nova senha"}</h1>
      {!hasNeonConfig ? <p className="auth-intro">A recuperação de senha está indisponível neste ambiente.</p>
        : done ? <p className="auth-success" role="status">Sua senha foi atualizada. Entre com a nova senha.</p>
        : !token ? <p className="auth-error" role="alert">Este link é inválido ou expirou. Solicite outro link na tela de entrada.</p>
        : <form className="auth-form" onSubmit={submit}>
          <label className="field"><span>Nova senha</span><input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} required /></label>
          <label className="field"><span>Confirmar nova senha</span><input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)} required /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary-button auth-submit" disabled={busy}>{busy ? "Salvando…" : "Salvar nova senha"}</button>
        </form>}
      <Link className="auth-forgot" href="/">Voltar para entrar</Link>
    </section>
  </main>;
}
