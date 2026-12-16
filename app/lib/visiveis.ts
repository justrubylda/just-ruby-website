import "server-only";
import { lerConfig, temBaseDados } from "@/app/gestao/lib/db";
import { casaEm, todasAsCasas, type Casa } from "@/app/site";

// Que casas aparecem no site (menus, lista de alojamentos, página inicial, formulário geral,
// sitemap e Google). Escolhe-se em /gestao/alojamentos ("Visível no site"); fica na tabela
// config, chave "casas_ocultas" (lista de slugs). Enquanto não se gravar nada, vale o
// "omitida" de app/site.ts (o Torras começa oculto). Uma casa oculta continua a ter página,
// só por link direto, com indicação ao Google para não a mostrar.

export const CHAVE_OCULTAS = "casas_ocultas";

export const ocultasPorOmissao = () => todasAsCasas.filter((c) => c.omitida).map((c) => c.slug);

export async function slugsOcultos(): Promise<Set<string>> {
  if (!temBaseDados()) return new Set(ocultasPorOmissao());
  try {
    const v = await lerConfig(CHAVE_OCULTAS);
    if (v == null) return new Set(ocultasPorOmissao());
    const lista = JSON.parse(v);
    return new Set(Array.isArray(lista) ? lista.map(String) : ocultasPorOmissao());
  } catch (e) {
    console.error("[visiveis] não consegui ler as casas ocultas", e);
    return new Set(ocultasPorOmissao());
  }
}

/** Casas visíveis no site, na língua pedida. */
export async function casasVisiveis(l: "pt" | "en" | "es" | "fr" = "pt"): Promise<Casa[]> {
  const ocultas = await slugsOcultos();
  return todasAsCasas.filter((c) => !ocultas.has(c.slug)).map((c) => casaEm(c, l));
}

export async function casaOculta(slug: string) {
  return (await slugsOcultos()).has(slug);
}
