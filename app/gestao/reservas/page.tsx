import { sincronizarAgendaSeAntiga } from "../lib/agendaOutlook";
import { verificarMailtrap } from "@/app/gestao/lib/entradaEmail";
import AtualizarSozinho from "../componentes/AtualizarSozinho";
import Link from "next/link";
import { exigirSessao } from "../lib/acesso";
import { PLATAFORMAS, calcular, contaNaEmpresa, dataPT, eur, hojeISO, somarNaoFaturadas, type Estado } from "../lib/calculos";
import { temBaseDados } from "../lib/db";
import { listarMovimentos } from "../lib/contas";
import { entradasPorReserva, inicioExtrato, recebimentoDe } from "../lib/porReceber";
import { listarAlojamentos, listarReservas } from "../lib/reservas";
import { listarEmailsPendentes, listarPedidosNovos, verificarEmailSeAntigo } from "../lib/emailsReservas";
import { SelectVarios } from "../componentes/Filtros";
import { Etiqueta, SemBaseDados, Titulo, botao, botaoSec, campo } from "../componentes/ui";

/** Valores escolhidos num filtro (o parâmetro pode vir repetido); "Todos"/"Todas" = sem filtro. */
const varios = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v : v ? [v] : []).filter((x) => x && x !== "Todos" && x !== "Todas");

const ESTADOS: Estado[] = ["Por faturar", "Futura", "Faturado", "Sem fatura", "Cancelada"];

