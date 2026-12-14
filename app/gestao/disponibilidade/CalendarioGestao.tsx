"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { noitesEntre } from "@/app/lib/orcamento";
import { apagarBloqueioDisponibilidadeAcao, marcarBloqueioAcao, marcarPrecoPeriodoAcao } from "../acoes";
import { botao, botaoSec, campo, rotulo } from "../componentes/ui";
import type { Origem, Periodo, ReservaCalendario } from "../lib/calendario";

// Calendário de anfitrião, como no Airbnb: clica-se no dia de chegada e depois no de
// saída (o dia de saída não é noite) para marcar o preço dessas noites ou bloqueá-las.
// Um dia já bloqueado no site (feito aqui, não vindo do Airbnb/Booking) abre logo o
// botão para desbloquear, em vez de começar uma seleção.
// Cada reserva (de qualquer plataforma, passada ou futura) mostra o nome do hóspede no
// calendário; ao clicar abre-se o hóspede, as pessoas e as notas da reserva.

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const DIAS = ["S", "T", "Q", "Q", "S", "S", "D"];
const MESES_A_FRENTE = 11;


const COR: Record<Origem, string> = {
  site: "bg-ouro text-preto",
  "airbnb-reserva": "bg-[#e0565b] text-white",
  "airbnb-bloqueio": "bg-[#f3c3c5] text-[#7a1f23]",
  booking: "bg-[#1f4e79] text-white",
};
const PRIORIDADE: Origem[] = ["site", "airbnb-reserva", "booking", "airbnb-bloqueio"];

function Mensagem({ estado }: { estado: string | null }) {
  if (!estado || estado === "ok") return null;
  return (
    <p role="alert" className="mt-2 text-sm font-semibold text-[#8a2b1f]">
      {estado}
    </p>
  );
}

const dataPT = (iso: string) => iso.split("-").reverse().join("/");

/** Cor de uma reserva da base de dados, pela plataforma (para os dias passados). */
const origemDaReserva = (r: ReservaCalendario): Origem =>
  /airbnb/i.test(r.plataforma ?? "") ? "airbnb-reserva" : /booking/i.test(r.plataforma ?? "") ? "booking" : "site";

const primeiroNome = (n: string | null) => (n ?? "").trim().split(/\s+/)[0] || "Hóspede";

export type BloqueioSite = { id: number; inicio: string; fim: string; motivo: string | null };
export type ReservaSite = { id: number; inicio: string; fim: string; resumo: string };

