import { list } from "@vercel/blob";
import Link from "next/link";
import { atribuirCasaAcao, marcarAtDespesaAcao, marcarFechoMesAcao, marcarPorReporAcao } from "../acoes-contas";
import { exigirSessao } from "../lib/acesso";
import { MESES, dataPT, eur, hojeISO } from "../lib/calculos";
import { CATEGORIAS, CORES_ESTADO, ESTADOS_DESPESA, GERAL, type Despesa, dedutivel } from "../lib/contas-comum";
import { conferirSozinho, listarDespesas, listarFechoMeses, listarMovimentos, type FechoMes, type PassoFechoMes } from "../lib/contas";
import { temBaseDados } from "../lib/db";
import { listarAlojamentos } from "../lib/reservas";
import { CheckboxAuto } from "../componentes/CheckboxAuto";
import { SelectAuto } from "../componentes/Filtros";
import FormContas from "../componentes/FormContas";
import UploadDespesa from "../componentes/UploadDespesa";
import { SemBaseDados, Titulo, botao, botaoSec, campo, cartao } from "../componentes/ui";

const PASSOS_FECHO: { passo: PassoFechoMes; titulo: string; descricao: string }[] = [
  {
    passo: "at",
    titulo: "Comparado com o e-Fatura (AT)",
    descricao: "Verificado no Portal das Finanças se há faturas destes fornecedores ainda por importar.",
  },
  {
    passo: "digitalizado",
    titulo: "Faturas digitalizadas",
    descricao: "Todas as faturas do mês digitalizadas e guardadas na pasta do OneDrive desse mês.",
  },
  {
    passo: "banco",
    titulo: "Conferido com o extrato (Millennium)",
    descricao: "O que foi pago pela empresa confere com o extrato do Millennium bcp desse mês.",
  },
];

const ORDENS = [
  { valor: "data-desc", texto: "Data da fatura (mais recentes)" },
  { valor: "data-asc", texto: "Data da fatura (mais antigas)" },
  { valor: "valor-desc", texto: "Valor (maior primeiro)" },
  { valor: "fornecedor", texto: "Fornecedor (A-Z)" },
];

function nomeMes(mes: string) {
  const [a, m] = mes.split("-");
  return `${MESES[Number(m) - 1]} ${a}`;
}

export const maxDuration = 120;

