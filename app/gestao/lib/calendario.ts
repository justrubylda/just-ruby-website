import "server-only";
import { randomUUID } from "node:crypto";
import { casas } from "@/app/site";
import { garantirTabelas, gravarConfig, lerConfig, sql, temBaseDados } from "./db";
import { cifrar, decifrar, iguaisSeguro } from "./cifra";

// O site é o calendário principal dos bloqueios.
//
// Os bloqueios (contratos, uso próprio, obras...) e as reservas que não vêm do Airbnb
// nem do Booking (diretas, do site, contratos...) ficam na base de dados. O site publica
// um calendário iCal privado por casa (/api/calendario/<casa>?t=...), que o Airbnb e o
// Booking importam para fecharem essas datas.
// As reservas do Airbnb e do Booking NÃO entram neste calendário: as plataformas já
// trocam essas entre si, e mandá-las de volta só criava voltas e duplicados.

export const AL_DO_SLUG: Record<string, string> = {
  "o-nosso-cantinho": "Nosso Cantinho",
  "kingdom-of-stone": "Kingdom of Stone",
  torras: "Torras",
};

export const slugDoAl = (al: string) => Object.keys(AL_DO_SLUG).find((s) => AL_DO_SLUG[s] === al) ?? null;

const PLATAFORMAS_EXTERNAS = ["Airbnb", "Booking"];

export type Bloqueio = { id: number; al: string; inicio: string; fim: string; motivo: string | null; origem?: string };
export type Ocupado = { inicio: string; fim: string; resumo: string; uid: string };

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};


export async function listarBloqueios(incluirPassados = false): Promise<Bloqueio[]> {
  await garantirTabelas();
  const desde = incluirPassados ? "1900-01-01" : hoje();
  return (await sql()`
    select id, al, inicio, fim, motivo, origem from bloqueios
    where fim > ${desde} order by inicio, al`) as unknown as Bloqueio[];
}

export async function criarBloqueio(b: Omit<Bloqueio, "id">) {
  await garantirTabelas();
  const [l] = await sql()`
    insert into bloqueios (al, inicio, fim, motivo, origem)
    values (${b.al}, ${b.inicio}, ${b.fim}, ${b.motivo}, ${b.origem ?? "site"}) returning id`;
  return l.id as number;
}

export async function apagarBloqueio(id: number) {
  await garantirTabelas();
  const [b] = (await sql()`delete from bloqueios where id = ${id} returning al, fim, origem`) as unknown as {
    al: string;
    fim: string;
    origem: string;
  }[];
  if (!b) return;
  if (b.origem !== "site") {
    // Veio do Airbnb/Booking e foi desbloqueado no site: não volta a entrar sozinho.
    await sql()`insert into bloqueios_ignorados (al, origem, fim, ate) values (${b.al}, ${b.origem}, ${b.fim}, null)
      on conflict (al, origem, fim) do update set ate = null`;
  } else {
    // Feito no site: as plataformas ainda o mostram até voltarem a ler o calendário do site
    // (algumas horas). Durante 3 dias não se traz de volta.
    const ate = somarDias(hoje(), 3);
    for (const origem of ["airbnb", "booking"])
      await sql()`insert into bloqueios_ignorados (al, origem, fim, ate) values (${b.al}, ${origem}, ${b.fim}, ${ate})
        on conflict (al, origem, fim) do update set ate = excluded.ate
        where bloqueios_ignorados.ate is not null`;
  }
}

/** Datas ocupadas por bloqueios e por reservas que não são do Airbnb nem do Booking. */
export async function ocupadoNoSite(al: string): Promise<Ocupado[]> {
  await garantirTabelas();
  const h = hoje();
  const bloqueios = (await sql()`
    select id, inicio, fim, motivo from bloqueios
    where al = ${al} and fim > ${h} order by inicio`) as unknown as { id: number; inicio: string; fim: string; motivo: string | null }[];
  const reservas = (await sql()`
    select id, checkin, checkout, plataforma from reservas
    where al = ${al} and cancelada = false and checkin is not null and checkout is not null
      and checkout > ${h} and checkout > checkin
      and coalesce(plataforma, '') not in ${sql()(PLATAFORMAS_EXTERNAS)}
    order by checkin`) as unknown as { id: number; checkin: string; checkout: string; plataforma: string | null }[];
  return [
    ...bloqueios.map((b) => ({ inicio: b.inicio, fim: b.fim, resumo: "Bloqueado", uid: `bloqueio-${b.id}@justruby.pt` })),
    ...reservas.map((r) => ({ inicio: r.checkin, fim: r.checkout, resumo: "Reservado", uid: `reserva-${r.id}@justruby.pt` })),
  ];
}

