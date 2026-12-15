"use server";

import { createHash } from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirSessao } from "./lib/acesso";
import { sql } from "./lib/db";
import { lerFatura } from "./lib/lerFatura";
import { ligarFaturasIlegiveis } from "./lib/ligarFaturas";
import { lerFicheiro } from "./lib/ficheiros";
import { ePdf, lerExtratoPdf } from "./lib/extratoPdf";
import { numero } from "./lib/importar";
import { listarAlojamentos } from "./lib/reservas";
import {
  apagarDespesa,
  apagarRegra,
  atualizarDespesa,
  atualizarMovimento,
  chaveDespesa,
  classificar,
  conciliarContas,
  criarDespesa,
  criarRegra,
  dadosDoFornecedorPeloNif,
  folhaDeTexto,
  importarContas,
  listarDespesas,
  marcarAtDespesa,
  marcarFechoMes,
  obterDespesa,
  obterDespesaPelaChave,
  type PassoFechoMes,
  type RelatorioContas,
} from "./lib/contas";
import { CLASSES, ESTADOS_DESPESA, GERAL, NIF_EMPRESA, RECEBIDO_POR, sugerirTextoRegra, type Classe, type EstadoDespesa } from "./lib/contas-comum";

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v || null;
};
const num = (f: FormData, k: string) => numero(f.get(k));
const atualizar = () => revalidatePath("/gestao", "layout");

// ---------- importar (extrato, faturas, folha de acerto, linhas coladas) ----------

export async function importarContasAcao(_: RelatorioContas | null, f: FormData): Promise<RelatorioContas> {
  await exigirSessao();
  const casas = (await listarAlojamentos()).map((a) => a.nome);
  try {
    const ficheiro = f.get("ficheiro");
    const colado = String(f.get("colado") ?? "").trim();
    let r: RelatorioContas;
    if (ficheiro instanceof File && ficheiro.size > 0) {
      const buf = Buffer.from(await ficheiro.arrayBuffer());
      // o extrato do Millennium também pode vir em PDF
      r = await importarContas(ePdf(buf) ? await lerExtratoPdf(buf) : lerFicheiro(buf), casas, ficheiro.name);
      // guarda o ficheiro original (ex.: o CSV exportado do e-Fatura), com o período no nome
      if (r.ok && r.faturas) {
        try {
          const per = r.periodo ? `${r.periodo.de}_a_${r.periodo.ate}` : new Date().toISOString().slice(0, 10);
          const nome = ficheiro.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "faturas.csv";
          const caminho = `importacoes-faturas/${per}_${nome}`;
          await put(caminho, buf, { access: "private", addRandomSuffix: true, contentType: ficheiro.type || undefined });
          r.linhas.push(`Ficheiro guardado (${r.periodo ? `período ${r.periodo.de.split("-").reverse().join("/")} a ${r.periodo.ate.split("-").reverse().join("/")}` : "sem datas"}) — está na lista "Ficheiros importados" desta página.`);
        } catch (e) {
          r.linhas.push(`Atenção: as faturas foram importadas, mas o ficheiro não ficou guardado (${(e as Error).message}).`);
        }
      }
    } else if (colado) {
      r = await importarContas([folhaDeTexto(colado)], casas, "colado");
    } else return { ok: false, titulo: "Escolha um ficheiro ou cole as linhas.", linhas: [] };
    atualizar();
    return r;
  } catch (e) {
    return { ok: false, titulo: (e as Error).message, linhas: [] };
  }
}

export async function conferirContasAcao(): Promise<RelatorioContas> {
  await exigirSessao();
  const n = await classificar();
  const c = await conciliarContas();
  atualizar();
  return { ok: true, titulo: "Conferência feita.", linhas: [`${n} movimento(s) classificados pelas regras.`, ...c.linhas] };
}

// ---------- despesas ----------

/** Lê o ficheiro já carregado no Vercel Blob e tira dele, sem nenhuma IA (só leitura do texto
 * do PDF ou OCR local da foto), os campos que der para reconhecer com confiança. Nunca atira
 * erro: se algo falhar (ficheiro ilegível, sem texto, etc.) devolve tudo em branco e a despesa
 * fica só com o ficheiro anexado, como antes. */
