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
const DIAS_CURTOS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const DIAS_LONGOS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

type Vista = "ano" | "mes" | "semana" | "dia";
const VISTAS: { id: Vista; texto: string }[] = [
  { id: "ano", texto: "Ano" },
  { id: "mes", texto: "Mês" },
  { id: "semana", texto: "Semana" },
  { id: "dia", texto: "Dia" },
];
const LEGENDA: Record<Origem, string> = {
  site: "Bloqueio ou reserva direta (site)",
  "airbnb-reserva": "Reserva no Airbnb",
  "airbnb-bloqueio": "Indisponível no Airbnb",
  booking: "Fechado ou reservado no Booking",
  outra: "Ocupado noutra app",
};

const somar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const somarMeses = (iso: string, n: number) => {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};
/** 0 = segunda … 6 = domingo. */
const diaSemana = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;


const COR: Record<Origem, string> = {
  site: "bg-ouro text-preto",
  "airbnb-reserva": "bg-[#e0565b] text-white",
  "airbnb-bloqueio": "bg-[#f3c3c5] text-[#7a1f23]",
  booking: "bg-[#1f4e79] text-white",
  outra: "bg-[#6b4fa0] text-white",
};
const PRIORIDADE: Origem[] = ["site", "airbnb-reserva", "booking", "outra", "airbnb-bloqueio"];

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

/** Primeiro e último nome (para caber no dia do mês). */
const nomeCurto = (n: string | null) => {
  const p = (n ?? "").trim().split(/\s+/).filter(Boolean);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0] || "Hóspede";
};

export type BloqueioSite = { id: number; inicio: string; fim: string; motivo: string | null; origem?: string };