/** Reserva como aparece no calendário da gestão (todas as plataformas), com hóspede e notas. */
export type ReservaCalendario = {
  id: number;
  inicio: string;
  fim: string;
  hospede: string | null;
  hospedes: number | null;
  plataforma: string | null;
  cod_reserva: string | null;
  notas: string | null;
  telefone: string | null;
  email: string | null;
};

const TELEFONE = /\+?\d[\d\s().-]{7,}\d/;
const EMAIL = /[^\s@·,;]+@[^\s@·,;]+\.[a-z]{2,}/i;
/** Telefone escrito no meio de outro texto (pelo menos 9 algarismos, para não apanhar códigos postais). */
const telefoneDe = (t: string | null) => {
  const m = t?.match(TELEFONE)?.[0].trim();
  return m && m.replace(/\D/g, "").length >= 9 ? m : null;
};

/**
 * Reservas (não canceladas) de uma casa, passadas e futuras, para o calendário da gestão.
 * Só para páginas com sessão iniciada: tem nomes de hóspedes.
 */
export async function reservasDoCalendario(al: string, desde: string): Promise<ReservaCalendario[]> {
  await garantirTabelas();
  // Contactos: os da reserva; senão os do check-in online; senão o que estiver na morada
  // (as reservas antigas e as importadas guardavam lá o telefone e o email).
  const linhas = (await sql()`
    select r.id, r.checkin as inicio, r.checkout as fim, r.hospede, r.hospedes, r.plataforma, r.cod_reserva, r.notas,
      coalesce(nullif(r.telefone, ''), nullif(c.telefone, '')) as telefone,
      coalesce(nullif(r.email, ''), nullif(c.email, '')) as email,
      r.morada
    from reservas r left join checkins c on c.reserva_id = r.id
    where r.al = ${al} and r.cancelada = false and r.checkin is not null and r.checkout is not null
      and r.checkout > r.checkin and r.checkout > ${desde}
    order by r.checkin`) as unknown as (ReservaCalendario & { morada: string | null })[];
  return linhas.map(({ morada, ...r }) => ({
    ...r,
    telefone: r.telefone ?? telefoneDe(morada),
    email: r.email ?? morada?.match(EMAIL)?.[0] ?? null,
  }));
}

/** Igual a `ocupadoNoSite`, mas pelo slug e sem nunca falhar (para as páginas públicas). */
export async function ocupadoNoSitePorSlug(slug: string): Promise<{ inicio: string; fim: string }[]> {
  const al = AL_DO_SLUG[slug];
  if (!al || !temBaseDados()) return [];
  try {
    return (await ocupadoNoSite(al)).map(({ inicio, fim }) => ({ inicio, fim }));
  } catch (e) {
    console.error("[calendario] não consegui ler os bloqueios", e);
    return [];
  }
}

/** Código secreto dos links de exportação (criado na primeira utilização). */
export async function codigoCalendario() {
  await garantirTabelas();
  let t = await lerConfig("calendario_codigo");
  if (!t) {
    t = randomUUID().replace(/-/g, "");
    await gravarConfig("calendario_codigo", t);
  }
  return t;
}

export async function codigoCerto(t: string | null) {
  if (!t || !temBaseDados()) return false;
  const certo = await lerConfig("calendario_codigo");
  return Boolean(certo) && iguaisSeguro(t, certo!);
}

const dataIcs = (iso: string) => iso.replace(/-/g, "");
const escapar = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Ficheiro iCal (RFC 5545) com as datas ocupadas no site, para o Airbnb e o Booking importarem. */
export function gerarIcs(nomeCasa: string, ocupado: Ocupado[]) {
  const agora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JUST RUBY//justruby.pt//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapar(`${nomeCasa} · JUST RUBY`)}`,
  ];
  for (const o of ocupado) {
    linhas.push(
      "BEGIN:VEVENT",
      `UID:${o.uid}`,
      `DTSTAMP:${agora}`,
      `DTSTART;VALUE=DATE:${dataIcs(o.inicio)}`,
      `DTEND;VALUE=DATE:${dataIcs(o.fim)}`,
      `SUMMARY:${escapar(o.resumo)}`,
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }
  linhas.push("END:VCALENDAR");
  return linhas.join("\r\n") + "\r\n";
}

export const casaDoSlug = (slug: string) => casas.find((c) => c.slug === slug);

