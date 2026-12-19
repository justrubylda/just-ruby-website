import "server-only";
import { randomUUID } from "node:crypto";
import { site, todasAsCasas as casas } from "@/app/site";
import { garantirTabelas, gravarConfig, lerConfig, sql, temBaseDados } from "./db";
import { iguaisSeguro } from "./cifra";
import { AL_DO_SLUG } from "./calendario";

// Agenda das estadias e das limpezas, para o Outlook (ou outra agenda) subscrever.
//
// Link privado: /api/agenda?t=<código>. O código é DIFERENTE do dos calendários que o Airbnb
// e o Booking leem (este tem nomes de hóspedes) e pode trocar-se em /gestao/calendario.
// Só leva o primeiro nome do hóspede, o número de hóspedes e a plataforma: nada de
// telefones, emails, NIF, moradas ou valores.

const CHAVE = "agenda_codigo";
const HORA_SAIDA = "11:00"; // quando a casa não tem hora de saída definida em site.ts
export const HORA_FIM_LIMPEZA = "16:00";
const DIAS_PASSADOS = 60; // a agenda mostra também os últimos 2 meses

export async function codigoAgenda() {
  await garantirTabelas();
  let t = await lerConfig(CHAVE);
  if (!t) {
    t = randomUUID().replace(/-/g, "");
    await gravarConfig(CHAVE, t);
  }
  return t;
}

/** Troca o código: o link antigo deixa de funcionar (é preciso subscrever de novo). */
export async function trocarCodigoAgenda() {
  await garantirTabelas();
  await gravarConfig(CHAVE, randomUUID().replace(/-/g, ""));
}

export async function codigoAgendaCerto(t: string | null) {
  if (!t || !temBaseDados()) return false;
  const certo = await lerConfig(CHAVE);
  return Boolean(certo) && iguaisSeguro(t, certo!);
}

export type Linha = {
  id: number;
  al: string;
  inicio: string;
  fim: string;
  hospede: string | null;
  hospedes: number | null;
  plataforma: string | null;
};

const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
export const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const noites = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
export const primeiroNome = (n: string | null) => (n ?? "").trim().split(/\s+/)[0] || "";

/** Nome da casa como aparece no site (Kingdom of Stone, O Nosso Cantinho…). */
export const nomeCasa = (al: string) => {
  const slug = Object.keys(AL_DO_SLUG).find((s) => AL_DO_SLUG[s] === al);
  return casas.find((c) => c.slug === slug)?.nome ?? al;
};
export const horaSaida = (al: string) => {
  const slug = Object.keys(AL_DO_SLUG).find((s) => AL_DO_SLUG[s] === al);
  return casas.find((c) => c.slug === slug)?.checkOut || HORA_SAIDA;
};

export async function reservasDaAgenda(): Promise<Linha[]> {
  await garantirTabelas();
  const desde = somarDias(hoje(), -DIAS_PASSADOS);
  return (await sql()`
    select id, al, to_char(checkin, 'YYYY-MM-DD') as inicio, to_char(checkout, 'YYYY-MM-DD') as fim,
      hospede, hospedes, plataforma
    from reservas
    where cancelada = false and checkin is not null and checkout is not null
      and checkout > checkin and checkout > ${desde}
    order by al, checkin`) as unknown as Linha[];
}

// ---------- iCal (RFC 5545) ----------

const escapar = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Linhas com mais de 75 bytes partem-se (o Outlook é exigente com isto). */
function dobrar(linha: string) {
  const bytes = Buffer.from(linha, "utf8");
  if (bytes.length <= 75) return linha;
  const partes: string[] = [];
  let atual = "";
  let tamanho = 0;
  for (const ch of linha) {
    const n = Buffer.byteLength(ch, "utf8");
    const limite = partes.length === 0 ? 75 : 74;
    if (tamanho + n > limite) {
      partes.push(atual);
      atual = "";
      tamanho = 0;
    }
    atual += ch;
    tamanho += n;
  }
  partes.push(atual);
  return partes.join("\r\n ");
}