async function camposDoFicheiroCarregado(caminho: string, qrDoNavegador?: string | null, lidos?: { bytes: Uint8Array; tipo: string } | null) {
  try {
    const f = lidos ?? (await bytesDoBlob(caminho));
    if (!f) return null;
    return await lerFatura(f.bytes, f.tipo, qrDoNavegador ?? null, dadosDoFornecedorPeloNif);
  } catch {
    return null;
  }
}

async function bytesDoBlob(caminho: string): Promise<{ bytes: Uint8Array; tipo: string } | null> {
  try {
    const ficheiro = await get(caminho, { access: "private" });
    if (!ficheiro || ficheiro.statusCode !== 200) return null;
    return { bytes: new Uint8Array(await new Response(ficheiro.stream).arrayBuffer()), tipo: ficheiro.blob.contentType || "" };
  } catch {
    return null;
  }
}

const resumo = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Procura no Blob outro ficheiro de fatura exatamente igual (mesmos bytes) a este: o mesmo
 * talão enviado duas vezes. Só abre os que têm o mesmo tamanho, por isso é rápido. */
async function copiaIgualGuardada(caminho: string, bytes: Uint8Array): Promise<string | null> {
  try {
    const meu = resumo(bytes);
    let cursor: string | undefined;
    do {
      const r = await list({ prefix: "faturas-despesas/", cursor, limit: 1000 });
      for (const b of r.blobs) {
        if (b.pathname === caminho || b.size !== bytes.length) continue;
        const outro = await bytesDoBlob(b.pathname);
        if (outro && resumo(outro.bytes) === meu) return b.pathname;
      }
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
  } catch {
    // sem acesso à lista — segue sem esta verificação
  }
  return null;
}

/** Fatura já registada (ex.: importada do e-Fatura) mas ainda sem ficheiro: com a data lida, procura
 * uma despesa desse dia, sem ficheiro, cujo nº de documento (a parte final, ex.: "29713" de
 * "FS 1Z2601/29713") ou cujo total aparece no texto lido. Só aceita se houver uma única. */
async function despesaRegistadaSemFicheiro(data: string | null, texto: string): Promise<number | null> {
  if (!data || !texto.trim()) return null;
  const candidatas = (await sql()`select id, documento, total from despesas
    where data = ${data} and (ficheiro is null or ficheiro = '')`) as unknown as { id: number; documento: string | null; total: string | number | null }[];
  const plano = texto.replace(/\s+/g, " ");
  const certas = candidatas.filter((c) => {
    const fim = (c.documento ?? "").match(/(\d{3,})\D*$/)?.[1];
    if (fim && new RegExp(`(^|\\D)${fim}(\\D|$)`).test(plano)) return true;
    const t = c.total != null ? Number(c.total) : null;
    if (t != null && t > 0) {
      const v = t.toFixed(2);
      return new RegExp(`(^|[^\\d,.])(${v.replace(".", "[.,]")})(\\D|$)`).test(plano);
    }
    return false;
  });
  return certas.length === 1 ? certas[0].id : null;
}

/** Cria uma despesa "Pendente" por cada ficheiro já carregado para o Vercel Blob (foto tirada
 * ou ficheiro escolhido em "Tirar foto / ficheiro"). O próprio site lê a fatura (texto do PDF
 * ou OCR da foto, sem IA) e preenche já o que conseguir reconhecer com confiança — o Bruno só
 * precisa de abrir e completar o que ficar em branco.
 *
 * Antes de criar, verifica se esta fatura já foi carregada (mesma chave de duplicados usada em
 * toda a parte — NIF+nº, nº+valor, ou data+valor+fornecedor): se já existir uma despesa igual,
 * não cria outra. Quando a despesa já existente ainda não tinha ficheiro anexado (por ex., veio
 * de uma importação do extrato/CentralGest), aproveita e anexa-lhe este ficheiro; quando já
 * tinha, o ficheiro agora carregado é a seguir apagado do Blob, para não ficar lá sozinho sem
 * despesa associada. Uma fatura sem dados suficientes para ter chave (sem nº, data ou total
 * reconhecidos) não há como comparar — cria-se sempre, como antes. */
export async function criarDespesasUploadAcao(f: FormData): Promise<{ ok: boolean; criadas: number; duplicadas: number }> {
  await exigirSessao();
  let lista: { caminho: string; nome: string; qr?: string | null }[] = [];
  try {
    lista = JSON.parse(String(f.get("ficheiros") ?? "[]"));
  } catch {
    return { ok: false, criadas: 0, duplicadas: 0 };
  }
  let criadas = 0;
  let duplicadas = 0;
  for (const item of lista) {
    if (!item?.caminho || !String(item.caminho).startsWith("faturas-despesas/")) continue;
    const notaFicheiro = item.nome ? `Ficheiro enviado do site: ${item.nome}` : null;
    // 1.º cria já a despesa só com o ficheiro, ANTES de ler a fatura. Ler uma digitalização (QR e
    // OCR) pode demorar ou falhar; se o servidor caísse a meio, o ficheiro ficava guardado mas
    // "sem despesa associada". Assim, no pior caso, fica uma despesa Pendente por completar.
    const id = await criarDespesa({
      total: 0,
      pago_por: "Empresa",
      estado: "Pendente",
      nif_cliente: NIF_EMPRESA,
      ficheiro: `blob:${item.caminho}`,
      notas: notaFicheiro,
      origem: "upload",
    });
    // 2.º o mesmo ficheiro já tinha sido enviado (mesmos bytes)? Se já tem despesa, esta cópia
    // não fica; se a cópia antiga ficou solta (sem despesa), apaga-se a antiga e fica esta.
    const lidos = await bytesDoBlob(item.caminho);
    const igual = lidos ? await copiaIgualGuardada(item.caminho, lidos.bytes) : null;
    if (igual) {
      const [dona] = (await sql()`select id from despesas where ficheiro = ${`blob:${igual}`} limit 1`) as unknown as { id: number }[];
      if (dona) {
        await apagarDespesa(id);
        await apagarFicheiroBlob(item.caminho);
        duplicadas++;
        continue;
      }
      await apagarFicheiroBlob(igual);
    }
    // 3.º lê a fatura e completa a despesa com o que se reconheceu.
    const campos = await camposDoFicheiroCarregado(item.caminho, typeof item.qr === "string" ? item.qr : null, lidos);
    const chave = chaveDespesa({
      fornecedor: campos?.fornecedor ?? undefined,
      nif_fornecedor: campos?.nif_fornecedor ?? undefined,
      documento: campos?.documento ?? undefined,
      total: campos?.total ?? undefined,
      data: campos?.data ?? undefined,
    });
    const existente = chave ? await obterDespesaPelaChave(chave) : null;
    if (existente && existente.id !== id) {
      // fatura já carregada antes: não fica duplicada
      await apagarDespesa(id);
      duplicadas++;
      if (!existente.ficheiro) {
        await atualizarDespesa(existente.id, { ficheiro: `blob:${item.caminho}` });
      } else {
        await apagarFicheiroBlob(item.caminho);
      }
      continue;
    }
    // 4.º sem chave, mas a fatura já está registada sem ficheiro (ex.: veio do e-Fatura)? Liga-a.
    const registada = !existente && campos ? await despesaRegistadaSemFicheiro(campos.data, campos.textoLido) : null;
    if (registada && registada !== id) {
      await apagarDespesa(id);
      await atualizarDespesa(registada, { ficheiro: `blob:${item.caminho}` });
      duplicadas++;
      continue;
    }
    if (campos) {
      await atualizarDespesa(id, {
        total: campos.total ?? 0,
        data: campos.data ?? null,
        fornecedor: campos.fornecedor ?? null,
        nif_fornecedor: campos.nif_fornecedor ?? null,
        documento: campos.documento ?? null,
        iva: campos.iva ?? null,
        categoria: campos.categoria ?? null,
        cidade: campos.cidade ?? null,
        notas: [notaFicheiro, campos.notasIva].filter(Boolean).join("\n") || null,
        texto_lido: campos.textoLido.trim() || " ",
      });
    }
    criadas++;
  }
  // uma fatura que não se leu pode já estar registada (e-Fatura): liga-a sozinha, se houver prova
  if (criadas) await ligarFaturasIlegiveis(0).catch(() => 0);
  atualizar();
  return { ok: criadas > 0 || duplicadas > 0, criadas, duplicadas };
}

/** Repara um ficheiro "sem despesa associada" na lista `/gestao/despesas/ficheiros` — faturas que
 * ficaram órfãs no Blob porque o envio foi interrompido a meio (antes da correção que cria a
 * despesa logo a seguir a cada ficheiro, uma a uma). Lê o ficheiro já guardado e cria a despesa
 * agora, com o mesmo caminho (reconciliação, não um novo envio). */
export async function criarDespesaDoFicheiroOrfaoAcao(f: FormData) {
  await exigirSessao();
  const caminho = txt(f, "caminho");
  const nome = txt(f, "nome");
  if (!caminho || !caminho.startsWith("faturas-despesas/")) return;
  const fd = new FormData();
  fd.set("ficheiros", JSON.stringify([{ caminho, nome: nome ?? caminho }]));
  await criarDespesasUploadAcao(fd);
  atualizar();
  redirect("/gestao/despesas/ficheiros");
}

export async function guardarDespesaAcao(_: string | null, f: FormData): Promise<string | null> {
  await exigirSessao();
  const total = num(f, "total");
  if (total == null || total === 0) return "Indique o total da fatura (negativo numa nota de crédito).";
  const fornecedor = txt(f, "fornecedor");
  if (!fornecedor) return "Indique o fornecedor.";
  const iva = num(f, "iva");
  const estado = (ESTADOS_DESPESA as readonly string[]).includes(String(f.get("estado"))) ? (String(f.get("estado")) as EstadoDespesa) : "Pendente";
  const pago_por = txt(f, "pago_por") ?? "Empresa";
  const movimento = num(f, "movimento_id");
  const dados = {
    data: txt(f, "data"),
    fornecedor,
    nif_fornecedor: txt(f, "nif_fornecedor")?.replace(/\D/g, "") || null,
    documento: txt(f, "documento"),
    nif_cliente: txt(f, "nif_cliente")?.replace(/\D/g, "") || null,
    casa: txt(f, "casa"),
    categoria: txt(f, "categoria"),
    combustivel: txt(f, "combustivel"),
    total,
    iva,
    iva_dedutivel: num(f, "iva_dedutivel"),
    base: iva != null ? Math.round((total - iva) * 100) / 100 : null,
    pago_por,
    estado: pago_por !== "Empresa" && estado === "Pago pela empresa" ? ("Por repor" as EstadoDespesa) : estado,
    movimento_id: movimento ? Math.round(movimento) : null,
    ficheiro: txt(f, "ficheiro"),
    itens: txt(f, "itens"),
    notas: txt(f, "notas"),
    cidade: txt(f, "cidade"),
  };
  const id = num(f, "id");
  if (id) await atualizarDespesa(id, dados);
  else await criarDespesa({ ...dados, origem: "manual" });
  atualizar();
  redirect(`/gestao/despesas?ano=${(dados.data ?? "").slice(0, 4) || "Todos"}`);
}

/** Apaga o ficheiro anexado a uma despesa no Vercel Blob. Nunca atira erro — se o ficheiro já
 * não existir (ou o caminho for inválido), ignora, para não impedir o resto. */
async function apagarFicheiroBlob(caminho: string | null | undefined) {
  if (!caminho || !caminho.startsWith("faturas-despesas/")) return;
  try {
    await del(caminho);
  } catch {
    // já não existia no Blob — não é motivo para falhar
  }
}

export async function apagarDespesaAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  if (id) {
    const d = await obterDespesa(id);
    if (d?.ficheiro?.startsWith("blob:")) await apagarFicheiroBlob(d.ficheiro.slice(5));
    await apagarDespesa(id);
  }
  atualizar();
  redirect("/gestao/despesas");
}