export default async function Reservas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  const hoje = hojeISO();
  // Filtros de escolha múltipla; nada escolhido = tudo (pedido do Bruno, 18/12/2026).
  const ano = varios(sp.ano);
  const al = varios(sp.al);
  const estado = varios(sp.estado);
  const plataforma = varios(sp.plataforma);
  const receb = varios(sp.receb);
  const qTexto = typeof sp.q === "string" ? sp.q : "";
  const q = qTexto.trim().toLowerCase();
  await verificarEmailSeAntigo(); // email just_ruby@outlook.pt: reservas novas do Airbnb
  await sincronizarAgendaSeAntiga(); // entradas e limpezas na agenda do Outlook
  await verificarMailtrap(); // reservas reencaminhadas do Outlook para o Mailtrap
  const [todas, als, emails, pedidosNovos, movs] = await Promise.all([
    listarReservas(),
    listarAlojamentos(),
    listarEmailsPendentes(),
    listarPedidosNovos(),
    listarMovimentos(),
  ]);
  const entradas = entradasPorReserva(movs);
  const inicio = inicioExtrato(movs);
  const novasPorTratar = emails.length + pedidosNovos.length;
  const anos = [...new Set(todas.map((r) => r.checkin?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse();
  if (!anos.includes(hoje.slice(0, 4))) anos.unshift(hoje.slice(0, 4));

  const lista = todas
    .map((r) => ({ r, c: calcular(r, hoje), rb: recebimentoDe(r, entradas, inicio) }))
    .filter(({ r, c, rb }) => {
      if (receb.length) {
        const estadoReceb = rb && rb.falta > 0 ? "Por receber" : rb && rb.falta === 0 ? "Recebido" : null;
        if (!estadoReceb || !receb.includes(estadoReceb)) return false;
      }
      if (ano.length && !ano.includes(r.checkin?.slice(0, 4) ?? "")) return false;
      if (al.length && !al.includes(r.al ?? "")) return false;
      if (estado.length && !estado.includes(c.estado)) return false;
      if (plataforma.length && !plataforma.includes(r.plataforma ?? "")) return false;
      if (q) {
        const t = [r.hospede, r.nif, r.fatura, r.cod_reserva, r.notas, r.morada].join(" ").toLowerCase();
        if (!t.includes(q)) return false;
      }
      return true;
    })
    .reverse(); // mais recentes primeiro
  // o total conta só as faturadas no CentralGest; as outras ficam à parte (pedido do Bruno, 23/12/2026)
  const faturado = lista.filter((x) => contaNaEmpresa(x.c)).reduce((s, x) => s + (x.r.total ?? 0), 0);
  const fora = somarNaoFaturadas(lista);
  const sub = [
    `${lista.length} reserva(s)`,
    `faturado ${eur(faturado)} c/ IVA`,
    ...(fora["Por faturar"].reservas ? [`por faturar ${eur(fora["Por faturar"].total)}`] : []),
    ...(fora.Direto.reservas ? [`Direto, sem fatura ${eur(fora.Direto.total)}`] : []),
  ].join(" · ");
  // por receber (base: extrato do banco), com os filtros escolhidos
  const faltam = lista.filter((x) => x.rb && x.rb.falta > 0);
  const jaDevia = faltam.filter((x) => (x.r.checkin ?? "") <= hoje);
  const futuras = faltam.filter((x) => (x.r.checkin ?? "") > hoje);
  const somaFalta = (l: typeof lista) => l.reduce((s, x) => s + (x.rb?.falta ?? 0), 0);
  const params = (extra: [string, string][] = []) =>
    new URLSearchParams([
      ...ano.map((v): [string, string] => ["ano", v]),
      ...al.map((v): [string, string] => ["al", v]),
      ...estado.map((v): [string, string] => ["estado", v]),
      ...plataforma.map((v): [string, string] => ["plataforma", v]),
      ...(qTexto ? [["q", qTexto] as [string, string]] : []),
      ...extra,
    ]).toString();
  const filtros = params();
  const linkReceb = `/gestao/reservas?${params([["receb", "Por receber"]])}`;
  const exportar = `/gestao/exportar?${filtros}`;

  return (
    <div>
      <AtualizarSozinho />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo sub={sub}>Reservas</Titulo>
        <div className="flex gap-2">
          <a href={exportar} className={botaoSec} title="Descarrega as reservas desta lista (com os filtros escolhidos)">
            Descarregar Excel
          </a>
          <Link href="/gestao/reservas/nova" className={botao}>
            + Nova reserva
          </Link>
        </div>
      </div>
      {novasPorTratar > 0 && (
        <Link
          href="/gestao/reservas/nova"
          className="mb-4 block rounded-lg border border-[#c9a24a] bg-[#fbf5e6] p-3 text-sm font-semibold text-[#6b4f12] hover:underline"
        >
          {novasPorTratar === 1
            ? `1 reserva nova por registar (${emails[0]?.dados.hospede ?? pedidosNovos[0]?.nome ?? "ver"}) — preencher →`
            : `${novasPorTratar} reservas novas por registar (email e pedidos do site) — preencher →`}
        </Link>
      )}

      {inicio && (
        <Link href={linkReceb} className="mb-4 block rounded-lg border border-black/5 bg-white p-4 shadow-sm hover:bg-pedra/40">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-cinza">Por receber</span>
            <span className="font-display text-2xl tabular-nums">{eur(somaFalta(faltam))}</span>
          </div>
          <div className="mt-1 text-sm text-cinza">
            {faltam.length === 0
              ? "Nada por receber nesta lista."
              : `${jaDevia.length} reserva(s) já começadas: ${eur(somaFalta(jaDevia))} · ${futuras.length} futura(s): ${eur(somaFalta(futuras))}`}
          </div>
          <div className="mt-1 text-xs text-cinza">
            Total sem a comissão, menos o que já se recebeu (campo Recebido da reserva ou entradas do extrato ligadas a ela). Extrato desde{" "}
            {dataPT(inicio)}.
          </div>
        </Link>
      )}

      <form className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-6">
        <SelectVarios name="ano" rotulo="Ano" valores={ano} opcoes={anos.map((a) => ({ valor: a, texto: a }))} />
        <SelectVarios name="al" rotulo="Alojamento" valores={al} opcoes={als.map((a) => ({ valor: a.nome, texto: a.nome }))} />
        <SelectVarios name="estado" rotulo="Estado" valores={estado} opcoes={ESTADOS.map((a) => ({ valor: a, texto: a }))} />
        <SelectVarios name="plataforma" rotulo="Plataforma" valores={plataforma} todos="Todas" opcoes={PLATAFORMAS.map((a) => ({ valor: a, texto: a }))} />
        <SelectVarios name="receb" rotulo="Recebimento" valores={receb} opcoes={["Por receber", "Recebido"].map((a) => ({ valor: a, texto: a }))} />
        <label className="col-span-2 block sm:col-span-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-cinza">Procurar</span>
          <input name="q" defaultValue={qTexto} placeholder="Nome, NIF, fatura…" className={campo} />
        </label>
      </form>

      {lista.length === 0 ? (
        <p className="text-cinza">Nenhuma reserva com estes filtros.</p>
      ) : (
        <ul className="divide-y divide-black/5 overflow-hidden rounded-lg border border-black/5 bg-white shadow-sm">
          {lista.map(({ r, c, rb }) => (
            <li key={r.id}>
              {/* Telemóvel (pedido do Bruno, 19/12/2026): nada cortado — nome e valor em cima, datas e
                  noites, casa e plataforma por baixo, estado e recebimento na última linha. */}
              <Link href={`/gestao/reservas/${r.id}`} className="block space-y-1 px-4 py-3 hover:bg-pedra/40">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 break-words font-semibold">{r.hospede || "—"}</div>
                  <div className="shrink-0 font-semibold tabular-nums">
                    {c.faltaValor ? <span className="text-[#7a4b00]">falta valor</span> : eur(r.total)}
                  </div>
                </div>
                <div className="text-sm text-cinza">
                  <span className="whitespace-nowrap">
                    {dataPT(r.checkin)} → {dataPT(r.checkout)}
                  </span>{" "}
                  · <span className="whitespace-nowrap">{c.noites} {c.noites === 1 ? "noite" : "noites"}</span>
                  {/* média bruta por noite: total c/ IVA ÷ noites (pedido do Bruno, 19/12/2026) */}
                  {r.total != null && c.noites > 0 && (
                    <>
                      {" "}
                      · <span className="whitespace-nowrap">{eur(r.total / c.noites)}/noite</span>
                    </>
                  )}
                </div>
                <div className="text-sm text-cinza">
                  {r.al || "sem casa"} · {r.plataforma || "sem plataforma"}
                  {r.fatura && !/^sem fatura$/i.test(r.fatura) ? ` · Fatura ${r.fatura}` : ""}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs tabular-nums">
                  <Etiqueta estado={c.estado} />
                  {rb && rb.falta < rb.esperado && (
                    <span className="text-[#1f5f2b]">
                      recebido {eur(rb.falta === 0 ? Math.max(rb.entrou, rb.esperado) : rb.entrou)}
                      {rb.recebidoPor && rb.entrou === 0 ? ` (${rb.recebidoPor})` : ""}
                    </span>
                  )}
                  {rb && rb.falta > 0 && <span className="font-semibold text-[#8a2b1f]">por receber {eur(rb.falta)}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