const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Lisbon",
  "BEGIN:STANDARD",
  "DTSTART:19701025T020000",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0000",
  "TZNAME:WET",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "BEGIN:DAYLIGHT",
  "DTSTART:19700329T010000",
  "TZOFFSETFROM:+0000",
  "TZOFFSETTO:+0100",
  "TZNAME:WEST",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "END:VTIMEZONE",
];

const dataIcs = (iso: string) => iso.replace(/-/g, "");
const horaIcs = (iso: string, hora: string) => `${dataIcs(iso)}T${hora.replace(":", "")}00`;

/** Agenda com uma estadia (dia inteiro, da entrada à saída) e uma limpeza (no dia da saída) por reserva. */
export function gerarAgenda(reservas: Linha[]) {
  const agora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JUST RUBY//justruby.pt agenda//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:JUST RUBY · Estadias e limpezas",
    "X-WR-TIMEZONE:Europe/Lisbon",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...VTIMEZONE,
  ];
  const evento = (campos: string[]) => linhas.push("BEGIN:VEVENT", `DTSTAMP:${agora}`, ...campos, "END:VEVENT");

  for (const r of reservas) {
    const casa = nomeCasa(r.al);
    const nome = primeiroNome(r.hospede);
    const pessoas = r.hospedes ? `${r.hospedes} hósp.` : "";
    const quem = [nome, pessoas].filter(Boolean).join(", ");
    const n = noites(r.inicio, r.fim);
    const gestao = `${site.url}/gestao/reservas/${r.id}`;

    evento([
      `UID:estadia-${r.id}@justruby.pt`,
      `DTSTART;VALUE=DATE:${dataIcs(r.inicio)}`,
      `DTEND;VALUE=DATE:${dataIcs(r.fim)}`,
      `SUMMARY:${escapar(`🏠 ${casa}${quem ? ` · ${quem}` : ""}`)}`,
      `DESCRIPTION:${escapar(
        [
          `Estadia em ${casa}`,
          `Entrada: ${dm(r.inicio)} · Saída: ${dm(r.fim)} (${n} ${n === 1 ? "noite" : "noites"})`,
          r.plataforma ? `Plataforma: ${r.plataforma}` : "",
          `Na gestão: ${gestao}`,
        ]
          .filter(Boolean)
          .join("\n"),
      )}`,
      "CATEGORIES:Estadia",
      "TRANSP:TRANSPARENT",
    ]);

    // Limpeza no dia da saída, da hora de saída até às 16:00. Avisa se entra alguém no mesmo dia.
    const seguinte = reservas.find((o) => o.al === r.al && o.id !== r.id && o.inicio >= r.fim);
    const mesmoDia = seguinte?.inicio === r.fim;
    const proxima = seguinte
      ? `Próxima entrada: ${dm(seguinte.inicio)}${seguinte.hospedes ? ` (${seguinte.hospedes} hósp.)` : ""}`
      : "Sem próxima entrada marcada";
    const saida = horaSaida(r.al);
    evento([
      `UID:limpeza-${r.id}@justruby.pt`,
      `DTSTART;TZID=Europe/Lisbon:${horaIcs(r.fim, saida)}`,
      `DTEND;TZID=Europe/Lisbon:${horaIcs(r.fim, HORA_FIM_LIMPEZA)}`,
      `SUMMARY:${escapar(`🧹 Limpeza · ${casa}${mesmoDia ? " · entrada no mesmo dia" : ""}`)}`,
      `DESCRIPTION:${escapar(
        [`Saída${nome ? ` de ${nome}` : ""} às ${saida}.`, proxima, `Na gestão: ${gestao}`].join("\n"),
      )}`,
      "CATEGORIES:Limpeza",
      "TRANSP:OPAQUE",
    ]);
  }
  linhas.push("END:VCALENDAR");
  return linhas.map(dobrar).join("\r\n") + "\r\n";
}

export async function agendaIcs() {
  return gerarAgenda(await reservasDaAgenda());
}