/** Wi-Fi da casa para o guia do hóspede (escrito em /gestao/alojamentos, nunca no código). */
export async function wifiDaCasa(slug: string): Promise<{ rede: string; senha: string } | null> {
  const al = AL_DO_SLUG[slug];
  if (!al || !temBaseDados()) return null;
  try {
    await garantirTabelas();
    const [l] = await sql()`select wifi_rede, wifi_senha from alojamentos where nome = ${al}`;
    const rede = String(l?.wifi_rede ?? "").trim();
    return rede ? { rede, senha: String(l?.wifi_senha ?? "").trim() } : null;
  } catch (e) {
    console.error("[guia] não consegui ler o Wi-Fi", e);
    return null;
  }
}

// ---------- calendários de fora (Airbnb, Booking, Vrbo, Google…) que o site lê ----------
//
// Vêm de dois sítios: das variáveis ICAL_<CASA> da Vercel (os primeiros, do Airbnb e do
// Booking) e da tabela calendarios_externos, onde o Bruno junta outros na gestão
// (/gestao/calendario). Os links são privados: ficam cifrados e nunca aparecem inteiros.

export type LinkExterno = { url: string; nome: string; id: number | null };
export type EstadoLink = { id: number | null; nome: string; host: string; ok: boolean; eventos: number; erro?: string };

export const variavelIcal = (slug: string) => `ICAL_${slug.toUpperCase().replace(/-/g, "_")}`;

export const plataformaDoUrl = (url: string) =>
  /airbnb/i.test(url) ? "Airbnb" : /booking/i.test(url) ? "Booking" : /vrbo|homeaway|abritel/i.test(url) ? "Vrbo" : /google/i.test(url) ? "Google" : "Outra app";

const hostDe = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "link inválido";
  }
};

