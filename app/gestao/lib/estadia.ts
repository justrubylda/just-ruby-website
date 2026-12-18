import "server-only";
import { randomBytes } from "node:crypto";
import { assinarSite, iguaisSeguro } from "./cifra";
import type { Reserva } from "./calculos";
import { garantirTabelas, sql, temBaseDados } from "./db";
import { hospedeVazio, type DadosCheckin, type HospedeCheckin, type RascunhoCheckin } from "@/app/components/estadia/comum";

// Página da estadia: cada reserva tem um link secreto (/estadia/<código>) para o hóspede,
// com a chegada, o código do cofre (só no dia da chegada) e o check-in online.
// Os dados ficam só na base de dados (o repositório é público).

const FORMATO_TOKEN = /^[A-Za-z0-9_-]{20,40}$/;

/** Dia de hoje em Portugal continental (AAAA-MM-DD). */
export function hojeLisboa(agora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(agora);
}

/** Link da estadia de uma reserva; cria o código na primeira vez. */
export async function tokenDaReserva(id: number): Promise<string | null> {
  await garantirTabelas();
  const [r] = await sql()`select estadia_token from reservas where id = ${id}`;
  if (!r) return null;
  if (r.estadia_token) return String(r.estadia_token);
  const novo = randomBytes(18).toString("base64url"); // 24 caracteres, impossível de adivinhar
  const [g] = await sql()`update reservas set estadia_token = coalesce(estadia_token, ${novo})
    where id = ${id} returning estadia_token`;
  return g ? String(g.estadia_token) : null;
}

/** Código de confirmação do Airbnb (ex.: HMAY23FH4D) — o que a mensagem automática do Airbnb põe no link. */
export const CODIGO_AIRBNB = /^HM[A-Z0-9]{8}$/i;

/**
 * Reserva a que pertence o link (nunca devolve reservas canceladas). Aceita o código secreto
 * do site ou o código de confirmação do Airbnb (/estadia/HMXXXXXXXX), para o link poder seguir
 * sozinho nas mensagens automáticas do Airbnb. As reservas do Airbnb entram no site com o código
 * pela sincronização do calendário (todas as manhãs) e pelos emails de reserva.
 */
/**
 * O código do cofre nunca aparece sozinho na página da estadia: é sempre o Bruno que o envia,
 * à ordem dele, com a mensagem do código da página da reserva (pedido do Bruno, 18/12/2026).
 * Antes (15/12) isto valia só para as reservas diretas.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- a regra já não depende da reserva
export const cofrePeloAnfitriao = (_r: { plataforma: string | null }) => true;

/** Reserva direta (não Airbnb nem Booking): falta o restante do pagamento antes do código. */
export const reservaDireta = (r: { plataforma: string | null }) => !/airbnb|booking/i.test(r.plataforma ?? "");

export async function reservaDoToken(token: string): Promise<Reserva | null> {
  if (!temBaseDados()) return null;
  if (CODIGO_AIRBNB.test(token)) {
    await garantirTabelas();
    const [r] = await sql()`select * from reservas
      where upper(cod_reserva) = ${token.toUpperCase()} and not cancelada
        and al in ('Kingdom of Stone', 'Nosso Cantinho')
      order by (total is not null) desc, id limit 1`;
    return (r as unknown as Reserva) ?? null;
  }
  if (!FORMATO_TOKEN.test(token)) return null;
  await garantirTabelas();
  const [r] = await sql()`select * from reservas where estadia_token = ${token} and not cancelada`;
  return (r as unknown as Reserva) ?? null;
}

export async function cofreDaCasa(al: string): Promise<string> {
  await garantirTabelas();
  const [l] = await sql()`select cofre from alojamentos where nome = ${al}`;
  return String(l?.cofre ?? "").trim();
}

export type Checkin = {
  id: number;
  reserva_id: number;
  criado_em: string;
  hora_chegada: string | null;
  telefone: string | null;
  email: string | null;
  notas: string | null;
  lingua: string | null;
  hospedes: HospedeCheckin[];
  siba_comunicado_em: string | null;
  atualizado_em: string | null;
  assinatura: string | null;
};

export async function obterCheckin(reservaId: number): Promise<Checkin | null> {
  await garantirTabelas();
  const [c] = await sql()`select * from checkins where reserva_id = ${reservaId}`;
  return (c as unknown as Checkin) ?? null;
}

/** Grava o check-in (só uma vez por reserva; para corrigir, o hóspede usa o mesmo link e guarda). */
export async function gravarCheckin(reservaId: number, d: DadosCheckin): Promise<boolean> {
  await garantirTabelas();
  const linhas = await sql()`insert into checkins (reserva_id, hora_chegada, telefone, email, notas, lingua, hospedes, assinatura)
    values (${reservaId}, ${d.horaChegada}, ${d.telefone}, ${d.email || null}, ${d.notas || null}, ${d.lingua || null},
      ${sql().json(d.hospedes as never)}, ${d.assinatura || null})
    on conflict (reserva_id) do nothing returning id`;
  if (linhas.length > 0) await apagarRascunho(reservaId);
  return linhas.length > 0;
}

/** O hóspede corrigiu o check-in no mesmo link. */
export async function atualizarCheckin(reservaId: number, d: DadosCheckin): Promise<boolean> {
  await garantirTabelas();
  const linhas = await sql()`update checkins set hora_chegada = ${d.horaChegada}, telefone = ${d.telefone},
      email = ${d.email || null}, notas = ${d.notas || null}, lingua = ${d.lingua || null},
      hospedes = ${sql().json(d.hospedes as never)}, atualizado_em = now(),
      assinatura = coalesce(${d.assinatura || null}, assinatura)
    where reserva_id = ${reservaId} returning id`;
  return linhas.length > 0;
}