export default async function Despesas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  const hoje = hojeISO();
  await conferirSozinho(); // conferência automática com o banco, sem botão
  const [todas, als, movs, fechos, importados] = await Promise.all([
    listarDespesas(),
    listarAlojamentos(),
    listarMovimentos(),
    listarFechoMeses(),
    list({ prefix: "importacoes-faturas/", limit: 200 })
      .then((r) => r.blobs)
      .catch(() => []),
  ]);
  const ficheirosImportados = importados
    .map((b) => {
      const nome = b.pathname.split("/").pop() ?? b.pathname;
      const m = nome.match(/^(\d{4}-\d{2}-\d{2})_a_(\d{4}-\d{2}-\d{2})_(.+)$/);
      return {
        caminho: b.pathname,
        de: m?.[1] ?? null,
        ate: m?.[2] ?? null,
        nome: (m?.[3] ?? nome).replace(/-[A-Za-z0-9]{20,}(\.[a-z0-9]+)$/i, "$1"),
        enviado: new Date(b.uploadedAt).toISOString().slice(0, 10),
      };
    })
    .sort((a, b) => (b.ate ?? "").localeCompare(a.ate ?? "") || b.enviado.localeCompare(a.enviado));
  const anos = [...new Set(todas.map((d) => d.data?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse();
  if (!anos.includes(hoje.slice(0, 4))) anos.unshift(hoje.slice(0, 4));
  const ano = sp.ano ?? hoje.slice(0, 4);
  const mes = sp.mes ?? "Todos";
  const casa = sp.casa ?? "Todas";
  const categoria = sp.categoria ?? "Todas";
  const estado = sp.estado ?? "Todos";
  const cidade = sp.cidade ?? "Todas";
  const q = (sp.q ?? "").trim().toLowerCase();
  const ordem = ORDENS.some((o) => o.valor === sp.ordem) ? (sp.ordem as string) : "data-desc";
  const casas = [...als.map((a) => a.nome), GERAL];

  const lista = todas
    .filter((d) => {
      if (ano !== "Todos" && d.data?.slice(0, 4) !== ano) return false;
      if (mes !== "Todos" && Number(d.data?.slice(5, 7)) !== Number(mes)) return false;
      if (casa !== "Todas" && (casa === "Sem casa" ? d.casa : d.casa !== casa)) return false;
      if (categoria !== "Todas" && (categoria === "Sem categoria" ? d.categoria : d.categoria !== categoria)) return false;
      if (estado !== "Todos" && d.estado !== estado) return false;
      if (cidade !== "Todas" && (cidade === "Sem cidade" ? d.cidade : d.cidade !== cidade)) return false;
      if (q && ![d.fornecedor, d.documento, d.nif_fornecedor, d.notas, d.ficheiro, d.cidade].join(" ").toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      // sem data ficam sempre no fim; em caso de empate, a última registada primeiro
      const semData = Number(!a.data) - Number(!b.data);
      if (semData) return semData;
      const porData = (a.data ?? "").localeCompare(b.data ?? "");
      const r =
        ordem === "data-asc" ? porData
        : ordem === "valor-desc" ? b.total - a.total
        : ordem === "fornecedor" ? (a.fornecedor ?? "").localeCompare(b.fornecedor ?? "", "pt")
        : -porData;
      return r || (ordem === "data-asc" ? a.id - b.id : b.id - a.id);
    });
  const soma = (f: (d: (typeof lista)[number]) => number) => lista.reduce((s, d) => s + f(d), 0);
  const porRepor = todas.filter((d) => d.estado === "Por repor");
  const pendentes = todas.filter((d) => d.estado === "Pendente");
  // Ponto de situação: saídas do banco já classificadas como despesa mas sem fatura ligada no
  // site — são as que faltam pedir/importar para o contabilista (mesma regra do /gestao/banco).
  const despDoMov = new Map<number, Despesa[]>();
  for (const d of todas) {
    for (const id of [d.movimento_id, d.reposicao_id]) if (id) despDoMov.set(id, [...(despDoMov.get(id) ?? []), d]);
  }
  const despPorId = new Map(todas.map((d) => [d.id, d]));
  for (const m of movs) {
    const d = m.parte_de ? despPorId.get(m.parte_de) : undefined;
    if (d) despDoMov.set(m.id, [...(despDoMov.get(m.id) ?? []), d]);
  }
  const semFaturaBanco = movs.filter(
    (m) => m.montante < 0 && m.classe === "Despesa" && m.categoria !== "Banco" && !despDoMov.has(m.id)
  );

  // Fecho do mês: três passos manuais (fora do que o site calcula sozinho). Por omissão mostra o
  // mês passado (o que normalmente se está a fechar nos primeiros dias do mês seguinte).
  const mesPassado = (() => {
    const [a, m] = hoje.slice(0, 7).split("-").map(Number);
    const d = new Date(Date.UTC(a, m - 2, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  })();
  const mesesComDados = [...new Set([...todas.map((d) => d.data?.slice(0, 7)), ...movs.map((m) => m.data.slice(0, 7))].filter(Boolean) as string[])];
  const mesesFecho = [...new Set([hoje.slice(0, 7), mesPassado, ...mesesComDados])].sort().reverse().slice(0, 18);
  const mesFecho = mesesFecho.includes(sp.fecho ?? "") ? (sp.fecho as string) : mesPassado;
  const fechoMes: FechoMes = fechos.find((f) => f.mes === mesFecho) ?? {
    mes: mesFecho,
    at_conferido_em: null,
    digitalizado_em: null,
    banco_conferido_em: null,
  };

  const filtros = new URLSearchParams({ tipo: "despesas", ano, mes, casa, categoria, estado, cidade, q: sp.q ?? "" }).toString();
  // cidades das despesas do ano escolhido, as mais frequentes primeiro
  const contaCidades = new Map<string, number>();
  for (const d of todas) if (d.cidade && (ano === "Todos" || d.data?.slice(0, 4) === ano)) contaCidades.set(d.cidade, (contaCidades.get(d.cidade) ?? 0) + 1);
  const cidades = [...contaCidades].sort((a, b) => b[1] - a[1]);
  const semCasa = lista.filter((d) => !d.casa);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo sub={`${lista.length} fatura(s) · ${eur(soma((d) => d.total))} · IVA dedutível ${eur(soma((d) => dedutivel(d)))}`}>
          Despesas
        </Titulo>
        <div className="flex flex-wrap gap-2">
          <a href={`/gestao/exportar/contas?${filtros}`} className={botaoSec}>
            Descarregar Excel
          </a>
          <Link href="/gestao/despesas/nova" className={botaoSec}>
            + Nova despesa
          </Link>
          <Link href="/gestao/despesas/ficheiros" className={botaoSec}>
            📁 Ver ficheiros
          </Link>
          <UploadDespesa />
        </div>
      </div>

      {/* Importar faturas no início da página (pedido do Bruno, 11/12/2026) */}
      <section className={cartao}>
        <h2 id="importar" className="font-display text-xl">Importar faturas</h2>
        <p className="mt-1 text-sm text-cinza">
          <strong>Faturas da AT:</strong> no e-Fatura (Adquirente → Consultar faturas), filtre o período, exporte o ficheiro e carregue-o
          aqui tal como sai. O site lê o NIF e o nome do emitente, o nº (sem o ATCUD), as notas de crédito e ignora as anuladas; no fim
          diz o período das faturas e guarda o ficheiro em &quot;Ficheiros importados&quot;.
        </p>
        <p className="mt-1 text-sm text-cinza">
          A folha de acerto (Acerto_Particular_Empresa_JustRuby.xlsx) traz as faturas e o extrato classificado de uma vez. Também
          serve qualquer lista com as colunas Fornecedor e Total (e, se houver, Data, Nº, NIF, IVA, Casa, Categoria, Estado). Nada é
          duplicado: a mesma fatura (fornecedor + nº) só completa o que faltar.
        </p>
        <div className="mt-3">
          <FormContas
            rotuloFicheiro="Ficheiro (.xlsx ou .csv)"
            dicaColar={"Data\tFornecedor\tNIF fornecedor\tNº documento\tNIF cliente\tTotal\tIVA\tCasa\tCategoria\tFicheiro\n15/08/2026\tPingo Doce\t500829993\tFS 1/123\t518785483\t42,10\t3,20\tKingdom of Stone\tConsumíveis e supermercado\t08_Faturas Despesas Ago26/pingo.pdf"}
          />
        </div>
        <div className="mt-5">
          <h3 className="font-semibold">Ficheiros importados</h3>
          {ficheirosImportados.length === 0 ? (
            <p className="mt-1 text-sm text-cinza">Ainda nenhum ficheiro guardado.</p>
          ) : (
            <ul className="mt-1 divide-y divide-black/5 text-sm">
              {ficheirosImportados.map((fi) => (
                <li key={fi.caminho} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <div className="font-medium">{fi.de && fi.ate ? `${dataPT(fi.de)} a ${dataPT(fi.ate)}` : "Período desconhecido"}</div>
                    <div className="text-xs text-cinza">
                      {fi.nome} · carregado a {dataPT(fi.enviado)}
                    </div>
                  </div>
                  <a
                    href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(fi.caminho)}&download=1`}
                    className="rounded border border-black/15 px-2 py-1 text-xs font-semibold hover:border-black/40"
                  >
                    Descarregar
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {mes !== "Todos" && (
        // Resumo do mês escolhido no filtro, bem à vista no topo (pedido do Bruno, 10/12/2026).
        // Respeita os outros filtros (casa, categoria, estado, cidade, procura).
        <section className={`${cartao} border-2 border-ouro/60`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-cinza">
            Despesa total de {MESES[Number(mes) - 1]} {ano === "Todos" ? "(todos os anos)" : ano}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span className="text-3xl font-semibold tabular-nums">{eur(soma((d) => d.total))}</span>
            <span className="text-lg font-semibold tabular-nums">{lista.length} fatura(s)</span>
          </div>
          <div className="mt-1 text-xs text-cinza">IVA dedutível {eur(soma((d) => dedutivel(d)))}</div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/gestao/despesas?ano=Todos&estado=Por+repor" className={`${cartao} block hover:border-ouro`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-cinza">A repor aos sócios</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{eur(porRepor.reduce((s, d) => s + d.total, 0))}</div>
          <div className="text-xs text-cinza">{porRepor.length} fatura(s) pagas pelo Bruno ou pela Rúbia</div>
        </Link>
        <Link href="/gestao/despesas?ano=Todos&estado=Pendente" className={`${cartao} block hover:border-ouro`}>
          <div className="text-xs font-semibold uppercase tracking-wide text-cinza">Sem pagamento no banco</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{eur(pendentes.reduce((s, d) => s + d.total, 0))}</div>
          <div className="text-xs text-cinza">{pendentes.length} fatura(s) pendentes: ainda sem extrato ou pagas por um sócio</div>
        </Link>
        <Link
          href="/gestao/banco?ano=Todos&mes=Todos&ver=Sa%C3%ADdas+sem+fatura"
          className={`${cartao} block hover:border-ouro ${semFaturaBanco.length > 0 ? "border-2 border-[#c0392b]/40" : ""}`}
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-cinza">Saídas no banco sem fatura</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {eur(Math.abs(semFaturaBanco.reduce((s, m) => s + m.montante, 0)))}
          </div>
          <div className="text-xs text-cinza">
            {semFaturaBanco.length} movimento(s) já saíram do banco como despesa, mas falta a fatura — o que ainda falta pedir/importar
            para o contabilista
          </div>
        </Link>
      </div>

      <section className={cartao}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Fecho do mês</h2>
            <p className="mt-1 text-xs text-cinza">
              O site não confirma estes três passos sozinho — é o Claude quem verifica (AT, pasta do mês no OneDrive, extrato) e
              marca aqui depois de o fazer.
            </p>
          </div>
          <form className="flex items-end gap-2">
            <input type="hidden" name="ano" value={ano} />
            <input type="hidden" name="mes" value={mes} />
            <SelectAuto
              name="fecho"
              rotulo="Mês a fechar"
              value={mesFecho}
              opcoes={mesesFecho.map((m) => ({ valor: m, texto: nomeMes(m) }))}
            />
          </form>
        </div>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {PASSOS_FECHO.map(({ passo, titulo, descricao }) => {
            const campoData = (
              { at: fechoMes.at_conferido_em, digitalizado: fechoMes.digitalizado_em, banco: fechoMes.banco_conferido_em } as const
            )[passo];
            return (
              <li key={passo} className="rounded-lg border border-black/10 p-3">
                <form action={marcarFechoMesAcao}>
                  <input type="hidden" name="mes" value={mesFecho} />
                  <input type="hidden" name="passo" value={passo} />
                  <label className="flex items-start gap-2 text-sm font-semibold">
                    <CheckboxAuto defaultChecked={Boolean(campoData)} />
                    {titulo}
                  </label>
                </form>
                <p className="mt-1 text-xs text-cinza">{descricao}</p>
                <p className="mt-1 text-xs text-cinza">{campoData ? `Feito em ${dataPT(campoData.slice(0, 10))}` : "Por fazer"}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <form className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        <SelectAuto name="ano" rotulo="Ano" value={ano} opcoes={["Todos", ...anos].map((a) => ({ valor: a, texto: a }))} />
        <SelectAuto
          name="mes"
          rotulo="Mês"
          value={mes}
          opcoes={[{ valor: "Todos", texto: "Todos" }, ...MESES.map((m, i) => ({ valor: String(i + 1), texto: m }))]}
        />
        <SelectAuto name="casa" rotulo="Casa" value={casa} opcoes={["Todas", ...casas, "Sem casa"].map((a) => ({ valor: a, texto: a }))} />
        <SelectAuto
          name="categoria"
          rotulo="Categoria"
          value={categoria}
          opcoes={[
            "Todas",
            ...new Set([...CATEGORIAS, ...(todas.map((d) => d.categoria).filter(Boolean) as string[])]),
            "Sem categoria",
          ].map((a) => ({ valor: a, texto: a }))}
        />
        <SelectAuto name="estado" rotulo="Estado" value={estado} opcoes={["Todos", ...ESTADOS_DESPESA].map((a) => ({ valor: a, texto: a }))} />
        <SelectAuto
          name="cidade"
          rotulo="Cidade"
          value={cidade}
          opcoes={[
            { valor: "Todas", texto: "Todas" },
            ...cidades.map(([c, n]) => ({ valor: c, texto: `${c} (${n})` })),
            { valor: "Sem cidade", texto: "Sem cidade" },
          ]}
        />
        <SelectAuto name="ordem" rotulo="Ordenar por" value={ordem} opcoes={ORDENS} />
        <label className="col-span-2 block sm:col-span-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-cinza">Procurar</span>
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Fornecedor, nº…" className={campo} />
        </label>
      </form>

      {lista.length > 0 && (cidade !== "Todas" || casa === "Sem casa") && (
        <form action={atribuirCasaAcao} className={`${cartao} flex flex-wrap items-end gap-3`}>
          <input type="hidden" name="ids" value={lista.map((d) => d.id).join(",")} />
          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-wide text-cinza">Pôr a casa</span>
            <select name="casa" className={campo} defaultValue="">
              <option value="" disabled>
                Escolher…
              </option>
              {casas.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <span className="pb-2 text-sm">
            nas {semCasa.length} despesa(s) desta lista sem casa{cidade !== "Todas" && cidade !== "Sem cidade" ? ` (${cidade})` : ""}
          </span>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="todas" />
            também nas que já têm casa ({lista.length - semCasa.length})
          </label>
          <button className={botao}>Aplicar</button>
        </form>
      )}

      {lista.length === 0 ? (
        <p className="text-cinza">Nenhuma despesa com estes filtros.</p>
      ) : (
        <ul className="divide-y divide-black/5 overflow-hidden rounded-lg border border-black/5 bg-white shadow-sm">
          {lista.map((d) => {
            // Pago pela empresa: diretamente (estado "Pago pela empresa") ou por reposição ao sócio que adiantou.
            const pagoEmpresa = d.estado === "Pago pela empresa" || d.estado === "Reposto";
            return (
            <li key={d.id} className="px-4 py-3 hover:bg-pedra/40">
              <div className="mb-1.5 flex items-center gap-1.5">
                <form action={marcarAtDespesaAcao} className="inline-flex">
                  <input type="hidden" name="id" value={d.id} />
                  <label
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      d.at_confirmada_em ? "bg-[#e3f1e5] text-[#1f5f2b]" : "border border-black/15 text-cinza"
                    }`}
                    title="Confirmado no e-Fatura da AT (verificado e marcado pelo Claude)"
                  >
                    <CheckboxAuto defaultChecked={Boolean(d.at_confirmada_em)} />
                    AT
                  </label>
                </form>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    pagoEmpresa ? "bg-[#e3f1e5] text-[#1f5f2b]" : "border border-black/15 text-cinza"
                  }`}
                  title="Pago pela empresa (direto ou por reposição)"
                >
                  Empresa
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    d.ficheiro ? "bg-[#e3f1e5] text-[#1f5f2b]" : "border border-black/15 text-cinza"
                  }`}
                  title={
                    d.ficheiro
                      ? `Fatura digitalizada: ${d.ficheiro.startsWith("blob:") ? "ficheiro enviado no site" : d.ficheiro}`
                      : "Ainda sem a fatura digitalizada"
                  }
                >
                  Digit.
                </span>
              </div>
              <Link href={`/gestao/despesas/${d.id}`} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{d.fornecedor || "—"}</div>
                  <div className="truncate text-xs text-cinza">
                    {dataPT(d.data)} · {d.documento || "sem nº"} · {d.cidade || "sem cidade"} · {d.casa || "sem casa"} · {d.categoria || "sem categoria"}
                    {d.pago_por !== "Empresa" && ` · pago por ${d.pago_por}`}
                    {d.itens && ` · ${d.itens.split("\n").filter(Boolean).length} item(s)`}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold tabular-nums">{eur(d.total)}</div>
                  <span className={`mt-0.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${CORES_ESTADO[d.estado] ?? ""}`}>{d.estado}</span>
                </div>
              </Link>
              {d.estado === "Pendente" && (
                <form action={marcarPorReporAcao} className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <input type="hidden" name="id" value={d.id} />
                  <span className="text-cinza">Foi paga por um sócio?</span>
                  <button name="quem" value="Bruno" className="rounded border border-black/15 px-2 py-1 font-semibold hover:border-black/40">
                    Bruno
                  </button>
                  <button name="quem" value="Rúbia" className="rounded border border-black/15 px-2 py-1 font-semibold hover:border-black/40">
                    Rúbia
                  </button>
                </form>
              )}
            </li>
            );
          })}
        </ul>
      )}

    </div>
  );
}