/** Apaga de vez um ficheiro de fatura carregado pelo site (Vercel Blob) e, junto com ele, a
 * despesa a que estiver ligado — ficheiro e despesa andam sempre a par. Usada na lista
 * "Ficheiros das faturas" (`/gestao/despesas/ficheiros`), onde pode não haver despesa (ficheiro
 * "sem despesa associada"): nesse caso só apaga o ficheiro. Usada também na página de cada
 * despesa (com "redirecionar", já que a despesa deixa de existir depois). */
export async function apagarFicheiroAcao(f: FormData) {
  await exigirSessao();
  const caminho = txt(f, "caminho");
  const redirecionar = txt(f, "redirecionar");
  if (!caminho || !caminho.startsWith("faturas-despesas/")) {
    if (redirecionar) redirect(redirecionar);
    return;
  }
  let despesaId = num(f, "despesa_id");
  if (!despesaId) {
    const despesas = await listarDespesas();
    despesaId = despesas.find((d) => d.ficheiro === `blob:${caminho}`)?.id ?? null;
  }
  if (despesaId) await apagarDespesa(despesaId);
  await apagarFicheiroBlob(caminho);
  atualizar();
  if (redirecionar) redirect(redirecionar);
}

/** Despesa sem pagamento no banco: foi paga por um sócio e a empresa tem de a repor. */
/** Põe a mesma casa em várias despesas de uma vez (ex.: todas as de Tomar → Kingdom of Stone). */
export async function atribuirCasaAcao(f: FormData) {
  await exigirSessao();
  const casa = txt(f, "casa");
  const ids = String(f.get("ids") ?? "")
    .split(",")
    .map((x) => Number(x))
    .filter((x) => Number.isInteger(x) && x > 0);
  if (!casa || !ids.length) return;
  const validas = [...(await listarAlojamentos()).map((a) => a.nome), GERAL];
  if (!validas.includes(casa)) return;
  const todas = f.get("todas") === "on";
  const s = sql();
  if (todas) await s`update despesas set casa = ${casa}, atualizado_em = now() where id in ${s(ids)}`;
  else await s`update despesas set casa = ${casa}, atualizado_em = now() where id in ${s(ids)} and casa is null`;
  atualizar();
}

