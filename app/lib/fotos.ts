import "server-only";
import { garantirTabelas, sql, temBaseDados } from "@/app/gestao/lib/db";
import { todasAsCasas as casas, type Casa, type Foto } from "@/app/site";

// Fotos públicas das casas. Quando o Bruno escolhe as fotos em /gestao/fotos, ficam na tabela
// fotos_casa (ordem, visível, cartão da página inicial). Sem nada gravado para uma casa (ou sem
// base de dados), o site continua a usar as fotos fixas de app/site.ts.

export type FotoGestao = Foto & {
  id: number;
  casa: string;
  ordem: number;
  visivel: boolean;
  cartao: boolean;
  carregada: boolean;
};

export async function listarFotosGestao(): Promise<FotoGestao[]> {
  await garantirTabelas();
  return (await sql()`select id, casa, src, alt, en, es, fr, ordem, visivel, cartao, carregada
    from fotos_casa order by casa, ordem, id`) as unknown as FotoGestao[];
}

/** Na primeira vez que se abre a página Fotos, copia as fotos fixas de cada casa para a tabela,
 * para poderem ser reordenadas ou escondidas. Não volta a copiar depois disso. */
export async function importarFotosFixas() {
  await garantirTabelas();
  const db = sql();
  for (const c of casas) {
    const [{ n }] = await db`select count(*)::int as n from fotos_casa where casa = ${c.slug}`;
    if (n > 0) continue;
    for (const [i, f] of c.fotos.entries()) {
      await db`insert into fotos_casa (casa, src, alt, en, es, fr, ordem)
        values (${c.slug}, ${f.src}, ${f.alt}, ${f.en}, ${f.es}, ${f.fr}, ${i})
        on conflict (casa, src) do nothing`;
    }
  }
}

type Escolha = { fotos: Foto[]; cartao: string[] };

async function escolhas(): Promise<Record<string, Escolha>> {
  if (!temBaseDados()) return {};
  try {
    const linhas = await listarFotosGestao();
    const out: Record<string, Escolha> = {};
    for (const f of linhas) {
      if (!f.visivel) continue;
      const e = (out[f.casa] ??= { fotos: [], cartao: [] });
      const foto = { src: f.src, alt: f.alt, en: f.en || f.alt, es: f.es || f.alt, fr: f.fr || f.alt };
      e.fotos.push(foto);
      if (f.cartao) e.cartao.push(f.src);
    }
    // uma casa com linhas mas todas escondidas fica sem fotos (mostra o painel de pedra)
    for (const c of new Set(linhas.map((f) => f.casa))) out[c] ??= { fotos: [], cartao: [] };
    return out;
  } catch (e) {
    console.error("[fotos] não consegui ler as fotos escolhidas", e);
    return {};
  }
}

/** Troca as fotos de cada casa (já traduzida com casaEm) pelas escolhidas na gestão. */
export async function comFotosEscolhidas<T extends Casa>(lista: T[], l: "pt" | "en" | "es" | "fr" = "pt"): Promise<T[]> {
  const e = await escolhas();
  return lista.map((c) => {
    const escolha = e[c.slug];
    if (!escolha) return c;
    return { ...c, fotos: escolha.fotos.map((f) => ({ ...f, alt: l === "pt" ? f.alt : f[l] })) };
  });
}

/** Fotos marcadas para o cartão da página inicial (src), por casa. Vazio = escolha automática. */
export async function fotosCartaoEscolhidas(): Promise<Record<string, string[]>> {
  const e = await escolhas();
  return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.cartao]));
}
