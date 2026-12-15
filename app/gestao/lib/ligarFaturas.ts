import "server-only";
import { get } from "@vercel/blob";
import { dadosDoFornecedorPeloNif } from "./contas";
import { sql } from "./db";
import { lerFatura } from "./lerFatura";

// Faturas carregadas que o site não conseguiu ler (digitalização ou foto fraca): a despesa fica
// com o ficheiro mas sem data/total. Quando a mesma fatura chega por outro lado (importação do
// e-Fatura, CentralGest, Outlook), a despesa registada é completada com este ficheiro e a
// incompleta desaparece — sem o Bruno ter de fazer nada. Regra: só se liga com prova forte (o nº
// do documento E o total da fatura registada aparecem no texto lido); na dúvida, não se liga.

/** O texto já lido de uma fatura incompleta; se ainda não estiver guardado, lê agora o ficheiro. */
async function textoDe(id: number, ficheiro: string): Promise<string> {
  try {
    const caminho = ficheiro.replace(/^blob:/, "");
    const f = await get(caminho, { access: "private" });
    if (!f || f.statusCode !== 200) return "";
    const bytes = new Uint8Array(await new Response(f.stream).arrayBuffer());
    const lida = await lerFatura(bytes, f.blob.contentType || "", null, dadosDoFornecedorPeloNif);
    const texto = lida.textoLido.trim();
    await sql()`update despesas set texto_lido = ${texto || " "} where id = ${id}`;
    return texto;
  } catch {
    return "";
  }
}

/** Final do nº do documento (ex.: "29713" de "FS 1Z2601/29713"), com pelo menos 3 algarismos. */
const fimDoDocumento = (doc: string | null) => (doc ?? "").match(/(\d{3,})\D*$/)?.[1] ?? null;

export function temDocumentoETotal(texto: string, documento: string | null, total: number): boolean {
  const plano = texto.replace(/\s+/g, " ");
  const fim = fimDoDocumento(documento);
  if (!fim || !(total > 0)) return false;
  const temDoc = new RegExp(`(^|\\D)${fim}(\\D|$)`).test(plano);
  const v = total.toFixed(2).replace(".", "[.,]");
  const temTotal = new RegExp(`(^|[^\\d,.])${v}(\\D|$)`).test(plano);
  return temDoc && temTotal;
}

/** Liga as faturas carregadas e ilegíveis às despesas registadas sem ficheiro. `lerNovas` limita
 * quantos ficheiros ainda sem texto guardado se leem nesta passagem (cada um demora segundos). */
export async function ligarFaturasIlegiveis(lerNovas = 3): Promise<number> {
  const incompletas = (await sql()`select id, ficheiro, texto_lido from despesas
    where origem = 'upload' and ficheiro like 'blob:%' and (data is null or total = 0)
    order by id`) as unknown as { id: number; ficheiro: string; texto_lido: string | null }[];
  if (!incompletas.length) return 0;
  const registadas = (await sql()`select id, documento, total from despesas
    where (ficheiro is null or ficheiro = '') and documento is not null and total > 0
      and coalesce(origem, '') <> 'upload'`) as unknown as { id: number; documento: string; total: string | number }[];
  if (!registadas.length) return 0;
  let ligadas = 0;
  const usadas = new Set<number>();
  for (const d of incompletas) {
    let texto = d.texto_lido ?? "";
    if (d.texto_lido == null) {
      if (lerNovas <= 0) continue;
      lerNovas--;
      texto = await textoDe(d.id, d.ficheiro);
    }
    if (!texto.trim()) continue;
    const certas = registadas.filter((r) => !usadas.has(r.id) && temDocumentoETotal(texto, r.documento, Number(r.total)));
    if (certas.length !== 1) continue;
    const r = certas[0];
    usadas.add(r.id);
    await sql()`update despesas set ficheiro = ${d.ficheiro}, texto_lido = ${texto}, atualizado_em = now() where id = ${r.id}`;
    await sql()`delete from despesas where id = ${d.id}`;
    ligadas++;
  }
  return ligadas;
}
