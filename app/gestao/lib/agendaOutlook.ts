import "server-only";
import { createHash } from "node:crypto";
import { garantirTabelas, gravarConfig, lerConfig, sql } from "./db";
import { tokenAgendaOutlook } from "./emailsReservas";
import { HORA_FIM_LIMPEZA, dm, horaSaida, nomeCasa, primeiroNome, reservasDaAgenda, type Linha } from "./agenda";

// Entradas e limpezas na agenda do Outlook (just_ruby@outlook.pt), com AVISO NO TELEMÓVEL.
//
// O link iCal (/api/agenda) só mostra os eventos: o Outlook não dá avisos de calendários
// subscritos. Por isso o site também escreve os eventos diretamente numa agenda própria
// ("JUST RUBY · Entradas e limpezas"), pela ligação ao Outlook da gestão (Microsoft Graph,
// Calendars.ReadWrite), com lembrete 1 dia antes (pedido do Bruno, 19/12/2026).
// Corre todos os dias com a sincronização automática, ao abrir Reservas (no máximo de 30 em
// 30 minutos) e no botão de /gestao/calendario. Reservas mudadas ou canceladas atualizam-se ou
// saem da agenda. Só os eventos futuros são mexidos.

const GRAPH = "https://graph.microsoft.com/v1.0/me";
const NOME_AGENDA = "JUST RUBY · Entradas e limpezas";
const HORA_ENTRADA = "17:00"; // check-in (Bruno, 19/12/2026)
const HORA_FIM_ENTRADA = "18:00";
const AVISO_MINUTOS = 24 * 60; // 1 dia antes

type Desejado = { chave: string; dia: string; corpo: Record<string, unknown> };

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const quando = (dia: string, hora: string) => ({ dateTime: `${dia}T${hora}:00`, timeZone: "GMT Standard Time" });

function eventosDesejados(reservas: Linha[]): Desejado[] {
  const h = hoje();
  const out: Desejado[] = [];
  for (const r of reservas) {
    const casa = nomeCasa(r.al);
    const nome = primeiroNome(r.hospede);
    const quem = [nome, r.hospedes ? `${r.hospedes} hósp.` : ""].filter(Boolean).join(", ");
    const comum = { isReminderOn: true, reminderMinutesBeforeStart: AVISO_MINUTOS, location: { displayName: casa } };
    if (r.inicio >= h)
      out.push({
        chave: `entrada-${r.id}`,
        dia: r.inicio,
        corpo: {
          ...comum,
          subject: `🔑 Entrada · ${casa}${quem ? ` · ${quem}` : ""}`,
          body: {
            contentType: "text",
            content: [`Entrada em ${casa}: ${dm(r.inicio)}, saída ${dm(r.fim)}.`, r.plataforma ? `Plataforma: ${r.plataforma}` : ""]
              .filter(Boolean)
              .join("\n"),
          },
          start: quando(r.inicio, HORA_ENTRADA),
          end: quando(r.inicio, HORA_FIM_ENTRADA),
          showAs: "free",
        },
      });
    if (r.fim >= h) {
      const seguinte = reservas.find((o) => o.al === r.al && o.id !== r.id && o.inicio >= r.fim);
      const mesmoDia = seguinte?.inicio === r.fim;
      const saida = horaSaida(r.al);
      out.push({
        chave: `limpeza-${r.id}`,
        dia: r.fim,
        corpo: {
          ...comum,
          subject: `🧹 Limpeza · ${casa}${mesmoDia ? " · entrada no mesmo dia" : ""}`,
          body: {
            contentType: "text",
            content: [
              `Saída${nome ? ` de ${nome}` : ""} às ${saida}. Limpeza em ${casa}.`,
              seguinte
                ? `Próxima entrada: ${dm(seguinte.inicio)}${seguinte.hospedes ? ` (${seguinte.hospedes} hósp.)` : ""}`
                : "Sem próxima entrada marcada.",
            ].join("\n"),
          },
          start: quando(r.fim, saida),
          end: quando(r.fim, HORA_FIM_LIMPEZA),
          showAs: "busy",
        },
      });
    }
  }
  return out;
}

const assinatura = (corpo: unknown) => createHash("sha256").update(JSON.stringify(corpo)).digest("hex").slice(0, 32);

async function pedido(token: string, metodo: string, url: string, corpo?: unknown) {
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok && !(metodo === "DELETE" && r.status === 404)) {
    const j = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
    throw Object.assign(new Error(j.error?.message ?? `HTTP ${r.status}`), { status: r.status });
  }
  return r.status === 204 ? null : ((await r.json().catch(() => null)) as Record<string, unknown> | null);
}