/** A gestão pode apagar o check-in (para o hóspede o voltar a fazer, ou depois do prazo legal). */
export async function apagarCheckin(reservaId: number) {
  await garantirTabelas();
  await sql()`delete from checkins where reserva_id = ${reservaId}`;
  await apagarRascunho(reservaId);
}

/** Check-in a meio (gravado por um hóspede para os outros completarem no mesmo link). */
export async function obterRascunho(reservaId: number): Promise<RascunhoCheckin | null> {
  await garantirTabelas();
  const [c] = await sql()`select dados from checkins_rascunho where reserva_id = ${reservaId}`;
  return (c?.dados as RascunhoCheckin) ?? null;
}

/**
 * Grava o rascunho. Um hóspede que chegue em branco não apaga o que outro já tinha gravado
 * na mesma posição (dois hóspedes podem estar a preencher ao mesmo tempo, cada um o seu).
 */
export async function gravarRascunho(reservaId: number, d: RascunhoCheckin) {
  await garantirTabelas();
  const antes = await obterRascunho(reservaId);
  const hospedes = d.hospedes.map((h, i) => (hospedeVazio(h) && antes?.hospedes?.[i] ? antes.hospedes[i] : h));
  const dados = {
    ...d,
    horaChegada: d.horaChegada || antes?.horaChegada || "",
    telefone: d.telefone || antes?.telefone || "",
    email: d.email || antes?.email || "",
    notas: d.notas || antes?.notas || "",
    hospedes,
  };
  await sql()`insert into checkins_rascunho (reserva_id, dados, atualizado_em)
    values (${reservaId}, ${sql().json(dados as never)}, now())
    on conflict (reserva_id) do update set dados = excluded.dados, atualizado_em = now()`;
}

export async function apagarRascunho(reservaId: number) {
  await garantirTabelas();
  await sql()`delete from checkins_rascunho where reserva_id = ${reservaId}`;
}

export async function marcarSiba(reservaId: number, feito: boolean) {
  await garantirTabelas();
  if (feito) await sql()`update checkins set siba_comunicado_em = now() where reserva_id = ${reservaId}`;
  else await sql()`update checkins set siba_comunicado_em = null where reserva_id = ${reservaId}`;
}

export type LinhaCheckins = Reserva & { estadia_token: string | null; checkin_dados: Checkin | null };

/** Reservas das casas com guia, da semana passada para a frente, com o check-in de cada uma. */
export async function listarEstadias(desde: string): Promise<LinhaCheckins[]> {
  await garantirTabelas();
  const linhas = await sql()`
    select r.*, case when c.id is null then null else to_jsonb(c) end as checkin_dados
    from reservas r left join checkins c on c.reserva_id = r.id
    where not r.cancelada and r.checkout >= ${desde} and r.al in ('Kingdom of Stone', 'Nosso Cantinho')
    order by r.checkin, r.id`;
  return linhas as unknown as LinhaCheckins[];
}

/** Estrangeiro para o SIBA = nacionalidade diferente de Portugal. */
export const precisaSiba = (h: HospedeCheckin) => h.nacionalidade !== "PT";

/** Fim do prazo do boletim: 3 dias úteis depois da entrada (sem contar feriados). */
export function prazoSiba(checkin: string) {
  const d = new Date(`${checkin}T12:00:00Z`);
  let uteis = 0;
  while (uteis < 3) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6) uteis++;
  }
  return d.toISOString().slice(0, 10);
}

/** Nome do país em português a partir do código. */
export function paisPT(codigo: string) {
  try {
    return new Intl.DisplayNames(["pt-PT"], { type: "region" }).of(codigo) ?? codigo;
  } catch {
    return codigo;
  }
}

// ---------- código do cofre: confirmação extra ----------
// Para ver o código do cofre, o hóspede escreve o n.º do documento de um dos hóspedes do
// check-in (o site nunca o mostra de volta). Fica lembrado neste aparelho até ao fim da
// estadia, num cookie assinado só com o n.º da reserva.

export const COOKIE_COFRE = "jr_cofre";

const normDoc = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function documentoCerto(escrito: string, hospedes: HospedeCheckin[]) {
  const e = normDoc(escrito);
  return e.length >= 4 && hospedes.some((h) => iguaisSeguro(normDoc(h.numDoc ?? ""), e));
}

const assinaturaCofre = (id: number) => assinarSite(`cofre:${id}`, process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "");

export const valorCookieCofre = (id: number) => `${id}.${assinaturaCofre(id)}`;

export function cofreLiberado(valor: string | undefined, id: number) {
  return Boolean(valor) && iguaisSeguro(valor!, valorCookieCofre(id));
}

// ---------- página da chegada (link da mensagem do código do cofre) ----------
// Link próprio, diferente do da página da estadia: só segue para o hóspede quando o Bruno
// envia a mensagem do código (nada é enviado sozinho). Mostra o código, a localização e o
// essencial para entrar. /chegada/<n.º da reserva>-<assinatura>

const assinaturaChegada = (id: number) =>
  assinarSite(`chegada:${id}`, process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "").slice(0, 24);

export const codigoChegada = (id: number) => `${id}-${assinaturaChegada(id)}`;

/** N.º da reserva de um código de chegada válido; null se o código não for deste site. */
export function idDoCodigoChegada(codigo: string): number | null {
  const m = /^(\d{1,9})-([A-Za-z0-9_-]{24})$/.exec(codigo);
  if (!m) return null;
  const id = Number(m[1]);
  return iguaisSeguro(m[2], assinaturaChegada(id)) ? id : null;
}