const normalizarLink = (l: string) => l.trim().replace(/^webcal:\/\//i, "https://");

/** Links da variável da Vercel (síncrono: serve também para saber se há calendário). */
export function linksDaVercel(slug: string): LinkExterno[] {
  return (process.env[variavelIcal(slug)] ?? "")
    .split(/[\s,]+/)
    .map(normalizarLink)
    .filter((l) => /^https?:\/\//i.test(l))
    .map((url) => ({ url, nome: plataformaDoUrl(url), id: null }));
}

/** Todos os calendários de fora de uma casa. Nunca falha (sem base de dados, só os da Vercel). */
export async function linksExternos(slug: string): Promise<LinkExterno[]> {
  const daVercel = linksDaVercel(slug);
  if (!temBaseDados()) return daVercel;
  try {
    await garantirTabelas();
    const linhas = (await sql()`select id, nome, url from calendarios_externos where slug = ${slug} order by id`) as unknown as {
      id: number;
      nome: string;
      url: string;
    }[];
    const daGestao: LinkExterno[] = [];
    for (const l of linhas) {
      try {
        daGestao.push({ id: l.id, nome: l.nome, url: decifrar(l.url) });
      } catch (e) {
        console.error("[calendario] não consegui decifrar um link", e);
      }
    }
    const vistos = new Set(daVercel.map((l) => l.url));
    return [...daVercel, ...daGestao.filter((l) => !vistos.has(l.url))];
  } catch (e) {
    console.error("[calendario] não consegui ler os calendários de fora", e);
    return daVercel;
  }
}

export async function juntarCalendarioExterno(slug: string, nome: string, url: string) {
  await garantirTabelas();
  await sql()`insert into calendarios_externos (slug, nome, url) values (${slug}, ${nome}, ${cifrar(normalizarLink(url))})`;
}

export async function retirarCalendarioExterno(id: number) {
  await garantirTabelas();
  await sql()`delete from calendarios_externos where id = ${id}`;
}

/** Quem vai buscar o calendário do site (pelo User-Agent), para se ver se o Booking e o Airbnb o leem. */
export function quemLe(ua: string) {
  if (/airbnb/i.test(ua)) return "Airbnb";
  if (/booking/i.test(ua)) return "Booking";
  if (/vrbo|homeaway|expedia/i.test(ua)) return "Vrbo";
  if (/google/i.test(ua)) return "Google";
  return "Outro";
}

export async function registarLeitura(slug: string, ua: string) {
  try {
    await garantirTabelas();
    const quem = quemLe(ua);
    await sql()`insert into calendario_leituras (slug, quem, em, ua) values (${slug}, ${quem}, now(), ${ua.slice(0, 120)})
      on conflict (slug, quem) do update set em = now(), ua = excluded.ua, vezes = calendario_leituras.vezes + 1`;
  } catch (e) {
    console.error("[calendario] não consegui registar a leitura", e);
  }
}

export type Leitura = { slug: string; quem: string; em: string; ua: string; vezes: number };
export async function leiturasDoCalendario(): Promise<Leitura[]> {
  await garantirTabelas();
  return (await sql()`select slug, quem, to_char(em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as em, ua, vezes from calendario_leituras order by em desc`) as unknown as Leitura[];
}

// ---------- o que está ocupado em cada plataforma (para ver tudo junto na gestão) ----------

export type Origem = "site" | "airbnb-reserva" | "airbnb-bloqueio" | "booking" | "outra";
export type Periodo = { inicio: string; fim: string; origem: Origem; nota: string };

const isoDeIcs = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

function eventosIcs(texto: string) {
  const linhas = texto.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out: { inicio: string; fim: string; resumo: string }[] = [];
  let e: { inicio?: string; fim?: string; resumo?: string } | null = null;
  for (const l of linhas) {
    if (l.startsWith("BEGIN:VEVENT")) e = {};
    else if (l.startsWith("END:VEVENT")) {
      if (e?.inicio) out.push({ inicio: e.inicio, fim: e.fim && e.fim > e.inicio ? e.fim : e.inicio, resumo: e.resumo ?? "" });
      e = null;
    } else if (e) {
      const m = l.match(/^(DTSTART|DTEND|SUMMARY)(?:;[^:]*)?:(.*)$/);
      if (!m) continue;
      if (m[1] === "SUMMARY") e.resumo = m[2].trim();
      else if (/^\d{8}/.test(m[2])) {
        if (m[1] === "DTSTART") e.inicio = isoDeIcs(m[2]);
        else e.fim = isoDeIcs(m[2]);
      }
    }
  }
  return out;
}

/** Lê os calendários do Airbnb e do Booking de uma casa (os links da variável ICAL_...). */
export async function periodosDasPlataformas(
  links: (string | LinkExterno)[],
): Promise<{ periodos: Periodo[]; erros: string[]; estados: EstadoLink[] }> {
  const h = hoje();
  const periodos: Periodo[] = [];
  const erros: string[] = [];
  const estados: EstadoLink[] = [];
  await Promise.all(
    links.map(async (l) => {
      const { url: link, nome } = typeof l === "string" ? { url: l, nome: plataformaDoUrl(l) } : l;
      const airbnb = /airbnb/i.test(link);
      const booking = !airbnb && /booking/i.test(link);
      const id = typeof l === "string" ? null : l.id;
      let eventos = 0;
      try {
        const r = await fetch(link, {
          cache: "no-store",
          headers: { "User-Agent": "justruby.pt (gestao)" },
          // Sem isto, um Airbnb/Booking lento ou em baixo deixava a página da gestão
          // à espera para sempre (ninguém conseguia carregar /gestao/calendario).
          signal: AbortSignal.timeout(15_000),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const texto = await r.text();
        if (!/BEGIN:VCALENDAR/i.test(texto)) throw new Error("não é um calendário iCal");
        for (const ev of eventosIcs(texto)) {
          if (ev.fim <= h) continue;
          eventos++;
          if (airbnb) {
            const reserva = /reserved|reservad/i.test(ev.resumo);
            periodos.push({
              inicio: ev.inicio,
              fim: ev.fim,
              origem: reserva ? "airbnb-reserva" : "airbnb-bloqueio",
              nota: reserva ? "Reserva no Airbnb" : "Indisponível no Airbnb",
            });
          } else if (booking) {
            periodos.push({ inicio: ev.inicio, fim: ev.fim, origem: "booking", nota: "Fechado ou reservado no Booking" });
          } else {
            periodos.push({ inicio: ev.inicio, fim: ev.fim, origem: "outra", nota: `Ocupado em ${nome}` });
          }
        }
        estados.push({ id, nome, host: hostDe(link), ok: true, eventos });
      } catch (e) {
        const erro = (e as Error).message;
        erros.push(`${nome}: não consegui ler o calendário (${erro}).`);
        estados.push({ id, nome, host: hostDe(link), ok: false, eventos: 0, erro });
      }
    }),
  );
  periodos.sort((a, b) => a.inicio.localeCompare(b.inicio));
  estados.sort((a, b) => a.nome.localeCompare(b.nome));
  return { periodos, erros, estados };
}


// ---------- passar sozinho para o site o que se bloqueia no Airbnb ou no Booking ----------

/** O Booking exporta reservas e fechos da mesma maneira: até este número de noites é uma reserva. */
export const MAX_NOITES_RESERVA_BOOKING = 30;

const noites = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Bloqueios das plataformas do tipo que interessa passar para o site (filtro por tipo e horizonte). */
function candidatosAPassar(periodos: Periodo[], h = hoje()) {
  const horizonte = somarDias(h, 355);
  return periodos
    .filter((p) => p.origem === "airbnb-bloqueio" || (p.origem === "booking" && noites(p.inicio, p.fim) > MAX_NOITES_RESERVA_BOOKING))
    .filter((p) => p.inicio < horizonte)
    .map((p) => ({ ...p, inicio: p.inicio < h ? h : p.inicio }))
    .filter((p) => p.fim > p.inicio);
}

/**
 * Dos bloqueios acima, os que ainda não estão cobertos por nada no site (para mostrar na
 * gestão "ainda fechado na plataforma, mas livre no site" — não escreve nada na base de dados).
 */
export function bloqueiosPorPassar(periodos: Periodo[], doSite: { inicio: string; fim: string }[], h = hoje()) {
  return candidatosAPassar(periodos, h).filter((p) => !doSite.some((s) => s.inicio <= p.inicio && s.fim >= p.fim));
}

/**
 * Traz para o site, sozinho, o que foi bloqueado diretamente no Airbnb ou no Booking.
 * Corre todas as manhãs (cron), ao sincronizar e ao abrir o calendário da gestão.
 *
 * Um "fecho indeterminado" no Booking (ou no Airbnb) é lido de novo em cada sincronização,
 * e a data de fim que a plataforma dá pode avançar um pouco de cada vez (ex.: "fechado a
 * partir de X" sem fim marcado). Por isso NUNCA criamos um bloqueio novo quando já existe
 * um bloqueio da mesma origem que se sobrepõe ao período lido: em vez disso alargamos
 * (ou encolhemos) esse bloqueio existente para as datas atuais. Criar um bloqueio novo de
 * cada vez que a data de fim mudasse era exatamente o que enchia a casa de dezenas de
 * bloqueios quase iguais, uns por cima dos outros.
 */
export async function importarBloqueiosDasPlataformas(linksDe: (slug: string) => Promise<(string | LinkExterno)[]> = linksExternos) {
  await garantirTabelas();
  let novos = 0;
  let atualizados = 0;
  const erros: string[] = [];
  for (const [slug, al] of Object.entries(AL_DO_SLUG)) {
    const links = await linksDe(slug);
    if (!links.length) continue;
    const plat = await periodosDasPlataformas(links);
    erros.push(...plat.erros.map((e) => `${al} · ${e}`));

    for (const p of candidatosAPassar(plat.periodos)) {
      const origem = p.origem === "booking" ? "booking" : "airbnb";

      // O utilizador desbloqueou à mão (no site) um período que ainda se sobrepõe a este:
      // não o trazer de volta sozinho enquanto a plataforma não mostrar algo realmente novo.
      const ignorados = (await sql()`select fim from bloqueios_ignorados
        where al = ${al} and origem = ${origem} and (ate is null or ate >= ${hoje()})`) as unknown as { fim: string }[];
      if (ignorados.some((i) => p.inicio <= i.fim)) continue;

      // Já existe um bloqueio (desta mesma origem) que se sobrepõe ou é contíguo a este
      // período? Junta-os num só em vez de criar outro quase igual.
      const [existente] = (await sql()`
        select id, inicio, fim from bloqueios
        where al = ${al} and origem = ${origem} and fim >= ${p.inicio} and inicio <= ${p.fim}
        order by inicio limit 1`) as unknown as { id: number; inicio: string; fim: string }[];

      if (existente) {
        const inicioNovo = existente.inicio < p.inicio ? existente.inicio : p.inicio;
        const fimNovo = existente.fim > p.fim ? existente.fim : p.fim;
        if (inicioNovo !== existente.inicio || fimNovo !== existente.fim) {
          await sql()`update bloqueios set inicio = ${inicioNovo}, fim = ${fimNovo} where id = ${existente.id}`;
          atualizados++;
        }
        continue;
      }

      await criarBloqueio({
        al,
        inicio: p.inicio,
        fim: p.fim,
        motivo: origem === "booking" ? "Fechado no Booking (passou sozinho para o site)" : "Bloqueado no Airbnb (passou sozinho para o site)",
        origem,
      });
      novos++;
    }
  }
  return { novos, atualizados, erros };
}
