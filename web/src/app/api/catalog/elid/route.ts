import { searchElid } from "@/lib/elid-catalog";
import { consumeIdentificationQuota } from "@/lib/identification/providers";
import { getAuthenticatedNeonRequest } from "@/lib/neon/server-auth";

export async function GET(request: Request) {
  const authenticated = await getAuthenticatedNeonRequest(request);
  if (!authenticated) return Response.json({ error: "Entre na sua conta para pesquisar no catálogo." }, { status: 401 });
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 160) return Response.json({ error: "Digite entre 2 e 160 caracteres para pesquisar." }, { status: 400 });
  try {
    if (!await consumeIdentificationQuota(authenticated, "barcode")) return Response.json({ error: "Limite de consultas atingido. Tente novamente mais tarde." }, { status: 429 });
  } catch {
    return Response.json({ error: "Não foi possível verificar o limite de consultas." }, { status: 503 });
  }
  try {
    return Response.json({ results: await searchElid(query) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "O catálogo está indisponível. Tente novamente ou preencha a ficha manualmente." }, { status: 502 });
  }
}
