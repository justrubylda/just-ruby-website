import "server-only";
import { garantirTabelas, gravarConfig, lerConfig, sql } from "./db";
import { diasEntre, type Reserva } from "./calculos";
import type { Celula, Folha } from "./ficheiros";
import { datas, numero } from "./importar";
import { listarReservas } from "./reservas";
import {
  CATEGORIAS,
  CLASSES,
  CLASSES_RECEITA,
  GERAL,
  NIF_EMPRESA,
  cidadeDeTexto,
  cidadeDoMovimento,
  normalizar,
  regraServe,
  type Classe,
  type Despesa,
  type EstadoDespesa,
  type Movimento,
  type Regra,
} from "./contas-comum";

// Despesas, movimentos do banco e a conferência entre eles e com as reservas.

const r2 = (n: number) => Math.round(n * 100) / 100;
const igual = (a: number, b: number, tol = 0.011) => Math.abs(a - b) <= tol;
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// ---------- regras de classificação ----------

type RegraInicial = [texto: string, sentido: Regra["sentido"], classe: Classe, categoria: string | null, casa: string | null, ordem: number];

// Códigos de contrato confirmados nas faturas (conversa de nov/2026) e fornecedores habituais.
const REGRAS_INICIAIS: RegraInicial[] = [
  ["50263888084", null, "Despesa", "Eletricidade", "Torras", 10],
  ["50246141837", null, "Despesa", "Eletricidade", "Nosso Cantinho", 10],
  ["50246141352", null, "Despesa", "Eletricidade", "Kingdom of Stone", 10],
  ["16208740371", null, "Despesa", "Água", "Nosso Cantinho", 10],
  ["16208738722", null, "Despesa", "Água", "Torras", 10],
  ["41541631015", null, "Despesa", "Seguros", "Kingdom of Stone", 10],
  ["16441631073", null, "Despesa", "Seguros", "Nosso Cantinho", 10],
  ["JUSTINO", "saida", "Reposição aos sócios", null, null, 20],
  ["RUBIA", "saida", "Reposição aos sócios", null, null, 20],
  ["JUSTINO", "entrada", "Entrada dos sócios", null, null, 20],
  ["RUBIA", "entrada", "Entrada dos sócios", null, null, 20],
  ["AIRBNB", "entrada", "Receita Airbnb", null, null, 30],
  ["BOOKING", "entrada", "Receita Booking", null, null, 30],
  ["AIRBNB", "saida", "Despesa", "Comissões das plataformas", null, 30],
  ["BOOKING", "saida", "Despesa", "Comissões das plataformas", null, 30],
  ["CONGRAU", "entrada", "Receita direta", null, null, 30],
  ["CONSTRULINE", "entrada", "Receita direta", null, null, 30],
  ["ENDESA", null, "Despesa", "Eletricidade", null, 50],
  ["AGUAS DE SANTAREM", null, "Despesa", "Água", null, 50],
  ["TRANQUILIDADE", null, "Despesa", "Seguros", null, 50],
  ["NOS", "saida", "Despesa", "Telecomunicações", null, 50],
  ["ESPACO VISUAL", null, "Despesa", "Contabilidade", GERAL, 50],
  ["ANTHROPIC", null, "Despesa", "Software e subscrições", GERAL, 50],
  ["CLAUDE AI", null, "Despesa", "Software e subscrições", GERAL, 50],
  ["OPENAI", null, "Despesa", "Software e subscrições", GERAL, 50],
  ["PINGO DOCE", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["CONTINENTE", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["MERCADONA", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["LIDL", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["AUCHAN", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["INTERMARCHE", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["ALDI", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["MINIPRECO", null, "Despesa", "Consumíveis e supermercado", null, 60],
  ["REPSOL", null, "Despesa", "Combustível (viatura)", null, 60],
  ["GALP", null, "Despesa", "Combustível (viatura)", null, 60],
  ["PRIO", null, "Despesa", "Combustível (viatura)", null, 60],
  ["ECOBRENT", null, "Despesa", "Combustível (viatura)", null, 60],
  ["LEROY MERLIN", null, "Despesa", "Obras e manutenção", null, 60],
  ["AKI", null, "Despesa", "Obras e manutenção", null, 60],
  ["BRICOMARCHE", null, "Despesa", "Obras e manutenção", null, 60],
  ["IKEA", null, "Despesa", "Equipamento e mobiliário", null, 60],
  ["ACTION", null, "Despesa", "Equipamento e mobiliário", null, 60],
  ["STAPLES", null, "Despesa", "Equipamento e mobiliário", GERAL, 60],
  ["VIA VERDE", null, "Despesa", "Viatura (portagens e manutenção)", null, 60],
  ["IMPOSTO DO SELO", null, "Despesa", "Banco", GERAL, 70],
  ["IMP SELO", null, "Despesa", "Banco", GERAL, 70],
  ["COMISSAO", "saida", "Despesa", "Banco", GERAL, 70],
  ["MANUTENCAO DE CONTA", null, "Despesa", "Banco", GERAL, 70],
  ["AUTORIDADE TRIBUTARIA", null, "Impostos e Estado", "Impostos e taxas", GERAL, 70],
  ["PAGAMENTO AO ESTADO", null, "Impostos e Estado", "Impostos e taxas", GERAL, 70],
  ["PAG ESTADO", null, "Impostos e Estado", "Impostos e taxas", GERAL, 70],
  ["SEGURANCA SOCIAL", null, "Impostos e Estado", "Impostos e taxas", GERAL, 70],
];

const gr = globalThis as unknown as { __jrRegrasLimpas?: boolean };

export async function garantirRegras() {
  await garantirTabelas();
  if (await lerConfig("regras_banco_iniciais")) {
    // dois pedidos ao mesmo tempo na primeira utilização podem ter gravado as regras duas vezes
    if (!gr.__jrRegrasLimpas) {
      await sql()`delete from regras_banco a using regras_banco b where a.id > b.id and a.texto = b.texto
        and coalesce(a.sentido, '') = coalesce(b.sentido, '') and a.classe = b.classe
        and coalesce(a.categoria, '') = coalesce(b.categoria, '') and coalesce(a.casa, '') = coalesce(b.casa, '')`;
      gr.__jrRegrasLimpas = true;
    }
    return;
  }
  await gravarConfig("regras_banco_iniciais", new Date().toISOString());
  const s = sql();
  for (const [texto, sentido, classe, categoria, casa, ordem] of REGRAS_INICIAIS) {
    await s`insert into regras_banco (texto, sentido, classe, categoria, casa, ordem)
      values (${texto}, ${sentido}, ${classe}, ${categoria}, ${casa}, ${ordem})`;
  }
}

export async function listarRegras(): Promise<Regra[]> {
  await garantirRegras();
  return (await sql()`select * from regras_banco order by ordem, id`) as unknown as Regra[];
}

export async function criarRegra(r: Omit<Regra, "id">) {
  await garantirRegras();
  await sql()`insert into regras_banco (texto, sentido, classe, categoria, casa, ordem)
    values (${r.texto}, ${r.sentido}, ${r.classe}, ${r.categoria}, ${r.casa}, ${r.ordem})`;
}

export async function apagarRegra(id: number) {
  await garantirTabelas();
  await sql()`delete from regras_banco where id = ${id}`;
}

/**
 * Aplica as regras aos movimentos que não foram classificados à mão nem estão ligados a uma
 * fatura de despesa (aí manda a fatura). Sem regra que sirva, o movimento fica como está.
 */
export async function classificar() {
  const regras = await listarRegras();
  const movs = (await sql()`select * from movimentos m where not manual and parte_de is null
    and not exists (select 1 from despesas d where d.movimento_id = m.id)`) as unknown as Movimento[];
  let mudados = 0;
  for (const m of movs) {
    const r = regras.find((x) => regraServe(x, m));
    if (!r) continue;
    const classe: Classe = r.classe;
    const categoria = r.categoria ?? (classe === m.classe ? m.categoria : null);
    const casa = r.casa ?? (classe === m.classe ? m.casa : null);
    if (classe !== m.classe || categoria !== m.categoria || casa !== m.casa) {
      await sql()`update movimentos set classe = ${classe}, categoria = ${categoria}, casa = ${casa} where id = ${m.id}`;
      mudados++;
    }
  }
  return mudados;
}

// ---------- despesas ----------

export const CAMPOS_DESPESA = [
  "data", "fornecedor", "nif_fornecedor", "documento", "nif_cliente", "casa", "categoria", "combustivel", "base", "iva", "iva_dedutivel",
  "total", "pago_por", "estado", "movimento_id", "reposicao_id", "ficheiro", "itens", "notas", "origem", "cidade", "texto_lido",
] as const;
export type NovaDespesa = Partial<Pick<Despesa, (typeof CAMPOS_DESPESA)[number]>>;

/** Despesas pagas com cartão e ainda sem cidade: a localidade vem da descrição do extrato. */
export async function preencherCidadesDoBanco() {
  const s = sql();
  const semCidade = (await s`select d.id, m.descricao from despesas d join movimentos m on m.id = d.movimento_id
    where d.cidade is null and m.descricao ~* 'PRT *$'`) as unknown as { id: number; descricao: string }[];
  let n = 0;
  for (const x of semCidade) {
    const c = cidadeDoMovimento(x.descricao);
    if (c) {
      await s`update despesas set cidade = ${c} where id = ${x.id} and cidade is null`;
      n++;
    }
  }
  return n;
}

const gc = globalThis as unknown as { __jrCidades?: Promise<unknown> };

// at_confirmada_em é timestamptz (sem conversão registada em db.ts, ao contrário de "date"): o
// postgres.js devolve-o como Date — normaliza para texto, como o resto do Despesa espera.
function normalizarDespesa(d: Record<string, unknown>): Despesa {
  const at = d.at_confirmada_em;
  return { ...d, at_confirmada_em: at ? new Date(at as string).toISOString() : null } as Despesa;
}

export async function listarDespesas(): Promise<Despesa[]> {
  await garantirTabelas();
  // uma vez por arranque do servidor (as novas ficam com cidade na conferência)
  gc.__jrCidades ??= preencherCidadesDoBanco().catch(() => (gc.__jrCidades = undefined));
  await gc.__jrCidades;
  const linhas = (await sql()`select * from despesas order by data nulls last, id`) as unknown as Record<string, unknown>[];
  return linhas.map(normalizarDespesa);
}

export async function obterDespesa(id: number): Promise<Despesa | null> {
  await garantirTabelas();
  const [d] = (await sql()`select * from despesas where id = ${id}`) as unknown as Record<string, unknown>[];
  return d ? normalizarDespesa(d) : null;
}

/** Já existe uma despesa com esta chave (ver `chaveDespesa`)? Usado para não duplicar uma
 * fatura que já tenha sido carregada antes (upload, importação, etc.). */
export async function obterDespesaPelaChave(chave: string): Promise<Despesa | null> {
  await garantirTabelas();
  const [d] = (await sql()`select * from despesas where chave = ${chave} limit 1`) as unknown as Record<string, unknown>[];
  return d ? normalizarDespesa(d) : null;
}

/** O que já se sabe de um fornecedor pelas despesas anteriores com o mesmo NIF: o nome mais
 * usado (preferindo os que não vieram de leitura automática de ficheiros), a categoria e a
 * cidade. Serve para completar uma fatura nova cujo nome o OCR leu mal. */
export async function dadosDoFornecedorPeloNif(nif: string): Promise<{ fornecedor: string | null; categoria: string | null; cidade: string | null } | null> {
  if (!/^\d{9}$/.test(nif)) return null;
  await garantirTabelas();
  const linhas = (await sql()`
    select fornecedor, categoria, cidade
    from despesas
    where nif_fornecedor = ${nif} and coalesce(fornecedor, '') <> ''
    group by fornecedor, categoria, cidade
    order by max(case when coalesce(origem, '') = 'upload' then 0 else 1 end) desc,
             (categoria is not null) desc, count(*) desc, max(id) desc
    limit 1`) as unknown as { fornecedor: string | null; categoria: string | null; cidade: string | null }[];
  return linhas[0] ?? null;
}

/** Marca (ou desmarca) que esta fatura em concreto foi confirmada no e-Fatura da AT — à mão, feito pelo Claude depois de verificar. */
export async function marcarAtDespesa(id: number, feito: boolean) {
  await garantirTabelas();
  await sql().unsafe(`update despesas set at_confirmada_em = ${feito ? "now()" : "null"}, atualizado_em = now() where id = $1`, [id]);
}

// ---------- fecho mensal das despesas (AT, digitalização, banco) ----------

export type PassoFechoMes = "at" | "digitalizado" | "banco";
export type FechoMes = {
  mes: string;
  at_conferido_em: string | null;
  digitalizado_em: string | null;
  banco_conferido_em: string | null;
};
const COLUNA_PASSO: Record<PassoFechoMes, string> = {
  at: "at_conferido_em",
  digitalizado: "digitalizado_em",
  banco: "banco_conferido_em",
};

export async function listarFechoMeses(): Promise<FechoMes[]> {
  await garantirTabelas();
  return (await sql()`select mes, at_conferido_em::text, digitalizado_em::text, banco_conferido_em::text
    from despesas_meses`) as unknown as FechoMes[];
}

/** Marca (ou desmarca) um dos três passos do fecho de um mês ("AAAA-MM"). */
export async function marcarFechoMes(mes: string, passo: PassoFechoMes, feito: boolean) {
  await garantirTabelas();
  const coluna = COLUNA_PASSO[passo];
  const s = sql();
  await s`insert into despesas_meses (mes) values (${mes}) on conflict (mes) do nothing`;
  await s.unsafe(`update despesas_meses set ${coluna} = ${feito ? "now()" : "null"} where mes = $1`, [mes]);
}

/** Mesma chave usada para não duplicar despesas (NIF+nº, nº+valor, nº+fornecedor, ou
 * data+valor+fornecedor): exportada para quem cria uma despesa fora do fluxo normal (ex.: upload
 * de uma fatura) poder verificar antes se já existe, sem repetir esta lógica. */
export function chaveDespesa(d: NovaDespesa) {
  const doc = normalizar(d.documento);
  const nif = (d.nif_fornecedor ?? "").replace(/\D/g, "");
  if (doc && nif) return `${nif}|${doc}`;
  if (doc && d.total != null) return `${doc}|${r2(d.total)}`;
  if (doc) return `${normalizar(d.fornecedor)}|${doc}`;
  if (d.data && d.total != null) return `${d.data}|${r2(d.total)}|${normalizar(d.fornecedor)}`;
  return null;
}

function limparDespesa(d: NovaDespesa) {
  const o: Record<string, unknown> = {};
  for (const k of CAMPOS_DESPESA) if (k in d) o[k] = (d as Record<string, unknown>)[k] ?? null;
  if ("base" in o || "iva" in o || "total" in o) {
    const total = (o.total as number | null) ?? d.total ?? null;
    const iva = (o.iva as number | null) ?? null;
    if (total != null && iva != null && o.base == null) o.base = r2(total - iva);
  }
  return o;
}

export async function criarDespesa(d: NovaDespesa) {
  await garantirTabelas();
  const o = { ...limparDespesa(d), chave: chaveDespesa(d) };
  const [r] = await sql()`insert into despesas ${sql()(o)} returning id`;
  return r.id as number;
}

export async function atualizarDespesa(id: number, d: NovaDespesa) {
  await garantirTabelas();
  const o: Record<string, unknown> = { ...limparDespesa(d), atualizado_em: new Date() };
  // a chave (fornecedor + nº) acompanha as correções, para a fatura não entrar duas vezes numa importação
  const atual = await obterDespesa(id);
  if (atual) {
    const chave = chaveDespesa({ ...atual, ...d });
    const ocupada = chave ? (await sql()`select 1 from despesas where chave = ${chave} and id <> ${id}`).length > 0 : true;
    if (!ocupada) o.chave = chave;
  }
  await sql()`update despesas set ${sql()(o)} where id = ${id}`;
}

export async function apagarDespesa(id: number) {
  await garantirTabelas();
  await sql()`delete from despesas where id = ${id}`;
}

/** Junta despesas sem duplicar (mesmo fornecedor e nº de documento): completa o que faltar. */
export async function importarDespesasLote(lista: NovaDespesa[], origem: string, opcoes: { at?: boolean } = {}) {
  await garantirTabelas();
  let novas = 0;
  let existentes = 0;
  const ids: number[] = []; // despesas tocadas por esta importação (para marcar "AT" quando vêm do e-Fatura)
  for (const d of lista) {
    const chave = chaveDespesa(d);
    // a fatura que faltava: completa a despesa criada a partir do extrato, em vez de a duplicar
    if (d.documento && d.data && d.total != null) {
      const ph = await sql()`select id from despesas where origem = 'banco' and documento is null
        and abs(total - ${d.total}) < 0.011 and data between ${d.data}::date - 7 and ${d.data}::date + 75 limit 2`;
      const jaExiste = chave ? (await sql()`select 1 from despesas where chave = ${chave}`).length > 0 : false;
      if (ph.length === 1 && !jaExiste) {
        const resto: NovaDespesa = { ...d };
        delete resto.estado;
        delete resto.pago_por;
        delete resto.movimento_id;
        await sql()`update despesas set ${sql()({ ...limparDespesa(resto), chave, origem, atualizado_em: new Date() })} where id = ${ph[0].id}`;
        ids.push(Number(ph[0].id));
        existentes++;
        continue;
      }
    }
    // a mesma fatura já registada de outra forma (ex.: na folha de acerto, sem nº ou com outro nome):
    // mesmo valor, até 3 dias de diferença, mesmo fornecedor (ou NIF) e nº igual ou em falta → completa-a
    if (d.data && d.total != null) {
      const cands = (await sql()`select * from despesas where abs(total - ${d.total}) < 0.011
        and data between ${d.data}::date - 3 and ${d.data}::date + 3`) as unknown as Despesa[];
      const f1 = normalizar(d.fornecedor).slice(0, 4);
      const nif = (d.nif_fornecedor ?? "").replace(/\D/g, "");
      const iguais = cands.filter(
        (c) =>
          (!c.documento || !d.documento || normalizar(c.documento) === normalizar(d.documento)) &&
          ((f1 && normalizar(c.fornecedor).slice(0, 4) === f1) || (nif && c.nif_fornecedor === nif))
      );
      if (iguais.length === 1) {
        const c = iguais[0];
        await sql()`update despesas set
          documento = coalesce(documento, ${d.documento ?? null}),
          nif_fornecedor = coalesce(nif_fornecedor, ${d.nif_fornecedor ?? null}),
          nif_cliente = coalesce(nif_cliente, ${d.nif_cliente ?? null}),
          iva = coalesce(iva, ${d.iva ?? null}),
          base = coalesce(base, ${d.iva != null ? r2(d.total - d.iva) : null}),
          casa = coalesce(casa, ${d.casa ?? null}),
          categoria = coalesce(categoria, ${d.categoria ?? null}),
          ficheiro = coalesce(ficheiro, ${d.ficheiro ?? null}),
          cidade = coalesce(cidade, ${d.cidade ?? null}),
          itens = coalesce(itens, ${d.itens ?? null}),
          atualizado_em = now()
          where id = ${c.id}`;
        ids.push(Number(c.id));
        existentes++;
        continue;
      }
    }
    const o = { ...limparDespesa({ ...d, origem }), chave };
    const [r] = await sql()`insert into despesas ${sql()(o)}
      on conflict (chave) where chave is not null do update set
        casa = coalesce(despesas.casa, excluded.casa),
        categoria = coalesce(despesas.categoria, excluded.categoria),
        iva = coalesce(despesas.iva, excluded.iva),
        base = coalesce(despesas.base, excluded.base),
        nif_fornecedor = coalesce(despesas.nif_fornecedor, excluded.nif_fornecedor),
        nif_cliente = coalesce(despesas.nif_cliente, excluded.nif_cliente),
        ficheiro = coalesce(despesas.ficheiro, excluded.ficheiro),
        notas = coalesce(despesas.notas, excluded.notas),
        cidade = coalesce(despesas.cidade, excluded.cidade),
        itens = coalesce(despesas.itens, excluded.itens)
      returning id, (xmax = 0) as nova`;
    if (r?.id != null) ids.push(Number(r.id));
    if (r?.nova) novas++;
    else existentes++;
  }
  // vieram do ficheiro do e-Fatura: estão confirmadas na AT (marca "AT" da despesa)
  let marcadasAt = 0;
  if (opcoes.at && ids.length) {
    const m = await sql()`update despesas set at_confirmada_em = now(), atualizado_em = now()
      where id in ${sql()(ids)} and at_confirmada_em is null returning id`;
    marcadasAt = m.length;
  }
  return { novas, existentes, marcadasAt };
}

// ---------- movimentos ----------

export async function listarMovimentos(): Promise<Movimento[]> {
  await garantirTabelas();
  return (await sql()`select * from movimentos order by data, id`) as unknown as Movimento[];
}

export async function atualizarMovimento(
  id: number,
  m: Partial<Pick<Movimento, "classe" | "categoria" | "casa" | "reserva_id" | "parte_de" | "notas" | "manual">>
) {
  await garantirTabelas();
  await sql()`update movimentos set ${sql()(m as Record<string, unknown>)} where id = ${id}`;
}

type NovoMovimento = Omit<Movimento, "id" | "conta" | "reserva_id" | "parte_de"> & { chave: string };

async function gravarMovimentos(lista: NovoMovimento[]) {
  let novos = 0;
  let existentes = 0;
  for (const m of lista) {
    // o mesmo movimento vindo de outra exportação (texto um pouco diferente): data, valor e saldo iguais
    if (m.saldo != null) {
      const [igual] = await sql()`select id from movimentos where data = ${m.data} and montante = ${m.montante}
        and saldo = ${m.saldo} and chave <> ${m.chave} limit 1`;
      if (igual) {
        existentes++;
        continue;
      }
    }
    const [r] = await sql()`insert into movimentos ${sql()(m as unknown as Record<string, unknown>)}
      on conflict (chave) do update set
        saldo = coalesce(movimentos.saldo, excluded.saldo),
        data_valor = coalesce(movimentos.data_valor, excluded.data_valor),
        classe = case when excluded.manual and not movimentos.manual then excluded.classe else movimentos.classe end,
        categoria = case when excluded.manual and not movimentos.manual then excluded.categoria else movimentos.categoria end,
        casa = case when excluded.manual and not movimentos.manual then excluded.casa else movimentos.casa end,
        notas = coalesce(movimentos.notas, excluded.notas),
        manual = movimentos.manual or excluded.manual
      returning (xmax = 0) as novo`;
    if (r?.novo) novos++;
    else existentes++;
  }
  return { novos, existentes };
}

// ---------- leitura de folhas (extrato do Millennium e folha de acerto) ----------

const txt = (c: Celula | undefined) => (c?.v == null ? "" : String(c.v).replace(/\s+/g, " ").trim());
const chaveCab = (c: Celula | undefined) => normalizar(txt(c)).toLowerCase();

type Testes = Record<string, RegExp>;

/** Procura a linha de cabeçalho (nas primeiras 30) que tem as colunas obrigatórias. */
function acharCabecalho(f: Folha, obrigatorias: Testes, opcionais: Testes) {
  for (let i = 0; i < Math.min(f.linhas.length, 30); i++) {
    const cab = (f.linhas[i] ?? []).map(chaveCab);
    const col: Record<string, number> = {};
    const usar = (nome: string, re: RegExp) => {
      const j = cab.findIndex((t, k) => t && re.test(t) && !Object.values(col).includes(k));
      if (j >= 0) col[nome] = j;
    };
    for (const [n, re] of Object.entries(obrigatorias)) usar(n, re);
    if (Object.keys(obrigatorias).every((n) => n in col)) {
      for (const [n, re] of Object.entries(opcionais)) usar(n, re);
      return { linha: i, col };
    }
  }
  return null;
}

const dataDe = (c: Celula | undefined) => datas(c?.v)[0] ?? null;
const numDe = (c: Celula | undefined) => numero(c?.v);

function classeDeTexto(t: string, montante: number, descricao = ""): Classe | null {
  const s = normalizar(t);
  const d = normalizar(descricao);
  if (!s || /^(A CONFIRMAR|POR CLASSIFICAR|NAO IDENTIFICADO|PENDENTE)$/.test(s)) return null;
  const exata = CLASSES.find((c) => normalizar(c) === s);
  if (exata) return exata;
  if (/CANCEL|ANULAD|ESTORN/.test(s)) return "Outro";
  if (/SUPRIMENT|CAPITAL/.test(s)) return montante < 0 ? "Reposição aos sócios" : "Entrada dos sócios";
  // folha de acerto: "Movimento Particular↔Empresa" = dinheiro entre os sócios e a empresa
  if (/PARTICULAR EMPRESA|EMPRESA PARTICULAR|SOCIO/.test(s)) {
    if (montante > 0) return "Entrada dos sócios";
    if (/JUSTINO|RUBIA|BRUNO/.test(d)) return "Reposição aos sócios";
    return "Particular";
  }
  if (/REPOSI|TRF P/.test(s)) return montante < 0 ? "Reposição aos sócios" : "Entrada dos sócios";
  if (/PARTICULAR|PESSOAL/.test(s)) return "Particular";
  if (/RECEITA|CLIENTE|ESTADIA|RECEBIMENTO|AIRBNB|BOOKING/.test(s) && montante > 0) {
    if (/AIRBNB/.test(d) || /AIRBNB/.test(s)) return "Receita Airbnb";
    if (/BOOKING/.test(d) || /BOOKING/.test(s)) return "Receita Booking";
    return "Receita direta";
  }
  if (/IMPOSTO|ESTADO|\bIVA\b|SEG SOCIAL|SEGURANCA SOCIAL|\bAT\b/.test(s)) return "Impostos e Estado";
  if (/INTERNA|ENTRE CONTAS/.test(s)) return "Transferência interna";
  if (/DESPESA|FORNECEDOR|COMPRA/.test(s)) return "Despesa";
  return "Outro";
}

export function casaDeTexto(t: string, casas: string[]): string | null {
  const s = normalizar(t);
  if (!s) return null;
  if (/KINGDOM|\bKOS\b|TOMAR|OLALHAS/.test(s)) return "Kingdom of Stone";
  if (/CANTINHO|VARZEA/.test(s)) return "Nosso Cantinho";
  if (/TORRAS/.test(s)) return "Torras";
  if (/GERAL|EMPRESA|COMUM|TODAS|AMBAS/.test(s)) return GERAL;
  return casas.find((c) => normalizar(c) === s) ?? txtOriginal(t);
}
const txtOriginal = (t: string) => t.trim() || null;

const PALAVRAS_CATEGORIA: [RegExp, string][] = [
  [/LIMPEZ|LAVAND|ENGOMAD/, "Limpeza e lavandaria"],
  [/ELETRIC|ELECTRIC|\bLUZ\b|ENDESA|\bEDP\b|IBERDROLA|GOLDENERGY/, "Eletricidade"],
  [/\bAGUA|AGUAS|TEJO AMBIENTE|SANEAMENTO/, "Água"],
  // combustível do carro: palavra explícita ou o nome de uma bomba — nunca "GAS" sozinho, que também
  // aparece em garrafas de gás doméstico (ex.: "GALP GÁS", "REPSOLGÁS"); essas ficam sem categoria
  // automática, para o Bruno escolher "Combustível (viatura)" ou "Gás doméstico" à mão.
  [/COMBUST|GASOLEO|GASOLINA|\bGPL\b|REPSOL|GALP|ECOBRENT|\bPRIO\b/, "Combustível (viatura)"],
  [/\bBUTANO\b|\bPROPANO\b/, "Gás doméstico"],
  [/TELECOM|INTERNET|\bNOS\b|\bMEO\b|VODAFONE|DIGI\b/, "Telecomunicações"],
  [/SEGURO|TRANQUILIDADE|FIDELIDADE|ALLIANZ|GENERALI/, "Seguros"],
  [/PORTAGE|VIA VERDE|ESTACIONA|PNEU|OFICINA|INSPEC.*(AUTO|VEICUL|VIATUR)|DACIA/, "Viatura (portagens e manutenção)"],
  [/OBRA|MANUTEN|REPARA|ELETRICISTA|CANALIZ|PINTUR|LEROY|\bAKI\b|BRICO|MATERIAIS/, "Obras e manutenção"],
  [/MOBIL|EQUIPAMENT|ELETRODOM|IKEA|ACTION|WORTEN|DECATHLON|COLCHA|ROUPA DE CAMA|TOALHA/, "Equipamento e mobiliário"],
  [/SUPERMERC|CONSUMIV|PINGO|CONTINENTE|MERCADONA|LIDL|AUCHAN|INTERMARCHE|ALDI|MINIPRECO|DETERGENT|HIGIENE/, "Consumíveis e supermercado"],
  [/JARDIM|PISCINA|CLORO|REGA/, "Jardim e piscina"],
  [/SOFTWARE|SUBSCRI|ANTHROPIC|OPENAI|CLAUDE|MICROSOFT|GOOGLE|VERCEL|DOMINIO|ALOJAMENTO WEB/, "Software e subscrições"],
  [/CONTAB|ESPACO VISUAL|CONTABILISTA/, "Contabilidade"],
  [/COMISS.*(AIRBNB|BOOKING)|(AIRBNB|BOOKING).*(TAXA|COMISS|SERVICO)/, "Comissões das plataformas"],
  [/\bBANC|COMISSAO|IMPOSTO DO SELO|MILLENNIUM/, "Banco"],
  [/IMPOST|\bTAXA|\bIUC\b|\bIMI\b|FINANCAS|CERTIDAO|REGISTO|\bAT\b/, "Impostos e taxas"],
  [/DESLOC|COMBOIO|CP\b|UBER|BOLT/, "Deslocações"],
  [/FORMA[CÇ][AÃ]O|CURSO|WORKSHOP|CONFERENCIA|SEMINARIO|BILHETE/, "Formação"],
  [/REFEI|RESTAUR|PASTELAR|PADARIA|CAFE|BURGER|MCDONALD/, "Refeições"],
  [/\bRENDA|ARRENDA/, "Rendas"],
];

/** Escolhe a categoria pela palavra escrita (ou pelo fornecedor). */
export function categoriaDeTexto(t: string): string | null {
  const s = normalizar(t);
  if (!s) return null;
  const exata = CATEGORIAS.find((c) => normalizar(c) === s);
  if (exata) return exata;
  for (const [re, cat] of PALAVRAS_CATEGORIA) if (re.test(s)) return cat;
  return null;
}

export function estadoDeTexto(t: string): EstadoDespesa | null {
  const s = normalizar(t);
  if (!s) return null;
  if (/REPOSTO|REEMBOLSAD/.test(s)) return "Reposto";
  if (/POR REPOR|A REPOR|REPOR/.test(s)) return "Por repor";
  if (/PAGO|PAGA|NAO APLICAVEL/.test(s)) return "Pago pela empresa";
  if (/PENDENTE|CONFERIR|CONFIRMAR/.test(s)) return "Pendente";
  return null;
}

/** Lê movimentos de uma folha (extrato do banco ou "Extrato Classificado" da folha de acerto). */
function lerMovimentosDaFolha(f: Folha, casas: string[], origem: string): NovoMovimento[] | null {
  const cab =
    acharCabecalho(
      f,
      { data: /^data( de)?( (lanc|mov|operacao|contab))?/, descricao: /descri|^movimento|historico|^detalhe/, montante: /^montante|^valor( eur| em euros)?$|^importancia/ },
      { dataValor: /data valor|^valor$/, saldo: /saldo/, classe: /classifica|^tipo/, estado: /^estado|situacao/, casa: /^casa|alojamento|^al$/, categoria: /categoria/, notas: /observa|^notas?$|comentar/ }
    ) ??
    acharCabecalho(
      f,
      { data: /^data( de)?( (lanc|mov|operacao|contab))?/, descricao: /descri|^movimento|historico|^detalhe/, debito: /debito/, credito: /credito/ },
      { dataValor: /data valor/, saldo: /saldo/, classe: /classifica|^tipo/, estado: /^estado|situacao/, casa: /^casa|alojamento|^al$/, categoria: /categoria/, notas: /observa|^notas?$|comentar/ }
    );
  if (!cab) return null;
  const { linha, col } = cab;
  const vistos = new Map<string, number>();
  const lista: NovoMovimento[] = [];
  for (const l of f.linhas.slice(linha + 1)) {
    const data = dataDe(l[col.data]);
    const descricao = txt(l[col.descricao]);
    let montante = col.montante != null ? numDe(l[col.montante]) : null;
    if (col.debito != null) {
      const d = numDe(l[col.debito]);
      const c = numDe(l[col.credito]);
      if (d == null && c == null) montante = null;
      else montante = r2((c ?? 0) - Math.abs(d ?? 0));
    }
    if (!data || montante == null || !descricao) continue;
    montante = r2(montante);
    const base = `${data}|${montante.toFixed(2)}|${normalizar(descricao)}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    const tClasse = col.classe != null ? txt(l[col.classe]) : "";
    const tEstado = col.estado != null ? txt(l[col.estado]) : "";
    const tNotas = col.notas != null ? txt(l[col.notas]) : "";
    const tCasa = col.casa != null ? txt(l[col.casa]) : "";
    const tCat = col.categoria != null ? txt(l[col.categoria]) : "";
    const classe = classeDeTexto(tClasse, montante, descricao);
    const notas = [tClasse && classe !== tClasse ? tClasse : "", tEstado, tNotas].filter(Boolean).join(" · ") || null;
    lista.push({
      data,
      data_valor: col.dataValor != null ? dataDe(l[col.dataValor]) : null,
      descricao,
      montante,
      saldo: col.saldo != null ? numDe(l[col.saldo]) : null,
      classe: classe ?? "Por classificar",
      categoria: categoriaDeTexto(tCat) ?? (tCat || null),
      casa: casaDeTexto(tCasa, casas),
      notas,
      manual: Boolean(classe),
      origem,
      chave: `${base}|${n}`,
    });
  }
  return lista;
}

/** Lê despesas de uma folha (lista de faturas da folha de acerto ou linhas coladas). */
export function lerDespesasDaFolha(f: Folha, casas: string[]): NovaDespesa[] | null {
  const cab = acharCabecalho(
    f,
    { fornecedor: /fornecedor|entidade|emitente|comerciante|^empresa$/, total: /^total|^valor|^montante/ },
    {
      data: /^data/,
      documento: /^n (doc|fatura|documento)|^documento|^fatura|^n$|^numero/,
      nifCliente: /nif.*(cliente|adquir|fatura|empresa)/,
      nifFornecedor: /nif/,
      iva: /^iva/,
      base: /^base|incidencia|s iva|sem iva/,
      casa: /^casa|alojamento|^al$/,
      tipoDoc: /^tipo$|^tipo (de )?doc/,
      setor: /^setor$/,
      categoria: /categoria|^tipo/,
      estado: /^estado|situacao/,
      pagoPor: /pago por|pagador|quem pagou|meio de pagamento/,
      ficheiro: /ficheiro|^pdf|anexo|^caminho/,
      notas: /observa|^notas?$|comentar|reparo/,
      descricao: /^descri/,
      cidade: /^cidade|localidade|^local( da compra)?$/,
      itens: /^itens|artigos|produtos|o que foi comprado/,
    }
  );
  if (!cab) return null;
  const { linha, col } = cab;
  const cabTxt = (k: string) => (col[k] != null ? chaveCab((f.linhas[linha] ?? [])[col[k]]) : "");
  // CSV exportado do e-Fatura (Portal das Finanças > e-Fatura > Adquirente > Consultar faturas)
  const docComAtcud = /atcud/.test(cabTxt("documento"));
  const lista: NovaDespesa[] = [];
  for (const l of f.linhas.slice(linha + 1)) {
    const g = (k: string) => (col[k] != null ? txt(l[col[k]]) : "");
    let fornecedor = txt(l[col.fornecedor]);
    let nifFornecedor = g("nifFornecedor").replace(/\D/g, "");
    // e-Fatura: "Emitente" vem como "500829993 - PINGO DOCE ..."
    const m = fornecedor.match(/^(\d{9})\s*-\s*(.+)$/);
    if (m) {
      fornecedor = m[2].trim();
      if (!nifFornecedor) nifFornecedor = m[1];
    }
    let total = numDe(l[col.total]);
    if (!fornecedor || total == null || total === 0 || /^total/i.test(fornecedor)) continue;
    const situacao = normalizar(g("estado"));
    if (/ANULAD/.test(situacao)) continue; // documentos anulados no e-Fatura não são despesa
    // "Tipo" do e-Fatura é o tipo de documento (Fatura, Fatura-recibo, Nota de crédito…), não a categoria
    const tipoDoc = normalizar(g("tipoDoc"));
    const eTipoDocumento = /FATURA|RECIBO|NOTA DE (CREDITO|DEBITO)|SIMPLIFICADA|^FT$|^FR$|^FS$|^NC$|^ND$/.test(tipoDoc);
    const notaCredito = /NOTA DE CREDITO|^NC$/.test(tipoDoc);
    let base = col.base != null ? numDe(l[col.base]) : null;
    let iva = col.iva != null ? numDe(l[col.iva]) : null;
    if (notaCredito && total > 0) {
      total = -total;
      if (base != null) base = -Math.abs(base);
      if (iva != null) iva = -Math.abs(iva);
    }
    const categoriaTxt = g("categoria") || (eTipoDocumento ? "" : g("tipoDoc"));
    let documento = /sem n/i.test(g("documento")) ? "" : g("documento");
    if (docComAtcud) documento = documento.replace(/\s+\/\s+\S+$/, "").trim(); // tira o ATCUD do fim
    const estado = estadoDeTexto(g("estado"));
    const pagoPor = normalizar(g("pagoPor"));
    const nifCliente = g("nifCliente").replace(/\D/g, "") || null;
    lista.push({
      data: col.data != null ? dataDe(l[col.data]) : null,
      fornecedor,
      nif_fornecedor: nifFornecedor || null,
      documento: documento || null,
      nif_cliente: nifCliente ?? NIF_EMPRESA,
      casa: casaDeTexto(g("casa"), casas),
      categoria:
        categoriaDeTexto(categoriaTxt) ??
        categoriaDeTexto(`${fornecedor} ${g("descricao")}`) ??
        // e-Fatura: setor "Alojamento, restauração e similares" → refeições
        (/RESTAURA/.test(normalizar(g("setor"))) ? categoriaDeTexto("Refeições") : null) ??
        (categoriaTxt || null),
      base,
      iva,
      total: r2(total), // negativo = nota de crédito
      pago_por: /RUBIA/.test(pagoPor)
        ? "Rúbia"
        : /BRUNO|PESSOAL|PARTICULAR/.test(pagoPor) || estado === "Por repor" || estado === "Reposto"
          ? "Bruno"
          : "Empresa",
      estado: estado ?? "Pendente",
      ficheiro: g("ficheiro") || null,
      itens: g("itens") ? g("itens").replace(/\s*;\s*/g, "\n") : null,
      notas: [g("descricao"), g("notas")].filter(Boolean).join(" — ") || null,
      cidade: cidadeDeTexto(g("cidade")),
    });
  }
  return lista;
}

export type RelatorioContas = {
  ok: boolean;
  titulo: string;
  linhas: string[];
  /** Período das faturas de despesa lidas (datas ISO), para guardar o ficheiro original com esse nome. */
  periodo?: { de: string; ate: string } | null;
  /** Quantas faturas de despesa foram lidas do ficheiro. */
  faturas?: number;
};

const dataPt = (iso: string) => iso.split("-").reverse().join("/");

/** Importa um ficheiro: extrato do banco, lista de faturas, ou a folha de acerto (as duas coisas). */
export async function importarContas(folhas: Folha[], casas: string[], origem: string): Promise<RelatorioContas> {
  await garantirRegras();
  const linhas: string[] = [];
  let algum = false;
  let periodo: { de: string; ate: string } | null = null;
  let faturas = 0;
  for (const f of folhas) {
    // folha de faturas ou de movimentos? pelo nome da folha; sem pistas, pelo saldo/débito do extrato
    const nome = normalizar(f.nome);
    const cabF = acharCabecalho(f, { fornecedor: /fornecedor|entidade|emitente|comerciante|^empresa$/, total: /^total|^valor|^montante/ }, {});
    const linhaCab = cabF ? (f.linhas[cabF.linha] ?? []).map(chaveCab).join("|") : "";
    const pareceFaturas =
      /FATURA|DESPESA|FORNECEDOR/.test(nome) ||
      (!/EXTRATO|BANCO|MOVIMENT/.test(nome) && Boolean(cabF) && !/saldo|debito|credito/.test(linhaCab));
    const movs = pareceFaturas ? null : lerMovimentosDaFolha(f, casas, origem);
    if (movs?.length) {
      const r = await gravarMovimentos(movs);
      const de = movs.reduce((m, x) => (x.data < m ? x.data : m), "9999");
      const ate = movs.reduce((m, x) => (x.data > m ? x.data : m), "0000");
      linhas.push(`${f.nome}: ${movs.length} movimento(s) de ${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")} — ${r.novos} novo(s), ${r.existentes} já estavam.`);
      algum = true;
      continue;
    }
    const desp = lerDespesasDaFolha(f, casas);
    if (desp?.length) {
      const eFatura = /atcud/.test(linhaCab); // CSV exportado do e-Fatura da AT
      const r = await importarDespesasLote(desp, origem, { at: eFatura });
      const comData = desp.map((d) => d.data).filter((d): d is string => Boolean(d)).sort();
      let per = "";
      if (comData.length) {
        const de = comData[0], ate = comData[comData.length - 1];
        const antes = periodo as { de: string; ate: string } | null;
        periodo = { de: antes && antes.de < de ? antes.de : de, ate: antes && antes.ate > ate ? antes.ate : ate };
        per = ` de ${dataPt(de)} a ${dataPt(ate)}`;
      }
      faturas += desp.length;
      linhas.push(`${f.nome}: ${desp.length} fatura(s) de despesa${per} — ${r.novas} nova(s), ${r.existentes} já estavam.`);
      if (eFatura) linhas.push(`Ficheiro do e-Fatura: ${r.marcadasAt} fatura(s) marcadas agora como confirmadas na AT (as outras já estavam marcadas).`);
      // faturas carregadas que o site não conseguiu ler: liga-as agora às que chegaram
      const { ligarFaturasIlegiveis } = await import("./ligarFaturas");
      const ligadas = await ligarFaturasIlegiveis(1).catch(() => 0);
      if (ligadas) linhas.push(`${ligadas} fatura(s) carregada(s) que o site não conseguiu ler ficaram ligadas às desta importação.`);
      algum = true;
    }
  }
  if (!algum)
    return {
      ok: false,
      titulo: "Não encontrei movimentos nem faturas neste ficheiro.",
      linhas: ["O extrato precisa das colunas Data, Descrição e Montante (ou Débito/Crédito); a lista de faturas, de Fornecedor e Total."],
    };
  const classificados = await classificar();
  const c = await conciliarContas();
  if (periodo) linhas.unshift(`Período das faturas: ${dataPt(periodo.de)} a ${dataPt(periodo.ate)}.`);
  linhas.push(`${classificados} movimento(s) classificados pelas regras.`, ...c.linhas);
  return { ok: true, titulo: "Importado.", linhas, periodo, faturas };
}

/** Linhas coladas (separadas por tabulações ou ponto e vírgula), com cabeçalho. */
export function folhaDeTexto(texto: string): Folha {
  const linhasTxt = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = linhasTxt[0]?.includes("\t") ? "\t" : linhasTxt[0]?.includes(";") ? ";" : ",";
  return {
    nome: "Colado",
    linhas: linhasTxt.map((l) => l.split(sep).map((v) => ({ v: v.trim().replace(/^"|"$/g, ""), f: false }))),
  };
}

// ---------- conferência ----------

/** Valor que a reserva deve trazer ao banco (o recebido ou o total). */
function valoresReserva(r: Reserva) {
  const total = r.total ?? 0;
  const recebido = r.recebido ?? total - (r.comissao ?? 0);
  return [...new Set([r2(recebido), r2(total)].filter((v) => v > 0))];
}

/** Soma exata com um único conjunto de despesas (até 18 candidatas). */
function subconjuntoUnico(valor: number, cand: Despesa[]) {
  const c = cand.slice(0, 18);
  const alvo = Math.round(valor * 100);
  const cent = c.map((d) => Math.round(d.total * 100));
  let achado: number[] | null = null;
  let quantos = 0;
  const passo = (i: number, soma: number, escolha: number[]) => {
    if (quantos > 1 || soma > alvo) return;
    if (soma === alvo && escolha.length) {
      quantos++;
      achado = [...escolha];
      return;
    }
    if (i >= c.length) return;
    escolha.push(i);
    passo(i + 1, soma + cent[i], escolha);
    escolha.pop();
    passo(i + 1, soma, escolha);
  };
  passo(0, 0, []);
  return quantos === 1 && achado ? (achado as number[]).map((i) => c[i]) : null;
}

/**
 * Conferência automática, sem interação (Bruno, 12/12/2026): classifica pelas regras e liga
 * banco ↔ faturas ↔ reposições aos sócios ↔ reservas. Corre ao abrir Banco, Despesas e Recebimentos,
 * depois de cada importação e todas as manhãs na tarefa da Vercel. Nunca impede a página de abrir.
 */
export async function conferirSozinho(): Promise<Conferencia | null> {
  try {
    await classificar();
    return await conciliarContas();
  } catch (e) {
    console.error("[contas] conferência automática falhou:", e);
    return null;
  }
}

export type Conferencia = { despesasPagas: number; reposicoes: number; entradas: number; linhas: string[] };

/**
 * Liga o que não deixa dúvida:
 *  1. saídas do banco ↔ faturas de despesa (mesmo valor, até 7 dias antes e 75 depois da fatura);
 *  2. transferências para os sócios ↔ despesas por repor (um só conjunto de faturas com essa soma);
 *     depois, uma a uma: transferência ↔ fatura sem pagamento com o mesmo valor (fica Reposta, paga pelo sócio);
 *  3. entradas ↔ reservas (valor recebido ou total, de 90 dias antes da entrada a 60 depois da saída).
 */
export async function conciliarContas(): Promise<Conferencia> {
  const [movs, desp, reservas] = await Promise.all([listarMovimentos(), listarDespesas(), listarReservas()]);
  const s = sql();

  // 1. pagamentos de despesas
  const movPagou = new Set(desp.map((d) => d.movimento_id).filter(Boolean));
  const saidas = movs.filter(
    (m) => m.montante < 0 && !movPagou.has(m.id) && !m.parte_de && (m.classe === "Despesa" || m.classe === "Por classificar")
  );
  const semPag = desp.filter((d) => !d.movimento_id && d.data && d.estado !== "Reposto" && d.estado !== "Por repor");
  const parD = new Map<number, Movimento[]>();
  for (const d of semPag) {
    const l = saidas.filter((m) => igual(-m.montante, d.total) && diasEntre(d.data!, m.data) >= -7 && diasEntre(d.data!, m.data) <= 75);
    // dois pagamentos iguais (ex.: duas compras no mesmo supermercado): fica o dos 3 dias da fatura, se for só um
    const perto = l.filter((m) => Math.abs(diasEntre(d.data!, m.data)) <= 3);
    parD.set(d.id, l.length > 1 && perto.length === 1 ? perto : l);
  }
  const parM = new Map<number, number>();
  for (const l of parD.values()) for (const m of l) parM.set(m.id, (parM.get(m.id) ?? 0) + 1);
  let despesasPagas = 0;
  for (const d of semPag) {
    const l = parD.get(d.id)!;
    if (l.length !== 1 || parM.get(l[0].id) !== 1) continue;
    const m = l[0];
    await s`update despesas set movimento_id = ${m.id}, estado = 'Pago pela empresa', pago_por = 'Empresa', atualizado_em = now() where id = ${d.id}`;
    await s`update movimentos set
      classe = case when classe = 'Por classificar' then 'Despesa' else classe end,
      categoria = coalesce(categoria, ${d.categoria}),
      casa = coalesce(casa, ${d.casa})
      where id = ${m.id}`;
    despesasPagas++;
  }

  // 2. reposições aos sócios
  const movRepos = new Set(desp.map((d) => d.reposicao_id).filter(Boolean));
  const porRepor = desp.filter((d) => d.estado === "Por repor" && !d.reposicao_id && d.data);
  let reposicoes = 0;
  const usadas = new Set<number>();
  const movUsadas = new Set<number>();
  for (const m of movs.filter((x) => x.classe === "Reposição aos sócios" && x.montante < 0 && !movRepos.has(x.id))) {
    const cand = porRepor
      .filter((d) => !usadas.has(d.id) && d.data! <= m.data && diasEntre(d.data!, m.data) <= 400)
      .sort((a, b) => (a.data! < b.data! ? 1 : -1));
    const conj = subconjuntoUnico(-m.montante, cand);
    if (!conj) continue;
    for (const d of conj) {
      usadas.add(d.id);
      await s`update despesas set reposicao_id = ${m.id}, estado = 'Reposto', atualizado_em = now() where id = ${d.id}`;
    }
    movUsadas.add(m.id);
    reposicoes++;
  }

  // 2b. reposições uma a uma (Bruno, 12/12/2026): a empresa devolveu aos sócios, mais tarde, cada fatura
  // que eles pagaram do bolso, com uma transferência do mesmo valor. A fatura pode estar ainda como
  // "Pendente" (sem pagamento no banco). Liga pelo valor exato, fatura antes da transferência (até 450 dias),
  // só quando não há dúvida; com valores repetidos, fica a fatura mais próxima na data, se a escolha for recíproca.
  const transf = movs.filter(
    (x) => x.classe === "Reposição aos sócios" && x.montante < 0 && !movRepos.has(x.id) && !movUsadas.has(x.id)
  );
  const semLigacao = desp.filter(
    (d) => d.data && !d.movimento_id && !d.reposicao_id && !usadas.has(d.id) && d.estado !== "Pago pela empresa"
  );
  const parT = new Map<number, Despesa[]>();
  for (const m of transf)
    parT.set(
      m.id,
      semLigacao.filter((d) => igual(d.total, -m.montante) && diasEntre(d.data!, m.data) >= 0 && diasEntre(d.data!, m.data) <= 450)
    );
  const socio = (m: Movimento) => (/RUBIA/.test(normalizar(m.descricao)) && !/BRUNO|JUSTINO/.test(normalizar(m.descricao)) ? "Rúbia" : "Bruno");
  const feitasT = new Set<number>();
  const feitasDT = new Set<number>();
  const ligarReposicao = async (m: Movimento, d: Despesa) => {
    await s`update despesas set reposicao_id = ${m.id}, estado = 'Reposto',
      pago_por = case when pago_por = 'Empresa' or pago_por is null or pago_por = '' then ${socio(m)} else pago_por end,
      atualizado_em = now() where id = ${d.id}`;
    feitasT.add(m.id);
    feitasDT.add(d.id);
    reposicoes++;
  };
  for (let volta = 0; volta < 20; volta++) {
    let mudou = false;
    const restT = transf.filter((m) => !feitasT.has(m.id));
    const livresDe = (m: Movimento) => parT.get(m.id)!.filter((d) => !feitasDT.has(d.id));
    const rivaisDe = (d: Despesa) => restT.filter((m) => !feitasT.has(m.id) && livresDe(m).some((x) => x.id === d.id));
    for (const m of restT) {
      if (feitasT.has(m.id)) continue;
      const l = livresDe(m);
      if (!l.length) continue;
      let d: Despesa | null = null;
      if (l.length === 1 && rivaisDe(l[0]).length === 1) d = l[0];
      else {
        // valores repetidos: a fatura mais próxima (antes) da transferência, e essa transferência é a mais próxima dela
        const ord = [...l].sort((a, b) => diasEntre(a.data!, m.data) - diasEntre(b.data!, m.data));
        const c = ord[0];
        if (ord.length > 1 && diasEntre(ord[1].data!, m.data) === diasEntre(c.data!, m.data)) continue;
        const rv = rivaisDe(c).sort((a, b) => diasEntre(c.data!, a.data) - diasEntre(c.data!, b.data));
        if (rv[0]?.id !== m.id || (rv.length > 1 && diasEntre(c.data!, rv[1].data) === diasEntre(c.data!, m.data))) continue;
        d = c;
      }
      await ligarReposicao(m, d);
      mudou = true;
    }
    if (!mudou) break;
  }

  // 3. recebimentos das reservas
  const resLigadas = new Set(movs.map((m) => m.reserva_id).filter(Boolean));
  const entradas = movs.filter(
    (m) => m.montante > 0 && !m.reserva_id && (m.classe === "Por classificar" || CLASSES_RECEITA.includes(m.classe))
  );
  const livres = reservas.filter((r) => !r.cancelada && !resLigadas.has(r.id) && r.checkin && (r.total ?? 0) > 0);
  const parE = new Map<number, Reserva[]>();
  for (const m of entradas)
    parE.set(
      m.id,
      livres.filter((r) => {
        const fim = r.checkout ?? r.checkin!;
        return (
          valoresReserva(r).some((v) => igual(v, m.montante, 0.05)) &&
          m.data >= somarDias(r.checkin!, -90) &&
          m.data <= somarDias(fim, 60) &&
          (m.classe === "Receita Airbnb" ? r.plataforma === "Airbnb" : m.classe === "Receita Booking" ? r.plataforma === "Booking" : true)
        );
      })
    );
  const parR = new Map<number, number>();
  for (const l of parE.values()) for (const r of l) parR.set(r.id, (parR.get(r.id) ?? 0) + 1);
  let ligadasE = 0;
  const feitasE = new Set<number>();
  const feitasR = new Set<number>();
  for (const m of entradas) {
    const l = parE.get(m.id)!;
    if (l.length !== 1 || parR.get(l[0].id) !== 1) continue;
    const r = l[0];
    const classe: Classe =
      m.classe !== "Por classificar" ? m.classe : r.plataforma === "Airbnb" ? "Receita Airbnb" : r.plataforma === "Booking" ? "Receita Booking" : "Receita direta";
    await s`update movimentos set reserva_id = ${r.id}, classe = ${classe}, casa = coalesce(casa, ${r.al}) where id = ${m.id}`;
    ligadasE++;
    feitasE.add(m.id);
    feitasR.add(r.id);
  }

  // valores repetidos (ex.: duas estadias de 448,14 € e dois pagamentos de 448,14 €): liga cada entrada
  // à estadia mais próxima na data, só quando a escolha é recíproca e sem empate
  const distancia = (m: Movimento, r: Reserva) => {
    const ent = Math.abs(diasEntre(r.checkin!, m.data));
    const sai = Math.abs(diasEntre(r.checkout ?? r.checkin!, m.data));
    return r.plataforma === "Airbnb" ? ent : r.plataforma === "Booking" ? sai : Math.min(ent, sai);
  };
  const melhor = <T,>(l: { x: T; d: number }[]) => {
    const o = [...l].sort((a, b) => a.d - b.d);
    return o.length && o[0].d <= 45 && (o.length === 1 || o[1].d > o[0].d) ? o[0].x : null;
  };
  for (let volta = 0; volta < 20; volta++) {
    let mudou = false;
    const restE = entradas.filter((m) => !feitasE.has(m.id));
    const melhorDeE = new Map<number, Reserva | null>();
    for (const m of restE)
      melhorDeE.set(m.id, melhor(parE.get(m.id)!.filter((r) => !feitasR.has(r.id)).map((r) => ({ x: r, d: distancia(m, r) }))));
    for (const m of restE) {
      const r = melhorDeE.get(m.id);
      if (!r || feitasR.has(r.id)) continue;
      const rivais = restE.filter((e) => !feitasE.has(e.id) && parE.get(e.id)!.some((x) => x.id === r.id));
      if (melhor(rivais.map((e) => ({ x: e, d: distancia(e, r) })))?.id !== m.id) continue;
      const classe: Classe =
        m.classe !== "Por classificar" ? m.classe : r.plataforma === "Airbnb" ? "Receita Airbnb" : r.plataforma === "Booking" ? "Receita Booking" : "Receita direta";
      await s`update movimentos set reserva_id = ${r.id}, classe = ${classe}, casa = coalesce(casa, ${r.al}) where id = ${m.id}`;
      ligadasE++;
      feitasE.add(m.id);
      feitasR.add(r.id);
      mudou = true;
    }
    if (!mudou) break;
  }

  // localidade das despesas pagas com cartão (o extrato diz onde foi a compra)
  await preencherCidadesDoBanco();

  const linhas = [
    `${despesasPagas} fatura(s) de despesa ligadas ao pagamento no banco.`,
    `${reposicoes} transferência(s) para os sócios ligadas às despesas que repõem.`,
    `${ligadasE} entrada(s) ligadas a reservas.`,
  ];
  return { despesasPagas, reposicoes, entradas: ligadasE, linhas };
}

// ---------- listas para a conferência à mão ----------

/** Despesas que podem corresponder a uma saída do banco (por proximidade de valor e data). */
export function despesasCandidatas(m: Movimento, desp: Despesa[]) {
  const perto = desp.filter((d) => d.data && Math.abs(diasEntre(d.data, m.data)) <= 120);
  const porValor = perto
    .map((d) => ({ d, dif: Math.abs(d.total + m.montante), dias: Math.abs(diasEntre(d.data!, m.data)) }))
    .sort((a, b) => a.dif - b.dif || a.dias - b.dias)
    .slice(0, 8)
    .map((x) => x.d);
  // pagamento parcial (sinal, prestação): faturas maiores do mesmo fornecedor
  const palavras = new Set(normalizar(m.descricao).split(" ").filter((p) => p.length >= 4));
  const doFornecedor = perto.filter(
    (d) =>
      !porValor.includes(d) &&
      d.total > -m.montante &&
      normalizar(d.fornecedor).split(" ").some((p) => p.length >= 4 && palavras.has(p))
  );
  return [...porValor, ...doFornecedor.slice(0, 4)];
}

/** Reservas que podem corresponder a uma entrada (por proximidade de valor e data). */
export function reservasCandidatas(m: Movimento, reservas: Reserva[]) {
  return reservas
    .filter((r) => !r.cancelada && r.checkin && m.data >= somarDias(r.checkin, -120) && m.data <= somarDias(r.checkout ?? r.checkin, 90))
    .map((r) => ({ r, dif: Math.min(...valoresReserva(r).map((v) => Math.abs(v - m.montante)), Infinity) }))
    .sort((a, b) => a.dif - b.dif)
    .slice(0, 8)
    .map((x) => x.r);
}