/** Agenda própria no Outlook (criada na primeira vez; volta a criar-se se o Bruno a apagar). */
async function idDaAgenda(token: string) {
  const guardado = await lerConfig("outlook_agenda_id");
  if (guardado) {
    try {
      await pedido(token, "GET", `${GRAPH}/calendars/${encodeURIComponent(guardado)}?$select=id`);
      return guardado;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
  }
  const lista = (await pedido(token, "GET", `${GRAPH}/calendars?$select=id,name&$top=100`)) as { value?: { id: string; name: string }[] };
  let id = lista?.value?.find((c) => c.name === NOME_AGENDA)?.id;
  if (!id) id = String((await pedido(token, "POST", `${GRAPH}/calendars`, { name: NOME_AGENDA, color: "lightRed" }))?.id);
  if (id !== guardado) await sql()`delete from outlook_eventos`; // agenda nova: os eventos antigos já não existem
  await gravarConfig("outlook_agenda_id", id);
  return id;
}

export type ResultadoAgenda = { criados: number; mudados: number; apagados: number } | { erro: string };

export async function sincronizarAgendaOutlook(): Promise<ResultadoAgenda> {
  await garantirTabelas();
  await gravarConfig("outlook_agenda_tentativa", new Date().toISOString());
  try {
    const token = await tokenAgendaOutlook().catch((e) => {
      throw new Error(`a ligação ao Outlook não tem acesso à agenda (${(e as Error).message}). Volte a ligar o Outlook em Nova reserva.`);
    });
    if (!token) throw new Error("o Outlook não está ligado (ligar em Nova reserva).");
    const agenda = await idDaAgenda(token);
    const base = `${GRAPH}/calendars/${encodeURIComponent(agenda)}/events`;
    const desejados = eventosDesejados(await reservasDaAgenda());
    const h = hoje();
    const existentes = (await sql()`select chave, event_id, assinatura, to_char(dia, 'YYYY-MM-DD') as dia from outlook_eventos`) as unknown as {
      chave: string;
      event_id: string;
      assinatura: string;
      dia: string;
    }[];
    const porChave = new Map(existentes.map((e) => [e.chave, e]));
    let criados = 0;
    let mudados = 0;
    let apagados = 0;

    for (const d of desejados) {
      const a = assinatura(d.corpo);
      const ja = porChave.get(d.chave);
      porChave.delete(d.chave);
      if (ja?.assinatura === a) continue;
      if (ja) {
        try {
          await pedido(token, "PATCH", `${base}/${encodeURIComponent(ja.event_id)}`, d.corpo);
          await sql()`update outlook_eventos set assinatura = ${a}, dia = ${d.dia} where chave = ${d.chave}`;
          mudados++;
          continue;
        } catch (e) {
          if ((e as { status?: number }).status !== 404) throw e; // apagado à mão no Outlook: cria-se de novo
        }
      }
      const novo = await pedido(token, "POST", base, d.corpo);
      await sql()`insert into outlook_eventos (chave, event_id, assinatura, dia) values (${d.chave}, ${String(novo?.id)}, ${a}, ${d.dia})
        on conflict (chave) do update set event_id = excluded.event_id, assinatura = excluded.assinatura, dia = excluded.dia`;
      criados++;
    }
    // Já não existem (reserva cancelada, apagada ou com datas mudadas): sai da agenda se ainda não passou.
    for (const e of porChave.values()) {
      if (e.dia >= h) {
        await pedido(token, "DELETE", `${base}/${encodeURIComponent(e.event_id)}`);
        apagados++;
      }
      await sql()`delete from outlook_eventos where chave = ${e.chave}`;
    }
    await gravarConfig("outlook_agenda_erro", "");
    await gravarConfig("outlook_agenda_ultima", new Date().toISOString());
    return { criados, mudados, apagados };
  } catch (e) {
    const erro = (e as Error).message;
    console.error("[agenda outlook]", erro);
    await gravarConfig("outlook_agenda_erro", erro).catch(() => {});
    return { erro };
  }
}

/** Ao abrir Reservas: sincroniza se a última tentativa foi há mais de `minutos`. Nunca falha. */
export async function sincronizarAgendaSeAntiga(minutos = 30) {
  try {
    const t = await lerConfig("outlook_agenda_tentativa");
    if (t && Date.now() - Date.parse(t) < minutos * 60_000) return null;
    return await sincronizarAgendaOutlook();
  } catch (e) {
    console.error("[agenda outlook]", e);
    return null;
  }
}

export async function estadoAgendaOutlook() {
  await garantirTabelas();
  const [ultima, erro] = await Promise.all([lerConfig("outlook_agenda_ultima"), lerConfig("outlook_agenda_erro")]);
  return { ultima: ultima || null, erro: erro || null };
}