const ORIGEM_BLOQUEIO: Record<string, string> = {
  site: "feito no site",
  airbnb: "veio do Airbnb",
  booking: "veio do Booking",
};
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
  const [vista, setVista] = useState<Vista>("mes");
  /** Dia de referência do período à vista (AAAA-MM-DD). */
  const [ref, setRef] = useState(hoje);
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
  const reservasNoDia = (iso: string) => reservas.filter((r) => iso >= r.inicio && iso < r.fim);
  const bloqueiosNoDia = (iso: string) => bloqueiosSite.filter((b) => iso >= b.inicio && iso < b.fim);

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

  // ---------- vistas: ano, mês, semana, dia ----------
  const [ha, hm] = hoje.split("-").map(Number);
  const minimoISO = new Date(Date.UTC(ha, hm - 1 - mesesAtras, 1)).toISOString().slice(0, 10);
  const maximoISO = somar(hoje, 400);

  const primeiroDoMes = (iso: string) => `${iso.slice(0, 7)}-01`;
  const segunda = (iso: string) => somar(iso, -diaSemana(iso));
  const [janelaInicio, janelaFim] = ((): [string, string] => {
    // "Ano" = 12 meses a partir do mês de referência (assim começa no mês atual, não em janeiro).
    if (vista === "ano") return [primeiroDoMes(ref), somarMeses(primeiroDoMes(ref), 12)];
    if (vista === "mes") return [primeiroDoMes(ref), somarMeses(primeiroDoMes(ref), 1)];
    if (vista === "semana") return [segunda(ref), somar(segunda(ref), 7)];
    return [ref, somar(ref, 1)];
  })();
  const meses: { ano: number; mes: number }[] = [];
  for (let d = primeiroDoMes(janelaInicio); d < janelaFim; d = somarMeses(d, 1))
    meses.push({ ano: Number(d.slice(0, 4)), mes: Number(d.slice(5, 7)) - 1 });

  const passo = (dir: 1 | -1) =>
    vista === "ano"
      ? somarMeses(primeiroDoMes(ref), 12 * dir)
      : vista === "mes"
        ? somarMeses(primeiroDoMes(ref), dir)
        : somar(ref, (vista === "semana" ? 7 : 1) * dir);
  const podeRecuar = janelaInicio > minimoISO;
  const podeAvancar = janelaFim <= maximoISO;
  const mudarVista = (v: Vista) => {
    setVista(v);
    // Ao mudar de vista, fica-se no período que inclui hoje (se estiver à vista) ou o início do atual.
    setRef(hoje >= janelaInicio && hoje < janelaFim ? hoje : janelaInicio);
  };

  const tituloPeriodo =
    vista === "ano"
      ? `${MESES[meses[0].mes]} ${meses[0].ano} a ${MESES[meses[11].mes]} ${meses[11].ano}`
      : vista === "mes"
        ? `${MESES[Number(ref.slice(5, 7)) - 1]} ${ref.slice(0, 4)}`
        : vista === "semana"
          ? `${dataPT(janelaInicio).slice(0, 5)} a ${dataPT(somar(janelaFim, -1))}`
          : `${DIAS_LONGOS[diaSemana(ref)]}, ${dataPT(ref)}`;

  // Lista de hóspedes e notas do período à vista.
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

  /** Tudo o que se mostra num dia, igual em todas as vistas. */
  const infoDoDia = (iso: string) => {
    const passado = iso < hoje;
    const h = hospedeNoDia(iso);
    const b = bloqueioNoDia(iso);
    const bp = passado && !h ? b : null;
    const o = passado ? (h ? origemDaReserva(h) : bp ? "site" : null) : origemDoDia(iso);
    const ponta = iso === chegada || iso === partida;
    const clicavel = o === null || o === "site" || Boolean(h);
    const p = !passado && !o ? precos[iso] : undefined;
    const desativado = passado ? !h && !bp : !clicavel && !ponta && !podeSerSaida(iso);
    const titulo = h
      ? `${h.hospede ?? "Hóspede"}${h.hospedes ? ` · ${h.hospedes} pessoas` : ""}${h.plataforma ? ` · ${h.plataforma}` : ""}${h.notas ? ` — ${h.notas}` : ""}`
      : b
        ? `Bloqueado${b.motivo ? `: ${b.motivo}` : ""}${passado ? "" : " — clique para desbloquear"}`
        : o
          ? LEGENDA[o]
          : undefined;
    const cor = ponta
      ? "bg-ouro font-semibold text-preto"
      : noIntervalo(iso)
        ? "bg-ouro/25"
        : passado
          ? o
            ? `${COR[o]} cursor-pointer opacity-45`
            : "text-black/25"
          : o
            ? `${COR[o]} ${clicavel ? "cursor-pointer" : "cursor-not-allowed opacity-80"}`
            : "bg-[#f6f4f0] hover:ring-1 hover:ring-ouro-escuro";
    const entra = reservas.find((r) => r.inicio === iso) ?? null;
    const sai = reservas.find((r) => r.fim === iso) ?? null;
    // Duas reservas na mesma noite (ou reserva + bloqueio) = algo está duplicado ou errado.
    const sobreposto = reservasNoDia(iso).length + bloqueiosNoDia(iso).length > 1;
    return { passado, h, b, o, p, desativado, titulo: sobreposto ? `⚠ Sobreposição: ${titulo ?? ""}` : titulo, cor, entra, sai, sobreposto };
  };

  const celulasDoMes = (ano: number, mes: number) => {
    const primeiro = new Date(Date.UTC(ano, mes, 1));
    const dias = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    const celulas: (string | null)[] = Array((primeiro.getUTCDay() + 6) % 7).fill(null);
    for (let d = 1; d <= dias; d++) celulas.push(`${ano}-${String(mes + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    return celulas;
  };

  // Mês pequeno (vista Ano) ou grande (vista Mês).
  const desenharMes = (ano: number, mes: number, grande: boolean) => (
    <div key={`${ano}-${mes}`}>
      {!grande && (
        <button
          type="button"
          onClick={() => {
            setVista("mes");
            setRef(`${ano}-${String(mes + 1).padStart(2, "0")}-01`);
          }}
          className="block w-full text-center text-sm font-semibold hover:underline"
        >
          {MESES[mes]} {mes === 0 || (ano === meses[0].ano && mes === meses[0].mes) ? ano : ""}
        </button>
      )}
      <div className={`mt-1 grid grid-cols-7 text-center ${grande ? "gap-1 text-sm" : "gap-0.5 text-[0.7rem]"}`}>
        {(grande ? DIAS_CURTOS : DIAS).map((d, i) => (
          <span key={i} className="pb-1 font-semibold text-cinza">
            {d}
          </span>
        ))}
        {celulasDoMes(ano, mes).map((iso, i) => {
          if (!iso) return <span key={i} />;
          const d = infoDoDia(iso);
          const mostrarNome = d.h && (iso === d.h.inicio || diaSemana(iso) === 0 || iso.endsWith("-01"));
          return (
            <button
              key={iso}
              type="button"
              disabled={d.desativado}
              onClick={() => clicar(iso)}
              onMouseEnter={() => setSobre(iso)}
              title={d.titulo}
              className={`flex min-w-0 flex-col rounded-sm px-1 leading-tight transition-colors ${
                grande ? "min-h-16 items-start justify-start py-1 sm:min-h-24 sm:p-1.5" : "min-h-8 items-center justify-center py-0.5"
              } ${d.cor} ${iso === hoje ? "ring-2 ring-preto" : d.sobreposto ? "ring-2 ring-[#8a2b1f]" : ""}`}
            >
              <span className={grande ? "text-xs font-semibold sm:text-sm" : ""}>
                {Number(iso.slice(8))}
                {d.sobreposto ? " ⚠" : ""}
              </span>
              {d.p != null && (
                <span className={`text-cinza ${grande ? "mt-auto text-[0.7rem] sm:text-xs" : "hidden"}`}>{Math.round(d.p)}€</span>
              )}
              {grande && d.h && (
                <span className={`mt-auto w-full truncate text-left text-[0.62rem] sm:text-xs ${mostrarNome ? "font-semibold" : "opacity-0"}`}>
                  {grande && mostrarNome ? nomeCurto(d.h.hospede) : "·"}
                  {mostrarNome && d.h.notas ? " ✎" : ""}
                </span>
              )}
              {grande && !d.h && d.b && iso === d.b.inicio && (
                <span className="mt-auto w-full truncate text-left text-[0.62rem] sm:text-xs">{d.b.motivo || "Bloqueado"}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  // ---------- vista Mês como na app do Airbnb ----------
  // Dias em quadrados (número em cima, preço em baixo; dia ocupado sem reserva = riscado a
  // cinzento) e cada reserva numa barra escura que começa a meio do dia de chegada e acaba a
  // meio do dia de saída, com o nome do hóspede e "e mais N pessoas". Ao tocar na barra abre-se
  // a reserva. A bolinha no início diz de que plataforma vem (site, Airbnb, Booking ou outra).
  const faixas = useMemo(() => {
    // Duas reservas na mesma noite (sobreposição) ficam em faixas diferentes, uma por baixo da outra.
    // Os bloqueios entram na mesma conta (chave "r<id>" para reservas, "b<id>" para bloqueios).
    const fins: string[] = [];
    const faixa = new Map<string, number>();
    const itens = [
      ...reservas.map((r) => ({ chave: `r${r.id}`, inicio: r.inicio, fim: r.fim })),
      ...bloqueiosSite.map((b) => ({ chave: `b${b.id}`, inicio: b.inicio, fim: b.fim })),
    ];
    for (const r of itens.sort((a, b) => a.inicio.localeCompare(b.inicio))) {
      let f = fins.findIndex((fim) => fim <= r.inicio);
      if (f < 0) f = fins.length;
      fins[f] = r.fim;
      faixa.set(r.chave, f);
    }
    return faixa;
  }, [reservas, bloqueiosSite]);

  const PLATAFORMA: Record<Origem, { letra: string; cor: string; nome: string }> = {
    site: { letra: "JR", cor: "bg-ouro text-preto", nome: "Site (reserva direta)" },
    "airbnb-reserva": { letra: "A", cor: "bg-[#e0565b] text-white", nome: "Airbnb" },
    "airbnb-bloqueio": { letra: "A", cor: "bg-[#e0565b] text-white", nome: "Airbnb" },
    booking: { letra: "B", cor: "bg-[#1f4e79] text-white", nome: "Booking" },
    outra: { letra: "•", cor: "bg-[#6b4fa0] text-white", nome: "Outra app" },
  };
  const origemPlataforma = (r: ReservaCalendario): Origem =>
    /airbnb/i.test(r.plataforma ?? "")
      ? "airbnb-reserva"
      : /booking/i.test(r.plataforma ?? "")
        ? "booking"
        : !r.plataforma || /site|direta|direto|just ?ruby/i.test(r.plataforma)
          ? "site"
          : "outra";
  /** Segunda linha da barra: pessoas, noites e plataforma. */
  const dadosBarra = (r: ReservaCalendario) => {
    const n = noitesEntre(r.inicio, r.fim);
    return [
      r.hospedes ? `${r.hospedes} pessoa${r.hospedes > 1 ? "s" : ""}` : "",
      `${n} noite${n > 1 ? "s" : ""}`,
      `${dataPT(r.inicio).slice(0, 5)}→${dataPT(r.fim).slice(0, 5)}`,
      r.plataforma ?? "",
    ]
      .filter(Boolean)
      .join(" · ");
  };

  /** Distância à esquerda de [coluna, fração] numa semana de 7 quadrados com 0,375rem entre eles. */
  const posicao = ([c, f]: [number, number]) => `calc((100% - 2.25rem) * ${(c + f) / 7} + ${c * 0.375}rem)`;

  const desenharMesAirbnb = (ano: number, mes: number) => {
    const celulas = celulasDoMes(ano, mes);
    while (celulas.length % 7) celulas.push(null);
    const semanas = Array.from({ length: celulas.length / 7 }, (_, k) => celulas.slice(k * 7, k * 7 + 7));
    const inicioMes = `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
    const fimMes = somarMeses(inicioMes, 1);
    // Em que semana do mês vai o nome de cada reserva: a da parte mais larga da barra.
    const nomeEm = new Map<number, number>();
    const maisLarga = new Map<number, number>();
    semanas.forEach((semana, s) => {
      const dias = semana.filter((x): x is string => Boolean(x));
      const primeiro = dias[0];
      const ultimo = dias[dias.length - 1];
      for (const r of reservas) {
        if (!(r.inicio <= ultimo && r.fim >= primeiro && r.fim >= inicioMes && r.inicio < fimMes)) continue;
        const ini = r.inicio >= primeiro ? semana.indexOf(r.inicio) + 0.5 : semana.indexOf(primeiro);
        const fim = r.fim <= ultimo ? semana.indexOf(r.fim) + 0.5 : semana.indexOf(ultimo) + 1;
        if (fim - ini > (maisLarga.get(r.id) ?? 0)) {
          maisLarga.set(r.id, fim - ini);
          nomeEm.set(r.id, s);
        }
      }
    });
    return (
      <div>
        <div className="grid grid-cols-7 text-center text-sm">
          {DIAS_CURTOS.map((d) => (
            <span key={d} className="pb-2 font-semibold text-cinza">
              {d}
            </span>
          ))}
        </div>
        <div className="space-y-1.5">
          {semanas.map((semana, s) => {
            const dias = semana.filter((x): x is string => Boolean(x));
            const primeiro = dias[0];
            const ultimo = dias[dias.length - 1];
            const coluna = (iso: string) => semana.indexOf(iso);
            const barras = reservas
              .filter((r) => r.inicio <= ultimo && r.fim >= primeiro && r.fim >= inicioMes && r.inicio < fimMes)
              .map((r) => {
                const comecaAqui = r.inicio >= primeiro;
                const acabaAqui = r.fim <= ultimo;
                // Posição = [coluna, fração da coluna] (contando com o espaço entre os quadrados).
                const esq: [number, number] = comecaAqui ? [coluna(r.inicio), 0.5] : [coluna(primeiro), 0];
                const dir: [number, number] = acabaAqui ? [coluna(r.fim), 0.5] : [coluna(ultimo), 1];
                // O nome e os dados aparecem em todas as linhas onde a barra tem espaço (pelo menos
                // um dia e meio); se nenhuma tiver, na parte mais larga.
                const largura = dir[0] + dir[1] - esq[0] - esq[1];
                const nome = largura >= 1.5 || nomeEm.get(r.id) === s;
                return { r, esq, dir, comecaAqui, acabaAqui, nome };
              });
            // Bloqueios (feitos por mim no site, ou vindos do Airbnb/Booking) em barra clara às riscas,
            // com a nota; ao tocar abre-se o painel para ver a nota toda ou desbloquear.
            const barrasBloqueio = bloqueiosSite
              .filter((b) => b.inicio <= ultimo && b.fim >= primeiro && b.fim >= inicioMes && b.inicio < fimMes)
              .map((b) => {
                const comecaAqui = b.inicio >= primeiro;
                const acabaAqui = b.fim <= ultimo;
                const esq: [number, number] = comecaAqui ? [coluna(b.inicio), 0.5] : [coluna(primeiro), 0];
                const dir: [number, number] = acabaAqui ? [coluna(b.fim), 0.5] : [coluna(ultimo), 1];
                return { b, esq, dir, comecaAqui, acabaAqui, texto: dir[0] + dir[1] - esq[0] - esq[1] >= 1 };
              });
            const nFaixas = Math.max(
              1,
              ...barras.map((b) => (faixas.get(`r${b.r.id}`) ?? 0) + 1),
              ...barrasBloqueio.map((x) => (faixas.get(`b${x.b.id}`) ?? 0) + 1),
            );
            return (
              <div key={s} className="relative">
                <div className="grid grid-cols-7 gap-1.5">
                  {semana.map((iso, i) => {
                    if (!iso) return <span key={i} />;
                    const d = infoDoDia(iso);
                    const comReserva = Boolean(d.h);
                    const riscado = !comReserva && (d.passado || Boolean(d.o));
                    const selecionado = iso === chegada || iso === partida;
                    return (
                      <button
                        key={iso}
                        type="button"
                        disabled={d.desativado}
                        onClick={() => clicar(iso)}
                        onMouseEnter={() => setSobre(iso)}
                        title={d.titulo}
                        style={{ minHeight: `${6.75 + (nFaixas - 1) * 3}rem` }}
                        className={`flex min-w-0 flex-col items-center rounded-xl border px-0.5 pt-1.5 pb-1 text-center leading-tight transition-colors ${
                          selecionado
                            ? "border-preto bg-ouro font-semibold text-preto"
                            : noIntervalo(iso)
                              ? "border-ouro/40 bg-ouro/25"
                              : riscado
                                ? `border-transparent ${d.b && !d.passado ? "bg-[#ecebe8] cursor-pointer" : "bg-[#f1f0ee]"} text-black/45`
                                : comReserva
                                  ? `border-black/10 bg-white ${d.passado ? "text-black/40" : ""}`
                                  : "border-black/10 bg-white hover:border-preto"
                        } ${iso === hoje ? "ring-2 ring-[#e0115f]" : d.sobreposto ? "ring-2 ring-[#8a2b1f]" : ""}`}
                      >
                        <span className={`text-sm font-semibold sm:text-base ${riscado ? "line-through decoration-1" : ""}`}>
                          {Number(iso.slice(8))}
                          {d.sobreposto ? " ⚠" : ""}
                        </span>
                        {!comReserva && d.p != null && <span className="mt-auto text-[0.68rem] text-cinza sm:text-sm">{Math.round(d.p)} €</span>}
                      </button>
                    );
                  })}
                </div>
                {barras.map(({ r, esq, dir, comecaAqui, acabaAqui, nome }) => {
                  const plat = PLATAFORMA[origemPlataforma(r)];
                  const f = faixas.get(`r${r.id}`) ?? 0;
                  return (
                    <Link
                      key={r.id}
                      href={`/gestao/reservas/${r.id}`}
                      title={`${r.hospede || "Hóspede"} · ${dataPT(r.inicio)} → ${dataPT(r.fim)} · ${plat.nome}${r.plataforma && plat.nome !== r.plataforma ? ` (${r.plataforma})` : ""} · abrir a reserva`}
                      style={{
                        left: posicao(esq),
                        right: `calc(100% - ${posicao(dir)})`,
                        top: `${2 + f * 3}rem`,
                      }}
                      className={`absolute z-10 flex h-11 items-center gap-1.5 overflow-hidden bg-xisto pr-2 text-white shadow-sm transition-colors hover:bg-preto ${
                        comecaAqui ? "rounded-l-full pl-0.5" : "pl-2"
                      } ${acabaAqui ? "rounded-r-full" : ""} ${r.fim <= hoje ? "opacity-70" : ""}`}
                    >
                      {comecaAqui && (
                        <span
                          aria-label={plat.nome}
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.6rem] font-bold ring-2 ring-white sm:h-7 sm:w-7 sm:text-xs ${plat.cor}`}
                        >
                          {plat.letra}
                        </span>
                      )}
                      {nome && (
                        <span className="min-w-0 leading-tight">
                          <span className="block truncate text-[0.8rem] font-semibold sm:text-sm">
                            {(r.hospede ?? "").trim() || "Hóspede sem nome"}
                            {r.notas ? " ✎" : ""}
                          </span>
                          <span className="block truncate text-[0.68rem] text-white/80 sm:text-xs">{dadosBarra(r)}</span>
                        </span>
                      )}
                    </Link>
                  );
                })}
                {barrasBloqueio.map(({ b, esq, dir, comecaAqui, acabaAqui, texto }) => {
                  const f = faixas.get(`b${b.id}`) ?? 0;
                  const meu = !b.origem || b.origem === "site";
                  const quem = meu ? "Bloqueado por mim" : b.origem === "booking" ? "Booking" : "Airbnb";
                  return (
                    <button
                      key={`b${b.id}`}
                      type="button"
                      onClick={() => {
                        setAviso("");
                        setChegada("");
                        setPartida("");
                        fecharPaineis();
                        setBloqueioAberto(b);
                      }}
                      title={`${quem} · ${dataPT(b.inicio)} → ${dataPT(b.fim)}${b.motivo ? ` · ${b.motivo}` : ""}`}
                      style={{
                        left: posicao(esq),
                        right: `calc(100% - ${posicao(dir)})`,
                        top: `${2 + f * 3}rem`,
                        backgroundImage: "repeating-linear-gradient(135deg, rgba(0,0,0,0.06) 0 6px, transparent 6px 12px)",
                      }}
                      className={`absolute z-10 flex h-11 items-center gap-1.5 overflow-hidden border border-dashed border-black/40 bg-[#e9e6df] px-2 text-left text-preto transition-colors hover:border-preto ${
                        comecaAqui ? "rounded-l-full pl-3" : ""
                      } ${acabaAqui ? "rounded-r-full" : ""} ${b.fim <= hoje ? "opacity-70" : ""}`}
                    >
                      {texto && (
                        <span className="min-w-0 leading-tight">
                          <span className="block truncate text-[0.8rem] font-semibold sm:text-sm">🔒 {quem}</span>
                          <span className={`block truncate text-[0.68rem] sm:text-xs ${b.motivo ? "" : "text-cinza"}`}>
                            {b.motivo || (meu ? "sem nota" : "bloqueado lá")}
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // Contactos com ligação para telefonar, WhatsApp e email.
  const contactos = (r: ReservaCalendario, pequeno = false) =>
    r.telefone || r.email ? (
      <span className={`flex flex-wrap gap-x-3 gap-y-0.5 ${pequeno ? "text-xs" : "text-sm"}`}>
        {r.telefone && (
          <>
            <a href={`tel:${r.telefone.replace(/[^\d+]/g, "")}`} className="font-semibold underline underline-offset-2">
              {r.telefone}
            </a>
            <a
              href={`https://wa.me/${r.telefone.replace(/\D/g, "")}`}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              WhatsApp
            </a>
          </>
        )}
        {r.email && (
          <a href={`mailto:${r.email}`} className="break-all underline underline-offset-2">
            {r.email}
          </a>
        )}
      </span>
    ) : (
      <span className={`text-cinza ${pequeno ? "text-xs" : "text-sm"}`}>Sem contactos</span>
    );

  // Cartão de uma reserva (vistas Semana e Dia).
  const cartaoReserva = (r: ReservaCalendario, etiqueta?: string) => (
    <div key={`${etiqueta}-${r.id}`} className="rounded-md bg-white/80 p-2 text-left text-preto ring-1 ring-black/10">
      {etiqueta && <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-cinza">{etiqueta}</p>}
      <p className="font-semibold">{r.hospede || "Hóspede sem nome"}</p>
      <p className="text-xs text-cinza">
        {dataPT(r.inicio)} → {dataPT(r.fim)}
        {r.hospedes ? ` · ${r.hospedes} pessoas` : ""}
        {r.plataforma ? ` · ${r.plataforma}` : ""}
      </p>
      <div className="mt-1">{contactos(r, true)}</div>
      {r.notas && <p className="mt-1 whitespace-pre-line text-xs">✎ {r.notas}</p>}
      <div className="mt-1 flex gap-3 text-xs">
        <button type="button" onClick={() => abrirHospede(r)} className="font-semibold underline underline-offset-2">
          Ver
        </button>
        <Link href={`/gestao/reservas/${r.id}`} className="underline underline-offset-2">
          Abrir reserva
        </Link>
      </div>
    </div>
  );

  const desenharSemana = () => (
    <div className="grid gap-2 sm:grid-cols-7">
      {Array.from({ length: 7 }, (_, k) => somar(janelaInicio, k)).map((iso) => {
        const d = infoDoDia(iso);
        const fica = d.h && d.h.inicio !== iso ? d.h : null;
        return (
          <div key={iso} className={`flex min-h-32 flex-col gap-1.5 rounded-md p-2 ${d.cor.replace("opacity-45", "opacity-75")} ${iso === hoje ? "ring-2 ring-preto" : ""}`}>
            <button
              type="button"
              disabled={d.desativado}
              onClick={() => clicar(iso)}
              onMouseEnter={() => setSobre(iso)}
              title={d.titulo}
              className="flex items-baseline justify-between gap-2 text-left disabled:cursor-default"
            >
              <span className="text-sm font-semibold">
                {DIAS_CURTOS[diaSemana(iso)]} {dataPT(iso).slice(0, 5)}
              </span>
              {d.p != null && <span className="text-xs text-cinza">{Math.round(d.p)}€</span>}
            </button>
            {d.sai && d.sai.id !== d.h?.id && cartaoReserva(d.sai, "Sai")}
            {d.entra && cartaoReserva(d.entra, "Entra")}
            {fica && cartaoReserva(fica, "Fica")}
            {!d.h && d.b && <p className="text-xs">Bloqueado{d.b.motivo ? `: ${d.b.motivo}` : ""}</p>}
            {!d.h && !d.b && d.o && <p className="text-xs">{LEGENDA[d.o]}</p>}
            {!d.o && !d.sai && !d.passado && <p className="text-xs text-cinza">Livre</p>}
          </div>
        );
      })}
    </div>
  );

  const desenharDia = () => {
    const d = infoDoDia(ref);
    const fica = d.h && d.h.inicio !== ref ? d.h : null;
    return (
      <div className={`rounded-md p-4 ${d.o ? COR[d.o] : "bg-[#f6f4f0]"} ${d.passado && d.o ? "opacity-80" : ""}`}>
        <p className="font-display text-xl">
          {d.h ? "Ocupado" : d.b ? "Bloqueado" : d.o ? LEGENDA[d.o] : d.passado ? "Sem reserva" : "Livre"}
          {d.p != null ? ` · ${Math.round(d.p)}€ a noite` : ""}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {d.sai && d.sai.id !== d.h?.id && cartaoReserva(d.sai, "Sai hoje")}
          {d.entra && cartaoReserva(d.entra, "Entra hoje")}
          {fica && cartaoReserva(fica, "Fica")}
        </div>
        <div className="mt-3 rounded-md bg-white/85 p-3 text-sm text-preto ring-1 ring-black/10">
          <p className="font-semibold">Tudo o que ocupa esta noite</p>
          {d.sobreposto && (
            <p className="mt-1 font-semibold text-[#8a2b1f]">
              ⚠ Há mais do que uma coisa na mesma noite: provavelmente uma está a mais (duplicada ou antiga).
            </p>
          )}
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {reservasNoDia(ref).map((r) => (
              <li key={`r${r.id}`}>
                Reserva {r.plataforma || "sem plataforma"}: {r.hospede || "sem nome"} ({dataPT(r.inicio)} → {dataPT(r.fim)}) ·{" "}
                <Link href={`/gestao/reservas/${r.id}`} className="underline underline-offset-2">
                  abrir
                </Link>
              </li>
            ))}
            {bloqueiosNoDia(ref).map((b) => (
              <li key={`b${b.id}`}>
                Bloqueio {ORIGEM_BLOQUEIO[b.origem ?? "site"] ?? b.origem} ({dataPT(b.inicio)} → {dataPT(b.fim)})
                {b.motivo ? `: ${b.motivo}` : ""}
              </li>
            ))}
            {periodos
              .filter((p) => p.origem !== "site" && ref >= p.inicio && ref < p.fim)
              .map((p) => (
                <li key={`${p.origem}${p.inicio}`}>
                  {p.origem === "booking" ? "Calendário do Booking" : p.origem === "outra" ? "Outra app" : "Calendário do Airbnb"}: {p.nota} ({dataPT(p.inicio)} → {dataPT(p.fim)})
                </li>
              ))}
            {!d.o && !reservasNoDia(ref).length && <li>Nada: está livre.</li>}
          </ul>
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          {!d.passado && !d.o && (
            <button
              type="button"
              className={botaoSec}
              onClick={() => {
                setVista("mes");
                clicar(ref);
              }}
            >
              Marcar preço ou bloquear a partir deste dia
            </button>
          )}
          {!d.passado && d.b && (
            <button type="button" className={botaoSec} onClick={() => clicar(ref)}>
              Desbloquear…
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div onMouseLeave={() => setSobre("")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Vista do calendário" className="inline-flex rounded-full bg-[#f6f4f0] p-1 text-sm">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={vista === v.id}
              onClick={() => mudarVista(v.id)}
              className={`rounded-full px-3 py-1.5 font-semibold ${vista === v.id ? "bg-preto text-white" : "text-cinza hover:text-preto"}`}
            >
              {v.texto}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRef(passo(-1))}
            disabled={!podeRecuar}
            aria-label="Anterior"
            className="grid h-9 w-9 place-items-center rounded-full border border-black/15 text-lg disabled:opacity-30"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => setRef(hoje)}
            className="rounded-full border border-black/15 px-3 py-1.5 text-sm font-semibold"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => setRef(passo(1))}
            disabled={!podeAvancar}
            aria-label="Seguinte"
            className="grid h-9 w-9 place-items-center rounded-full border border-black/15 text-lg disabled:opacity-30"
          >
            ›
          </button>
        </div>
      </div>
      <p className="mt-3 font-display text-xl">{tituloPeriodo}</p>
      <p className="text-sm text-cinza" aria-live="polite">
        {chegada && partida
          ? `${noites} noite${noites > 1 ? "s" : ""} · ${dataPT(chegada)} → ${dataPT(partida)}`
          : aEscolherPartida
            ? "Escolha o dia de saída"
            : vista === "dia"
              ? "Quem sai, quem entra e quem fica, com contactos e notas."
              : "Clique num dia livre para marcar preço ou bloquear; num dia ocupado para ver o hóspede."}
      </p>

      <div className="mt-3">
        {vista === "ano" && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">{meses.map((m) => desenharMes(m.ano, m.mes, false))}</div>
        )}
        {vista === "mes" && desenharMesAirbnb(meses[0].ano, meses[0].mes)}
        {vista === "semana" && desenharSemana()}
        {vista === "dia" && desenharDia()}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-cinza">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-[#f6f4f0] ring-1 ring-black/10" /> Livre
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-ouro" /> Site (bloqueio ou reserva direta)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-[#e0565b]" /> Reserva Airbnb
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-[#1f4e79]" /> Booking
        </span>
        <span>{vista === "mes" ? "Barra escura = reserva (bolinha: JR site, A Airbnb, B Booking) · toque na barra para abrir a reserva · ✎ = tem notas · barra às riscas 🔒 = bloqueio, com a nota (toque para ver ou desbloquear)" : "Nome no dia = hóspede · ✎ = tem notas · clique para ver contactos e notas"}</span>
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
          <div className="mt-2">{contactos(hospedeAberto)}</div>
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
        <h3 className="text-sm font-semibold">Hóspedes, contactos e notas deste período</h3>
        {naJanela.length === 0 ? (
          <p className="mt-1 text-sm text-cinza">Não há reservas nem bloqueios neste período.</p>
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
                  <div className="ml-5">{contactos(x.r, true)}</div>
                  {x.r.notas && <p className="ml-5 whitespace-pre-line text-xs text-cinza">✎ {x.r.notas}</p>}
                </li>
              ) : (
                <li key={`b-${x.b.id}`} className={`py-2 ${x.b.fim <= hoje ? "text-cinza" : ""}`}>
                  <span className={`mr-2 inline-block h-3 w-3 rounded-sm align-middle ${COR.site}`} />
                  <span className="font-semibold">
                    {dataPT(x.b.inicio)} → {dataPT(x.b.fim)}
                  </span>{" "}
                  · Bloqueio {ORIGEM_BLOQUEIO[x.b.origem ?? "site"] ?? x.b.origem}{x.b.motivo ? `: ${x.b.motivo}` : ""}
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
