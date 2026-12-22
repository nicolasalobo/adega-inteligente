import type { NextConfig } from "next";

// Uma publicação real sem banco cairia silenciosamente na demonstração local.
// Também impede apontar o ambiente de clientes para a branch de desenvolvimento.
if (process.env.VERCEL_ENV === "production") {
  const publicUrl = process.env.NEXT_PUBLIC_NEON_DATABASE_URL?.trim();
  let endpoint: URL;
  try {
    if (!publicUrl) throw new Error("missing");
    endpoint = new URL(publicUrl);
  } catch {
    throw new Error("A publicação de produção exige NEXT_PUBLIC_NEON_DATABASE_URL válida para o banco de produção.");
  }
  if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".neon.tech") || endpoint.username || endpoint.password) {
    throw new Error("A URL pública de produção deve ser um endpoint Neon em HTTPS, sem credenciais.");
  }
  if (/^ep-rough-wave-besels84(?:-pooler)?\./.test(endpoint.hostname)) {
    throw new Error("A publicação de produção não pode usar o banco de desenvolvimento.");
  }
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