const PASSOS_FECHO: readonly PassoFechoMes[] = ["at", "digitalizado", "banco"];

/** Fecho mensal das despesas: marcar/desmarcar um dos três passos manuais (AT, digitalização, banco). */
export async function marcarFechoMesAcao(f: FormData) {
  await exigirSessao();
  const mes = txt(f, "mes");
  const passo = String(f.get("passo"));
  if (!mes || !/^\d{4}-\d{2}$/.test(mes) || !(PASSOS_FECHO as readonly string[]).includes(passo)) return;
  await marcarFechoMes(mes, passo as PassoFechoMes, f.get("feito") === "on");
  atualizar();
}

/** Esta fatura em concreto: marcar/desmarcar que está confirmada no e-Fatura da AT (verificado pelo Claude). */
export async function marcarAtDespesaAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  if (id) await marcarAtDespesa(id, f.get("feito") === "on");
  atualizar();
}

export async function marcarPorReporAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  const quem = txt(f, "quem") === "Rúbia" ? "Rúbia" : "Bruno";
  if (id) await atualizarDespesa(id, { estado: "Por repor", pago_por: quem, movimento_id: null });
  atualizar();
}

// ---------- movimentos do banco ----------

export async function guardarMovimentoAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  if (!id) return;
  const classe = (CLASSES as readonly string[]).includes(String(f.get("classe"))) ? (String(f.get("classe")) as Classe) : "Por classificar";
  const categoria = txt(f, "categoria");
  const casa = txt(f, "casa");
  const reserva = num(f, "reserva_id");
  await atualizarMovimento(id, {
    classe,
    categoria,
    casa,
    notas: txt(f, "notas"),
    reserva_id: reserva ? Math.round(reserva) : null,
    manual: classe !== "Por classificar",
  });

  const despesa = num(f, "despesa_id");
  const s = sql();
  if (classe === "Reposição aos sócios") {
    if (despesa === 0) await s`update despesas set reposicao_id = null, estado = 'Por repor', atualizado_em = now() where reposicao_id = ${id}`;
    else if (despesa) {
      // a transferência devolve ao sócio uma fatura que ele pagou do bolso: fica Reposta e paga por esse sócio
      const [mv] = await s`select descricao from movimentos where id = ${id}`;
      const d = String(mv?.descricao ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      const socio = /RUBIA/.test(d) && !/BRUNO|JUSTINO/.test(d) ? "Rúbia" : "Bruno";
      await s`update despesas set reposicao_id = ${id}, estado = 'Reposto',
        pago_por = case when pago_por = 'Empresa' or pago_por is null or pago_por = '' then ${socio} else pago_por end,
        atualizado_em = now() where id = ${despesa}`;
    }
  } else if (despesa) {
    await s`update despesas set movimento_id = null, estado = 'Pendente' where movimento_id = ${id} and id <> ${despesa}`;
    const [d] = await s`select movimento_id from despesas where id = ${despesa}`;
    const outro = d?.movimento_id && d.movimento_id !== id ? (await s`select 1 from movimentos where id = ${d.movimento_id}`).length > 0 : false;
    if (outro) {
      // a fatura já tem um pagamento: este é mais uma parte (sinal, prestação, resto)
      await s`update movimentos set parte_de = ${despesa} where id = ${id}`;
    } else {
      await s`update movimentos set parte_de = null where id = ${id}`;
      await s`update despesas set movimento_id = ${id}, estado = 'Pago pela empresa', pago_por = 'Empresa',
        casa = coalesce(casa, ${casa}), categoria = coalesce(categoria, ${categoria}), atualizado_em = now() where id = ${despesa}`;
    }
  } else if (f.get("despesa_id") === "0") {
    await s`update despesas set movimento_id = null, estado = 'Pendente' where movimento_id = ${id}`;
    await s`update movimentos set parte_de = null where id = ${id}`;
  }

  if (f.get("regra") === "on") {
    const texto = txt(f, "regra_texto");
    const sentido = txt(f, "regra_sentido");
    if (texto && classe !== "Por classificar")
      await criarRegra({
        texto,
        sentido: sentido === "entrada" || sentido === "saida" ? sentido : null,
        classe,
        categoria,
        casa,
        ordem: 40,
      });
    await classificar();
  }
  atualizar();
}

