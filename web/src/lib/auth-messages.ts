export function isAuthConnectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { status?: unknown; message?: unknown };
  return value.status === 0 || /failed to fetch|fetch failed|network|connection|load failed/i.test(String(value.message ?? ""));
}

export function authMessage(error: unknown): string {
  const value = typeof error === "object" && error !== null ? error as { code?: unknown; message?: unknown; status?: unknown } : {};
  const code = String(value.code ?? "").toLowerCase();
  const message = String(value.message ?? "").toLowerCase();
  if (code.includes("invalid_email_or_password") || code.includes("invalid_credentials") || /invalid (email|credentials|password)/.test(message)) return "E-mail ou senha incorretos. Confira e tente novamente.";
  if (code.includes("email_not_verified") || /email.*not verified/.test(message)) return "Confirme seu e-mail antes de entrar.";
  if (code.includes("too_many") || value.status === 429) return "Muitas tentativas. Aguarde um pouco e tente novamente.";
  if (code.includes("token") || /expired|invalid token/.test(message)) return "Este link é inválido ou expirou. Solicite outro link.";
  if (code.includes("password") && /short|length|weak/.test(code + " " + message)) return "Use uma senha com pelo menos 8 caracteres.";
  if (value.status === 0 || /fetch|network|connection/.test(message)) return "Não foi possível conectar. Confira sua internet e tente novamente.";
  if (code.includes("already_exists") || /already (registered|exists)/.test(message)) return "Este e-mail já pode ter uma conta. Tente entrar ou recuperar a senha.";
  return "Não foi possível concluir a operação. Tente novamente.";
}
