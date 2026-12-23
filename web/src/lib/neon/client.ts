import { createClient } from "@neon/neon-js/supabase";
import { createClient as createBetterAuthClient } from "@neon/neon-js";

const databaseUrl = process.env.NEXT_PUBLIC_NEON_DATABASE_URL;

export const hasNeonConfig = Boolean(databaseUrl);

export function createNeonBrowserClient() {
  if (!databaseUrl) {
    throw new Error("Configure NEXT_PUBLIC_NEON_DATABASE_URL para conectar ao Neon.");
  }

  return createClient(databaseUrl);
}

export type NeonBrowserClient = ReturnType<typeof createNeonBrowserClient>;

/** Better Auth exposes the token-based password reset endpoint. */
export function createNeonPasswordClient() {
  if (!databaseUrl) throw new Error("A recuperação de senha está indisponível.");
  return createBetterAuthClient(databaseUrl);
}