/** Fatura de despesa nova a partir de um movimento do banco (quando a fatura ainda não chegou). */
export async function despesaDoMovimentoAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  if (!id) return;
  const [m] = await sql()`select * from movimentos where id = ${id}`;
  if (!m || Number(m.montante) >= 0) return;
  const nova = await criarDespesa({
    data: m.data as string,
    fornecedor: txt(f, "fornecedor") ?? (sugerirTextoRegra(String(m.descricao)) || String(m.descricao)),
    nif_cliente: NIF_EMPRESA,
    casa: (m.casa as string | null) ?? null,
    categoria: (m.categoria as string | null) ?? null,
    total: Math.abs(Number(m.montante)),
    pago_por: "Empresa",
    estado: "Pago pela empresa",
    movimento_id: id,
    notas: "Criada a partir do extrato — falta a fatura",
    origem: "banco",
  });
  atualizar();
  redirect(`/gestao/despesas/${nova}`);
}

/** Recebimento de uma estadia faturada: liga à entrada do banco ou regista quem recebeu a título particular. */
export async function guardarRecebimentoAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  if (!id) return;
  const s = sql();
  const mov = num(f, "movimento_id");
  if (f.get("movimento_id") === "0") {
    await s`update movimentos set reserva_id = null where reserva_id = ${id}`;
  } else if (mov) {
    await s`update movimentos set reserva_id = ${id}, manual = true,
      classe = case when classe = 'Por classificar' then 'Receita direta' else classe end
      where id = ${Math.round(mov)} and montante > 0`;
  }
  if (f.get("confirmar") === "1") {
    await s`update reservas set recebido_confirmado = true, atualizado_em = now() where id = ${id} and recebido_por is not null`;
    atualizar();
    return;
  }
  const quem = txt(f, "recebido_por");
  const valido = quem && (quem === "Empresa" || RECEBIDO_POR.includes(quem)) ? quem : null;
  // "referencia=1": fica só como referência, a confirmar uma a uma pelo Bruno
  const confirmado = f.get("referencia") !== "1";
  await s`update reservas set recebido_por = ${mov ? null : valido}, recebido_confirmado = ${confirmado},
    atualizado_em = now() where id = ${id}`;
  atualizar();
}

export async function apagarRegraAcao(f: FormData) {
  await exigirSessao();
  const id = num(f, "id");
  if (id) await apagarRegra(id);
  atualizar();
}