export default function CalendarioGestao({
  al,
  hoje,
  periodos,
  bloqueiosSite,
  reservasSite,
  reservas,
  mesesAtras,
  precos,
}: {
  al: string;
  hoje: string;
  /** Tudo o que está ocupado (site, Airbnb, Booking), para pintar e desativar dias. */
  periodos: Periodo[];
  /** Só os bloqueios feitos no site, com o id, para se poderem desbloquear a partir daqui. */
  bloqueiosSite: BloqueioSite[];
  /** Reservas diretas (não Airbnb/Booking) que também aparecem a dourado, mas não se apagam aqui. */
  reservasSite: ReservaSite[];
  /** Todas as reservas da casa (qualquer plataforma, passadas e futuras), com hóspede e notas. */
  reservas: ReservaCalendario[];
  /** Até quantos meses para trás se pode recuar (para ver reservas passadas). */
  mesesAtras: number;
  /** Preço de cada noite livre (AAAA-MM-DD → €), já calculado no servidor. */
  precos: Record<string, number>;
}) {
  const [desvio, setDesvio] = useState(0);
  const [chegada, setChegada] = useState("");
  const [partida, setPartida] = useState("");
  const [sobre, setSobre] = useState("");
  const [preco, setPreco] = useState("");
  const [minimo, setMinimo] = useState("");
  const [bloqueioAberto, setBloqueioAberto] = useState<BloqueioSite | null>(null);
  const [reservaAberta, setReservaAberta] = useState<ReservaSite | null>(null);
  const [hospedeAberto, setHospedeAberto] = useState<ReservaCalendario | null>(null);
  const [infoAberta, setInfoAberta] = useState<{ iso: string; origem: Origem } | null>(null);
  const [aviso, setAviso] = useState("");

  const [erroPreco, acaoPreco, aEnviarPreco] = useActionState(marcarPrecoPeriodoAcao, null);
  const [erroBloqueio, acaoBloqueio, aEnviarBloqueio] = useActionState(marcarBloqueioAcao, null);

  const origemDoDia = (iso: string): Origem | null => {
    const aqui = periodos.filter((p) => iso >= p.inicio && iso < p.fim).map((p) => p.origem);
    return PRIORIDADE.find((o) => aqui.includes(o)) ?? null;
  };
  const bloqueioNoDia = (iso: string) => bloqueiosSite.find((b) => iso >= b.inicio && iso < b.fim) ?? null;
  const reservaNoDia = (iso: string) => reservasSite.find((r) => iso >= r.inicio && iso < r.fim) ?? null;
  const hospedeNoDia = (iso: string) => reservas.find((r) => iso >= r.inicio && iso < r.fim) ?? null;

  const fecharPaineis = () => {
    setBloqueioAberto(null);
    setReservaAberta(null);
    setInfoAberta(null);
    setHospedeAberto(null);
  };
  const abrirHospede = (r: ReservaCalendario) => {
    setChegada("");
    setPartida("");
    fecharPaineis();
    setHospedeAberto(r);
  };

  const aEscolherPartida = Boolean(chegada && !partida);

  // Dia de saída mais tarde que a primeira ocupação a seguir à chegada não se pode escolher.
  const limiteDaChegada = (inicio: string) => periodos.filter((p) => p.inicio > inicio).map((p) => p.inicio).sort()[0];
  // Um dia ocupado só pode ser a saída se for exatamente a primeira ocupação a seguir à chegada
  // (dia em que a ocupação começa, como no check-out).
  const podeSerSaida = (iso: string) => {
    if (!chegada || iso <= chegada) return false;
    const limite = limiteDaChegada(chegada);
    return !limite || iso <= limite;
  };

  function clicar(iso: string) {
    setAviso("");
    // Dias passados: só se veem (hóspede e notas da reserva, ou a nota do bloqueio).
    if (iso < hoje) {
      const h = hospedeNoDia(iso);
      if (h) return abrirHospede(h);
      const bp = bloqueioNoDia(iso);
      if (bp) {
        setChegada("");
        setPartida("");
        fecharPaineis();
        setBloqueioAberto(bp);
      }
      return;
    }
    // Um dia bloqueado no site abre sempre o desbloqueio, mesmo a meio de uma seleção.
    const b = bloqueioNoDia(iso);
    if (b) {
      setChegada("");
      setPartida("");
      fecharPaineis();
      setBloqueioAberto(b);
      return;
    }
    // Um dia com reserva mostra o hóspede e as notas (a não ser que seja a saída da seleção).
    const h = hospedeNoDia(iso);
    if (h && !(chegada && !partida && podeSerSaida(iso))) return abrirHospede(h);
    // Uma reserva direta é dourada como um bloqueio, mas não se apaga aqui: diz-se onde geri-la.
    const r = reservaNoDia(iso);
    if (r) {
      setChegada("");
      setPartida("");
      fecharPaineis();
      setReservaAberta(r);
      return;
    }
    const o = origemDoDia(iso);
    // Com chegada escolhida, qualquer dia depois dela (também já escolhido) passa a ser a saída:
    // assim muda-se a saída sem recomeçar. Não pode passar da próxima ocupação.
    if (chegada && iso > chegada) {
      const limite = limiteDaChegada(chegada);
      if (limite && iso > limite) {
        setAviso(`A saída não pode passar de ${dataPT(limite)}: a partir daí já há ocupação.`);
        return;
      }
      setPartida(iso);
      return;
    }
    if (!aEscolherPartida || iso <= chegada) {
      // Dia ocupado mas sem bloqueio nem reserva direta correspondente (p.ex. Airbnb/Booking,
      // ou um dia de saída que calha a coincidir com o início de outra ocupação): nunca se
      // fica em silêncio, mostra-se sempre o que é.
      if (o) {
        fecharPaineis();
        setInfoAberta({ iso, origem: o });
        return;
      }
      fecharPaineis();
      setChegada(iso);
      setPartida("");
      return;
    }
  }

  const fimIntervalo = partida || (aEscolherPartida && sobre > chegada ? sobre : "");
  const noIntervalo = (iso: string) => Boolean(chegada && fimIntervalo && iso > chegada && iso < fimIntervalo);

  const meses = Array.from({ length: 6 }, (_, k) => {
    const [ha, hm] = hoje.split("-").map(Number);
    const d = new Date(Date.UTC(ha, hm - 1 + desvio + k, 1));
    return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() };
  });

  // Janela visível (6 meses): para a lista de hóspedes e notas por baixo do calendário.
  const janelaInicio = `${meses[0].ano}-${String(meses[0].mes + 1).padStart(2, "0")}-01`;
  const ultimo = meses[meses.length - 1];
  const janelaFim = new Date(Date.UTC(ultimo.ano, ultimo.mes + 1, 1)).toISOString().slice(0, 10);
  const naJanela = [
    ...reservas
      .filter((r) => r.fim > janelaInicio && r.inicio < janelaFim)
      .map((r) => ({ tipo: "reserva" as const, inicio: r.inicio, r })),
    ...bloqueiosSite
      .filter((b) => b.fim > janelaInicio && b.inicio < janelaFim)
      .map((b) => ({ tipo: "bloqueio" as const, inicio: b.inicio, b })),
  ].sort((a, b) => a.inicio.localeCompare(b.inicio));

  const noites = chegada && partida ? noitesEntre(chegada, partida) : 0;
  const precoMedio = useMemo(() => {
    const vals = Object.values(precos);
    return vals.length ? String(Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)) : "";
  }, [precos]);

  const desenharMes = (ano: number, mes: number) => {
    const primeiro = new Date(Date.UTC(ano, mes, 1));
    const dias = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    const celulas: (string | null)[] = Array((primeiro.getUTCDay() + 6) % 7).fill(null);
    for (let d = 1; d <= dias; d++) celulas.push(`${ano}-${String(mes + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    return (
      <div key={`${ano}-${mes}`}>
        <p className="text-center text-sm font-semibold">
          {MESES[mes]} {ano}
        </p>
        <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
          {DIAS.map((d, i) => (
            <span key={i} className="pb-1 font-semibold text-cinza">
              {d}
            </span>
          ))}
          {celulas.map((iso, i) => {
            if (!iso) return <span key={i} />;
            const passado = iso < hoje;
            const h = hospedeNoDia(iso);
            const bp = passado && !h ? bloqueioNoDia(iso) : null;
            const o = passado ? (h ? origemDaReserva(h) : bp ? "site" : null) : origemDoDia(iso);
            const ponta = iso === chegada || iso === partida;
            const clicavel = o === null || o === "site" || Boolean(h);
            const p = !passado && !o ? precos[iso] : undefined;
            // O nome aparece no dia de chegada e no início de cada semana/mês, como uma faixa.
            const diaSemana = (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;
            const mostrarNome = h && (iso === h.inicio || diaSemana === 0 || iso.endsWith("-01"));
            const titulo = h
              ? `${h.hospede ?? "Hóspede"}${h.hospedes ? ` · ${h.hospedes} pessoas` : ""}${h.plataforma ? ` · ${h.plataforma}` : ""}${h.notas ? ` — ${h.notas}` : ""}`
              : bp
                ? `Bloqueado${bp.motivo ? `: ${bp.motivo}` : ""}`
                : o === "site"
                  ? "Bloqueado no site — clique para desbloquear"
                  : undefined;
            return (
              <button
                key={iso}
                type="button"
                disabled={passado ? !h && !bp : !clicavel && !ponta && !podeSerSaida(iso)}
                onClick={() => clicar(iso)}
                onMouseEnter={() => setSobre(iso)}
                title={titulo}
                className={`flex min-h-10 min-w-0 flex-col items-center justify-center rounded-sm px-0.5 py-1 leading-tight transition-colors ${
                  ponta
                    ? "bg-ouro font-semibold text-preto"
                    : noIntervalo(iso)
                      ? "bg-ouro/25"
                      : passado
                        ? o
                          ? `${COR[o]} cursor-pointer opacity-45`
                          : "text-black/25"
                        : o
                          ? `${COR[o]} ${clicavel ? "cursor-pointer" : "cursor-not-allowed opacity-80"}`
                          : "bg-[#f6f4f0] hover:ring-1 hover:ring-ouro-escuro"
                }`}
              >
                <span>{Number(iso.slice(8))}</span>
                {p != null && <span className="text-[0.62rem] text-cinza">{Math.round(p)}€</span>}
                {mostrarNome && (
                  <span className="w-full truncate text-[0.6rem] font-semibold">
                    {primeiroNome(h.hospede)}
                    {h.notas ? " ✎" : ""}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div onMouseLeave={() => setSobre("")}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold" aria-live="polite">
          {chegada && partida
            ? `${noites} noite${noites > 1 ? "s" : ""} · ${dataPT(chegada)} → ${dataPT(partida)}`
            : aEscolherPartida
              ? "Escolha o dia de saída"
              : "Clique no primeiro dia livre que quer marcar"}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setDesvio((d) => Math.max(-mesesAtras, d - 1))}
            disabled={desvio <= -mesesAtras}
            aria-label="Meses anteriores"
            className="grid h-8 w-8 place-items-center rounded-full border border-black/15 disabled:opacity-30"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => setDesvio((d) => Math.min(MESES_A_FRENTE, d + 1))}
            disabled={desvio >= MESES_A_FRENTE}
            aria-label="Meses seguintes"
            className="grid h-8 w-8 place-items-center rounded-full border border-black/15 disabled:opacity-30"
          >
            ›
          </button>
        </div>
      </div>

      <div className="mt-3 grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">{meses.map((m) => desenharMes(m.ano, m.mes))}</div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-cinza">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-[#f6f4f0] ring-1 ring-black/10" /> Livre
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-ouro" /> Bloqueado no site
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-[#e0565b]" /> Reserva Airbnb
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-[#1f4e79]" /> Booking
        </span>
        <span>Nome no dia = hóspede · ✎ = tem notas · clique para ver</span>
        {desvio !== 0 && (
          <button type="button" onClick={() => setDesvio(0)} className="font-semibold underline underline-offset-2">
            Voltar a hoje
          </button>
        )}
        {(chegada || partida) && (
          <button
            type="button"
            onClick={() => {
              setChegada("");
              setPartida("");
            }}
            className="ml-auto font-semibold underline underline-offset-2"
          >
            Limpar seleção
          </button>
        )}
      </div>

      {aviso && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[#8a2b1f]">
          {aviso}
        </p>
      )}

      {infoAberta && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-ouro-escuro/30 bg-[#fdf8ee] p-4">
          <p className="text-sm font-semibold">
            {dataPT(infoAberta.iso)} já está ocupado
            {infoAberta.origem === "booking"
              ? " no Booking"
              : infoAberta.origem.startsWith("airbnb")
                ? " no Airbnb"
                : ""}
            .
          </p>
          <p className="text-sm text-cinza">
            Para ver ou alterar, use{" "}
            <Link href="/gestao/calendario" className="font-semibold underline underline-offset-2">
              Calendário
            </Link>
            .
          </p>
          <button
            type="button"
            onClick={() => setInfoAberta(null)}
            className="ml-auto text-sm font-semibold underline underline-offset-2"
          >
            Fechar
          </button>
        </div>
      )}

      {bloqueioAberto && (
        <form action={apagarBloqueioDisponibilidadeAcao} className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-ouro-escuro/30 bg-[#fdf8ee] p-4">
          <input type="hidden" name="id" value={bloqueioAberto.id} />
          <div>
            <p className="text-sm font-semibold">
              Bloqueado no site: {dataPT(bloqueioAberto.inicio)} → {dataPT(bloqueioAberto.fim)}
            </p>
            {bloqueioAberto.motivo && <p className="whitespace-pre-line text-sm text-cinza">Nota: {bloqueioAberto.motivo}</p>}
          </div>
          {bloqueioAberto.fim > hoje && <button
            className={botaoSec}
            onClick={(e) => {
              if (!window.confirm("Desbloquear estas datas?")) e.preventDefault();
            }}
          >
            Desbloquear
          </button>}
          <button type="button" onClick={() => setBloqueioAberto(null)} className="text-sm font-semibold underline underline-offset-2">
            Fechar
          </button>
        </form>
      )}

      {hospedeAberto && (
        <div className="mt-4 rounded-md border border-ouro-escuro/30 bg-[#fdf8ee] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">{hospedeAberto.hospede || "Hóspede sem nome"}</p>
              <p className="text-sm text-cinza">
                {dataPT(hospedeAberto.inicio)} → {dataPT(hospedeAberto.fim)} · {noitesEntre(hospedeAberto.inicio, hospedeAberto.fim)} noites
                {hospedeAberto.hospedes ? ` · ${hospedeAberto.hospedes} pessoas` : ""}
                {hospedeAberto.plataforma ? ` · ${hospedeAberto.plataforma}` : ""}
                {hospedeAberto.cod_reserva ? ` · ${hospedeAberto.cod_reserva}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Link href={`/gestao/reservas/${hospedeAberto.id}`} className="text-sm font-semibold underline underline-offset-2">
                Abrir reserva
              </Link>
              <button type="button" onClick={() => setHospedeAberto(null)} className="text-sm font-semibold underline underline-offset-2">
                Fechar
              </button>
            </div>
          </div>
          <p className="mt-2 whitespace-pre-line text-sm">
            {hospedeAberto.notas ? (
              <>
                <span className="font-semibold">Notas: </span>
                {hospedeAberto.notas}
              </>
            ) : (
              <span className="text-cinza">Sem notas. Acrescente-as em “Abrir reserva”.</span>
            )}
          </p>
        </div>
      )}

      {reservaAberta && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-ouro-escuro/30 bg-[#fdf8ee] p-4">
          <p className="text-sm font-semibold">
            Reserva direta: {dataPT(reservaAberta.inicio)} → {dataPT(reservaAberta.fim)} ({reservaAberta.resumo})
          </p>
          <p className="text-sm text-cinza">
            Para alterar ou cancelar, use a página{" "}
            <Link href="/gestao/reservas" className="font-semibold underline underline-offset-2">
              Reservas
            </Link>
            .
          </p>
          <button
            type="button"
            onClick={() => setReservaAberta(null)}
            className="ml-auto text-sm font-semibold underline underline-offset-2"
          >
            Fechar
          </button>
        </div>
      )}

      <div className="mt-6">
        <h3 className="text-sm font-semibold">Hóspedes e notas destes meses</h3>
        {naJanela.length === 0 ? (
          <p className="mt-1 text-sm text-cinza">Não há reservas nem bloqueios nestes meses.</p>
        ) : (
          <ul className="mt-2 divide-y divide-black/5 text-sm">
            {naJanela.map((x) =>
              x.tipo === "reserva" ? (
                <li key={`r-${x.r.id}`} className={`py-2 ${x.r.fim <= hoje ? "text-cinza" : ""}`}>
                  <button type="button" onClick={() => abrirHospede(x.r)} className="text-left">
                    <span className={`mr-2 inline-block h-3 w-3 rounded-sm align-middle ${COR[origemDaReserva(x.r)]}`} />
                    <span className="font-semibold">
                      {dataPT(x.r.inicio)} → {dataPT(x.r.fim)}
                    </span>{" "}
                    · {x.r.hospede || "Hóspede sem nome"}
                    {x.r.hospedes ? ` · ${x.r.hospedes} pessoas` : ""}
                    {x.r.plataforma ? ` · ${x.r.plataforma}` : ""}
                  </button>
                  {x.r.notas && <p className="ml-5 whitespace-pre-line text-xs text-cinza">{x.r.notas}</p>}
                </li>
              ) : (
                <li key={`b-${x.b.id}`} className={`py-2 ${x.b.fim <= hoje ? "text-cinza" : ""}`}>
                  <span className={`mr-2 inline-block h-3 w-3 rounded-sm align-middle ${COR.site}`} />
                  <span className="font-semibold">
                    {dataPT(x.b.inicio)} → {dataPT(x.b.fim)}
                  </span>{" "}
                  · Bloqueado{x.b.motivo ? `: ${x.b.motivo}` : ""}
                </li>
              ),
            )}
          </ul>
        )}
      </div>

      {chegada && <div className="h-44" aria-hidden />}
      {chegada && (
        <div
          role="region"
          aria-label="Ações para as datas escolhidas"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-ouro-escuro/40 bg-[#fdf8ee] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-6px_18px_rgba(0,0,0,0.12)]"
        >
          <p className="text-sm font-semibold">
            {partida
              ? `${noites} noite${noites > 1 ? "s" : ""}: ${dataPT(chegada)} → ${dataPT(partida)}`
              : "Escolha agora o dia em que a casa fica livre outra vez (dia de saída, essa noite já não conta)."}
          </p>
          {partida && (
            <p className="mt-1 text-xs text-cinza">
              Para mudar a saída, clique noutro dia livre até {limiteDaChegada(chegada) ? dataPT(limiteDaChegada(chegada)) : "ao fim do calendário"}.
            </p>
          )}
          {partida && (
            <div className="mt-3 flex flex-wrap items-end gap-4">
              <form action={acaoPreco} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="al" value={al} />
                <input type="hidden" name="inicio" value={chegada} />
                <input type="hidden" name="fim" value={partida} />
                <label className="block">
                  <span className={rotulo}>Preço por noite (€)</span>
                  <input
                    name="preco"
                    inputMode="decimal"
                    value={preco}
                    onChange={(e) => setPreco(e.target.value)}
                    placeholder={precoMedio || "ex.: 150"}
                    className={`${campo} w-28`}
                  />
                </label>
                <label className="block">
                  <span className={rotulo}>Mínimo</span>
                  <input
                    name="noites_min"
                    type="number"
                    min={1}
                    max={30}
                    value={minimo}
                    onChange={(e) => setMinimo(e.target.value)}
                    placeholder="igual"
                    className={`${campo} w-20`}
                  />
                </label>
                <button className={botao} disabled={aEnviarPreco}>
                  {aEnviarPreco ? "A gravar…" : "Gravar preço"}
                </button>
              </form>
              <form action={acaoBloqueio} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="al" value={al} />
                <input type="hidden" name="inicio" value={chegada} />
                <input type="hidden" name="fim" value={partida} />
                <label className="block">
                  <span className={rotulo}>Nota do bloqueio (opcional)</span>
                  <input name="motivo" maxLength={300} placeholder="ex.: contrato, uso próprio, obras" className={`${campo} w-56`} />
                </label>
                <button className={botaoSec} disabled={aEnviarBloqueio}>
                  {aEnviarBloqueio ? "A bloquear…" : "Bloquear estas datas"}
                </button>
              </form>
            </div>
          )}
          <Mensagem estado={partida ? (aEnviarPreco || aEnviarBloqueio ? null : erroPreco || erroBloqueio) : null} />
        </div>
      )}
    </div>
  );
}
