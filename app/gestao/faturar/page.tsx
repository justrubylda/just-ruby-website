import Link from "next/link";
import { associarFatura, confirmarFaturaAcao, marcarFatura } from "../acoes";
import { candidatas, conciliar, docsDaReserva, listarDocs } from "../lib/centralgest";
import { exigirSessao } from "../lib/acesso";
import {
  CENTRALGEST_VENDAS,
  artigoCentralGest,
  calcular,
  dataPT,
  descricaoFatura,
  eur,
  hojeISO,
  numPT,
  precoSemIva,
} from "../lib/calculos";
import { lerConfig, temBaseDados } from "../lib/db";
import { listarMovimentos } from "../lib/contas";
import { CLASSES_RECEITA } from "../lib/contas-comum";
import { listarAlojamentos, listarReservas } from "../lib/reservas";
import Copiar from "../componentes/Copiar";
import FormCentralGest from "../componentes/FormCentralGest";
import { SelectAuto } from "../componentes/Filtros";
import { SemBaseDados, Titulo, botao, botaoSec, campo, cartao } from "../componentes/ui";

export default async function Faturar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  const hoje = hojeISO();
  const ano = sp.ano ?? hoje.slice(0, 4);
  const [todasAntes, als, conferidoEm] = await Promise.all([listarReservas(), listarAlojamentos(), lerConfig("cg_conferido_em")]);
  // cruza com as faturas do CentralGest já guardadas (liga as que não deixam dúvida)
  const conf = await conciliar(todasAntes);
  const todas = conf.ligadas.length ? await listarReservas() : todasAntes;
  const docs = await listarDocs();
  const usados = new Set(todas.filter((r) => !r.cancelada).flatMap((r) => docsDaReserva(r.fatura)));
  const livres = docs.filter((d) => d.total > 0 && !usados.has(d.doc));
  const inicio = todas.reduce((m, r) => (r.checkin && r.checkin < m ? r.checkin : m), "9999");
  const semReserva = conf.semReserva.filter((d) => d.data >= inicio);
  const pendentes = todas
    .map((r) => ({ r, c: calcular(r, hoje) }))
    .filter(({ r, c }) => c.estado === "Por faturar" && (ano === "Todos" || r.checkin?.slice(0, 4) === ano));
  const anos = [...new Set(todas.map((r) => r.checkin?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse();
  const soma = pendentes.reduce((s, x) => s + (x.r.total ?? 0), 0);
  const prontas = pendentes.filter(({ r, c }) => r.pronta_faturar && !c.faltaComissao).length;
  // já faturadas de plataformas com comissão, sem comissão registada: a fatura pode ter saído
  // só com o valor recebido (erro da FR 2.1/90 Iberia Blue, 10/12/2026) — para rever uma a uma
  const faturadasSemComissao = todas
    .map((r) => ({ r, c: calcular(r, hoje) }))
    .filter(({ c }) => c.estado === "Faturado" && c.faltaComissao);
  // dinheiro que entrou no banco e não está ligado a nenhuma reserva: pode ser uma estadia por faturar
  const entradasSoltas = (await listarMovimentos()).filter(
    (m) => m.montante > 0 && !m.reserva_id && (m.classe === "Por classificar" || CLASSES_RECEITA.includes(m.classe))
  );

  return (
    <div>
      <Titulo
        sub={`${pendentes.length} estadia(s) já terminadas sem nº de fatura · ${eur(soma)}${prontas ? ` · ${prontas} pronta(s) a emitir sozinhas` : ""}`}
      >
        Por faturar
      </Titulo>
      <form className="mb-5 max-w-xs">
        <SelectAuto name="ano" rotulo="Ano" value={ano} opcoes={["Todos", ...anos].map((a) => ({ valor: a, texto: a }))} />
      </form>
      <div className="mb-5 max-w-3xl space-y-3 text-sm text-cinza">
        <p>
          Quando os dados de uma estadia estiverem certos, carregue em <strong>Confirmar para faturar</strong>: a tarefa
          diária emite sozinha a fatura no CentralGest e escreve aqui o número, sem precisar de autorizar cada lote na
          conversa. Para emitir já, à mão: no CentralGest Cloud, em <strong>Clientes → Vendas → Novo</strong>, escolha{" "}
          <strong>Fatura-Recibo</strong> (série FR 2.1), cole os campos abaixo e finalize, e depois escreva aqui o número.
        </p>
        <a href={CENTRALGEST_VENDAS} target="_blank" rel="noopener noreferrer" className={`${botaoSec} inline-block`}>
          Abrir o CentralGest ↗
        </a>
      </div>
      {entradasSoltas.length > 0 && (
        <Link
          href="/gestao/banco?ano=Todos&ver=Entradas+sem+reserva"
          className="mb-5 block max-w-3xl rounded-md bg-[#fde8b8] p-3 text-sm text-[#7a4b00] hover:underline"
        >
          {entradasSoltas.length} entrada(s) no banco sem reserva ({eur(entradasSoltas.reduce((s, m) => s + m.montante, 0))}): podem ser
          estadias por registar e faturar → ver no Banco
        </Link>
      )}
      <section className={`${cartao} mb-6 max-w-3xl`}>
        <h2 className="font-display text-xl">Conferência com o CentralGest</h2>
        <p className="mt-1 text-sm text-cinza">
          {docs.length
            ? `${docs.length} documento(s) do CentralGest guardados · última conferência ${conferidoEm ? new Date(conferidoEm).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" }) : "—"}.`
            : "Ainda não há faturas do CentralGest guardadas."}{" "}
          As faturas ligam-se às reservas pelo valor e pelas datas (o nome pode ser outro, ex.: a empresa pedida por
          mensagem). Antes de emitir, veja se a estadia já tem aviso de fatura emitida.
        </p>
        {conf.repetidas.length > 0 && (
          <div className="mt-3 rounded-md bg-[#f6e0dd] p-3 text-sm text-[#8a2b1f]">
            <p className="font-semibold">Nº de fatura usado em mais do que uma reserva</p>
            <ul className="mt-1 list-disc pl-5">
              {conf.repetidas.map((x) => (
                <li key={x.doc}>
                  {x.doc}: {x.reservas.map((r) => `${r.hospede} (${dataPT(r.checkin)})`).join(" e ")}
                </li>
              ))}
            </ul>
          </div>
        )}
        {conf.porConfirmar.length > 0 && (
          <div className="mt-3 rounded-md bg-[#fde8b8] p-3 text-sm text-[#7a4b00]">
            <p className="font-semibold">Faturas com mais do que uma reserva possível (escolha abaixo, em cada estadia)</p>
            <ul className="mt-1 list-disc pl-5">
              {conf.porConfirmar.map((x) => (
                <li key={x.doc.doc}>
                  {x.doc.doc} · {dataPT(x.doc.data)} · {x.doc.cliente} · {eur(x.doc.total)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {semReserva.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold">{semReserva.length} fatura(s) do CentralGest sem reserva no site</summary>
            <ul className="mt-1 list-disc pl-5 text-cinza">
              {semReserva.map((d) => (
                <li key={d.doc}>
                  {d.doc} · {dataPT(d.data)} · {d.cliente} · {eur(d.total)}
                  {d.por_receber ? ` · por receber ${eur(d.por_receber)}` : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold">Conferir agora (colar a lista de Vendas)</summary>
          <div className="mt-3">
            <FormCentralGest />
          </div>
        </details>
      </section>
      {faturadasSemComissao.length > 0 && (
        <details className="mb-5 rounded-lg border border-[#8a2b1f]/40 bg-[#f6e0dd] p-4 text-sm text-[#8a2b1f]">
          <summary className="cursor-pointer font-semibold">
            Rever: {faturadasSemComissao.length} fatura(s) de Airbnb/Booking sem comissão registada na reserva
          </summary>
          <p className="mt-2">
            Nestas reservas não há comissão: confirme na plataforma se o total faturado é o que o hóspede pagou (recebido +
            comissão). Se faltar a comissão, a fatura tem de ser corrigida.
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {faturadasSemComissao.map(({ r }) => (
              <li key={r.id}>
                <Link href={`/gestao/reservas/${r.id}?voltar=/gestao/faturar`} className="underline">
                  {r.hospede || "—"}
                </Link>{" "}
                · {dataPT(r.checkin)} → {dataPT(r.checkout)} · {r.plataforma} · {eur(r.total)} · {r.fatura}
              </li>
            ))}
          </ul>
        </details>
      )}
      {pendentes.length === 0 && <p className="text-cinza">Nada por faturar. 🎉</p>}
      <ul className="space-y-4">
        {pendentes.map(({ r, c }) => {
          const desc = descricaoFatura(r, als);
          const art = artigoCentralGest(r.al);
          const preco = precoSemIva(r);
          const nif = (r.nif ?? "").replace(/\s/g, "") || "999999990";
          const nome = r.nif ? r.hospede || "" : r.hospede || "Consumidor Final";
          const jaEmitidas = candidatas(r, livres);
          return (
            <li key={r.id} className={cartao}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`/gestao/reservas/${r.id}?voltar=/gestao/faturar`} className="font-semibold hover:underline">
                  {r.hospede || "—"}
                </Link>
                <span className="text-lg font-bold tabular-nums">{c.faltaValor ? <span className="text-[#7a4b00]">falta valor</span> : eur(r.total)}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-cinza">
                  {dataPT(r.checkin)} → {dataPT(r.checkout)} · {c.noites} noite(s) · {r.al} · {r.plataforma}
                  {r.cod_reserva && ` · ${r.cod_reserva}`}
                </p>
                <Link href={`/gestao/faturar/${r.id}`} className="text-xs font-semibold text-xisto hover:underline">
                  Pré-visualizar fatura (PDF) ↗
                </Link>
              </div>
              {c.faltaComissao && (
                <div className="mt-3 rounded-md bg-[#f6e0dd] p-3 text-sm font-semibold text-[#8a2b1f]">
                  Falta a comissão do {r.plataforma}. O total a faturar é o que o hóspede pagou (recebido + comissão): preencha a
                  comissão e confirme o total na reserva antes de faturar.
                </div>
              )}
              {jaEmitidas.length > 0 && (
                <div className="mt-3 rounded-md bg-[#f6e0dd] p-3 text-sm text-[#8a2b1f]">
                  <p className="font-semibold">Atenção: pode já estar faturada no CentralGest</p>
                  <ul className="mt-2 space-y-2">
                    {jaEmitidas.map((d) => (
                      <li key={d.doc} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {d.doc} · {dataPT(d.data)} · {d.cliente} · {eur(d.total)}
                        </span>
                        <form action={associarFatura}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="doc" value={d.doc} />
                          <button className={botaoSec}>É esta</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <dl className="mt-3 divide-y divide-black/5 rounded-md border border-black/5 text-sm">
                <CampoCG rotulo="Tipo" valor="Fatura-Recibo (FR 2.1)" />
                <CampoCG rotulo="NIF" valor={nif} copiar={nif} />
                <CampoCG rotulo="Nome" valor={nome} copiar={nome} />
                {r.morada && <CampoCG rotulo="Morada" valor={r.morada} copiar={r.morada} />}
                <CampoCG rotulo="Artigo" valor={`${art.codigo} · ${art.nome}`} copiar={art.codigo} />
                <CampoCG rotulo="Descrição da linha" valor={desc || "Sem texto: escolha o alojamento da reserva."} copiar={desc} />
                <CampoCG rotulo="Qtd." valor="1" />
                <CampoCG
                  rotulo="Preço s/ IVA"
                  valor={preco == null ? "falta valor" : numPT(preco, 4)}
                  copiar={preco == null ? "" : numPT(preco, 4)}
                />
                <CampoCG rotulo="IVA" valor={`${Math.round(r.taxa_iva * 100)} % · ${eur(c.iva)}`} />
                <CampoCG rotulo="Total a confirmar" valor={eur(r.total)} forte />
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {r.pronta_faturar && !c.faltaComissao ? (
                  <>
                    <span className="inline-block rounded-full bg-[#e3f1e5] px-2.5 py-0.5 text-xs font-semibold text-[#1f5f2b]">
                      Pronta para faturar · a tarefa diária emite sozinha
                    </span>
                    <form action={confirmarFaturaAcao}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="pronta" value="0" />
                      <button className={botaoSec}>Desconfirmar</button>
                    </form>
                  </>
                ) : (
                  <form action={confirmarFaturaAcao}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="pronta" value="1" />
                    <button className={botao} disabled={c.faltaValor || c.faltaComissao || !(r.hospede ?? "").trim()}>
                      Confirmar para faturar
                    </button>
                  </form>
                )}
              </div>
              <form action={marcarFatura} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <label className="w-full min-w-0 sm:w-auto sm:flex-1">
                  <span className="sr-only">Nº da fatura</span>
                  <input name="fatura" placeholder="Nº da fatura (ex.: FR 2.1/80)" className={campo} />
                </label>
                <button className={botao}>Guardar nº</button>
                <button name="sem" value="1" className={botaoSec}>
                  Sem fatura
                </button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CampoCG({ rotulo, valor, copiar, forte }: { rotulo: string; valor: string; copiar?: string; forte?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <dt className="w-28 shrink-0 text-xs text-cinza sm:w-36">{rotulo}</dt>
      <dd className={`min-w-0 flex-1 break-words ${forte ? "font-bold tabular-nums" : ""}`}>{valor || "—"}</dd>
      {copiar !== undefined && <Copiar texto={copiar} />}
    </div>
  );
}
