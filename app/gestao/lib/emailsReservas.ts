import "server-only";
import { createHash } from "node:crypto";
import type { Reserva } from "./calculos";
import { garantirTabelas, gravarConfig, lerConfig, sql } from "./db";
import { detetarPlataforma, lerEmailReserva } from "./emailReserva";
import { listarReservas, type NovaReserva } from "./reservas";

// Emails de reserva → reservas na gestão (pedido do Bruno, 10/12/2026: "correr automaticamente
// a verificação do email just_ruby@outlook.pt; quando existe uma reserva nova, em Nova reserva
// preenche os campos automaticamente" — "para qualquer tipo de reserva: Airbnb, site (JUSTRUBY),
// Booking ou outro que venha a surgir"). Os pedidos do site já estão na tabela "pedidos" e
// aparecem na mesma lista (ver listarPedidosNovos).
//
// Os emails chegam de duas formas: (1) o site lê sozinho a caixa do Outlook pela Microsoft
// Graph (só leitura, depois de o Bruno ligar a conta uma vez em /gestao/reservas/nova);
// (2) o Bruno copia o email e cola-o no site. Em ambos os casos o email fica na tabela
// emails_reservas e aparece em "Reservas novas no email" até ser gravado numa reserva.

export type EmailGuardado = {
  id: number;
  msg_id: string;
  recebido_em: string | null;
  assunto: string | null;
  plataforma: string | null;
  cod_reserva: string | null;
  dados: NovaReserva;
  avisos: string[] | null;
  estado: string;
  reserva_id: number | null;
};

export type EmailPendente = EmailGuardado & {
  /** Reserva que já existe para esta estadia (ex.: criada pelo calendário do Airbnb, só com datas). */
  existente: { id: number; hospede: string | null; completa: boolean } | null;
};

const ehNomeGenerico = (n: string | null | undefined) => !n || /^h[óo]spede (airbnb|booking)/i.test(n.trim());

/** Reserva que já corresponde ao email: mesmo código, ou esboço do calendário na mesma casa e datas. */
export function reservaDoEmail(d: NovaReserva, reservas: Reserva[]): Reserva | undefined {
  const ativas = reservas.filter((r) => !r.cancelada);
  if (d.cod_reserva) {
    const r = ativas.find((x) => x.cod_reserva?.toUpperCase() === d.cod_reserva!.toUpperCase());
    if (r) return r;
  }
  if (d.al && d.checkin) {
    return ativas.find(
      (x) =>
        x.al === d.al &&
        x.checkin === d.checkin &&
        (x.plataforma === d.plataforma || x.fonte === "ical") &&
        (!x.cod_reserva || !d.cod_reserva)
    );
  }
  return undefined;
}

/** Junta os dados do email a uma reserva já existente: só preenche o que está vazio (ou o nome genérico). */
export function juntarEmail(r: Reserva, d: NovaReserva): Reserva {
  const o = { ...r } as Record<string, unknown>;
  for (const [k, v] of Object.entries(d)) {
    if (v == null || k === "notas" || k === "taxa_iva") continue;
    const atual = o[k];
    if (atual == null || atual === "" || (k === "hospede" && ehNomeGenerico(atual as string))) o[k] = v;
  }
  if (d.notas && !(r.notas ?? "").includes(d.notas)) o.notas = [r.notas, d.notas].filter(Boolean).join(" · ");
  return o as unknown as Reserva;
}

export async function guardarEmail(e: { msgId: string; recebidoEm: string; assunto: string; conteudo: string; remetente?: string }) {
  await garantirTabelas();
  const lido = lerEmailReserva(e.conteudo, { assunto: e.assunto, recebidoEm: e.recebidoEm, remetente: e.remetente });
  const d = lido.dados;
  // Se a reserva já está completa no site (mesmo código e com valor), não fica por tratar.
  const existente = reservaDoEmail(d, await listarReservas());
  const jaCompleta = Boolean(existente && existente.total != null && !ehNomeGenerico(existente.hospede));
  const [l] = await sql()`
    insert into emails_reservas (msg_id, recebido_em, assunto, plataforma, cod_reserva, dados, avisos, estado, reserva_id)
    values (${e.msgId}, ${e.recebidoEm}, ${e.assunto}, ${d.plataforma ?? null}, ${d.cod_reserva ?? null},
      ${sql().json(d as never)}, ${sql().json(lido.avisos as never)}, ${jaCompleta ? "usado" : "novo"},
      ${jaCompleta ? existente!.id : null})
    on conflict (msg_id) do nothing
    returning id`;
  if (l) return l.id as number;
  const [x] = await sql()`select id from emails_reservas where msg_id = ${e.msgId}`;
  return x?.id as number;
}

/** Email copiado e colado no site (sem Outlook ligado, ou para um email antigo). */
export async function guardarEmailColado(conteudo: string) {
  const msgId = `colado:${createHash("sha256").update(conteudo.trim()).digest("hex").slice(0, 32)}`;
  const assunto = conteudo.match(/(Reserva confirmada|Nova reserva|New booking|Reservation confirmed)[^\n]{0,80}/i)?.[0] ?? "Email colado";
  return guardarEmail({ msgId, recebidoEm: new Date().toISOString(), assunto, conteudo });
}

export async function obterEmail(id: number): Promise<EmailGuardado | null> {
  await garantirTabelas();
  const [l] = await sql()`select * from emails_reservas where id = ${id}`;
  return (l as unknown as EmailGuardado) ?? null;
}

export async function listarEmailsPendentes(): Promise<EmailPendente[]> {
  await garantirTabelas();
  const [emails, reservas] = await Promise.all([
    sql()`select * from emails_reservas where estado = 'novo' order by recebido_em desc nulls last, id desc limit 30` as unknown as Promise<EmailGuardado[]>,
    listarReservas(),
  ]);
  return emails.map((e) => {
    const r = reservaDoEmail(e.dados, reservas);
    return { ...e, existente: r ? { id: r.id, hospede: r.hospede, completa: r.total != null && !ehNomeGenerico(r.hospede) } : null };
  });
}

export async function marcarEmail(id: number, estado: "novo" | "usado" | "ignorado", reservaId: number | null = null) {
  await garantirTabelas();
  await sql()`update emails_reservas set estado = ${estado}, reserva_id = ${reservaId} where id = ${id}`;
}

// ---------------- Outlook (Microsoft Graph, só leitura) ----------------
// Variáveis na Vercel: MS_CLIENT_ID e MS_CLIENT_SECRET (registo da aplicação no portal da
// Microsoft Entra, tipo "contas Microsoft pessoais", permissão delegada Mail.Read). O token de
// renovação fica na tabela config (chave outlook_refresh) depois de o Bruno ligar a conta.

const AUTORIDADE = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const ESCOPOS = "offline_access openid Mail.Read";

export const outlookConfigurado = () => Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);

export function urlLigarOutlook(estado: string, redirectUri: string) {
  const p = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID ?? "",
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: ESCOPOS,
    state: estado,
    login_hint: "just_ruby@outlook.pt",
    prompt: "select_account",
  });
  return `${AUTORIDADE}/authorize?${p}`;
}

async function pedirToken(campos: Record<string, string>) {
  const r = await fetch(`${AUTORIDADE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MS_CLIENT_ID ?? "",
      client_secret: process.env.MS_CLIENT_SECRET ?? "",
      scope: ESCOPOS,
      ...campos,
    }),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new Error(j.error_description?.split("\n")[0] ?? `HTTP ${r.status}`);
  // a Microsoft roda o token de renovação: guardar sempre o mais recente
  if (j.refresh_token) await gravarConfig("outlook_refresh", j.refresh_token);
  return j.access_token;
}

/** Fim da ligação (callback): troca o código pelo token e guarda-o. */
export async function ligarOutlook(codigo: string, redirectUri: string) {
  await garantirTabelas();
  await pedirToken({ grant_type: "authorization_code", code: codigo, redirect_uri: redirectUri });
  await gravarConfig("outlook_erro", "");
}

export async function desligarOutlook() {
  await garantirTabelas();
  await gravarConfig("outlook_refresh", "");
  await gravarConfig("outlook_erro", "");
}

export async function estadoOutlook() {
  await garantirTabelas();
  const [refresh, ultima, erro] = await Promise.all([lerConfig("outlook_refresh"), lerConfig("outlook_ultima"), lerConfig("outlook_erro")]);
  return { configurado: outlookConfigurado(), ligado: Boolean(refresh), ultima: ultima || null, erro: erro || null };
}

type Mensagem = {
  id: string;
  internetMessageId?: string;
  subject?: string;
  receivedDateTime: string;
  bodyPreview?: string;
  from?: { emailAddress?: { address?: string } };
};

/**
 * Lê no Outlook os emails recebidos desde a última vez e guarda os de reserva nova (Airbnb,
 * Booking, VRBO ou outra plataforma). Primeiro só a lista (assunto, remetente, início do texto);
 * o corpo completo só se vai buscar aos que parecem reservas.
 */
export async function lerEmailsOutlook(): Promise<{ lidos: number; novos: number } | null> {
  await garantirTabelas();
  if (!outlookConfigurado()) return null;
  const refresh = await lerConfig("outlook_refresh");
  if (!refresh) return null;
  await gravarConfig("outlook_tentativa", new Date().toISOString());
  try {
    const token = await pedirToken({ grant_type: "refresh_token", refresh_token: refresh });
    const ultima = await lerConfig("outlook_ultima");
    // da última vez menos 2 dias (margem), ou os últimos 30 dias na primeira leitura
    const desde = new Date((ultima ? Date.parse(ultima) : Date.now()) - (ultima ? 2 : 30) * 86_400_000).toISOString();
    const filtro = `receivedDateTime ge ${desde}`;
    let url: string | null =
      `https://graph.microsoft.com/v1.0/me/messages?$filter=${encodeURIComponent(filtro)}` +
      `&$orderby=receivedDateTime desc&$top=50&$select=id,internetMessageId,subject,receivedDateTime,bodyPreview,from`;
    const cab = { Authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="html"' };
    let lidos = 0;
    let novos = 0;
    for (let pagina = 0; url && pagina < 6; pagina++) {
      const r: Response = await fetch(url, { headers: cab, cache: "no-store" });
      const j = (await r.json().catch(() => ({}))) as { value?: Mensagem[]; "@odata.nextLink"?: string; error?: { message?: string } };
      if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
      for (const m of j.value ?? []) {
        lidos++;
        const remetente = m.from?.emailAddress?.address ?? "";
        if (!detetarPlataforma(m.subject ?? "", remetente, m.bodyPreview ?? "")) continue;
        const msgId = m.internetMessageId ?? m.id;
        const [ja] = await sql()`select 1 from emails_reservas where msg_id = ${msgId}`;
        if (ja) continue;
        const rc = await fetch(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(m.id)}?$select=body`, {
          headers: cab,
          cache: "no-store",
        });
        const corpo = (await rc.json().catch(() => ({}))) as { body?: { content?: string } };
        if (!rc.ok) continue;
        const conteudo = corpo.body?.content ?? "";
        if (!detetarPlataforma(m.subject ?? "", remetente, conteudo)) continue;
        await guardarEmail({ msgId, recebidoEm: m.receivedDateTime, assunto: m.subject ?? "", conteudo, remetente });
        novos++;
      }
      url = j["@odata.nextLink"] ?? null;
    }
    await gravarConfig("outlook_ultima", new Date().toISOString());
    await gravarConfig("outlook_erro", "");
    return { lidos, novos };
  } catch (e) {
    await gravarConfig("outlook_erro", `${new Date().toISOString()} · ${(e as Error).message}`);
    console.error("[gestao] leitura do Outlook falhou", e);
    return null;
  }
}

/** Lê o Outlook se a última leitura foi há mais de `minutos` (ao abrir Reservas / Nova reserva). */
export async function verificarEmailSeAntigo(minutos = 10) {
  try {
    if (!outlookConfigurado()) return null;
    // conta a última tentativa (mesmo falhada), para não repetir a cada página aberta
    const tentativa = await lerConfig("outlook_tentativa");
    if (tentativa && Date.now() - Date.parse(tentativa) < minutos * 60_000) return null;
    return await lerEmailsOutlook();
  } catch (e) {
    console.error("[gestao] verificação do email falhou", e);
    return null;
  }
}

// ---------------- Pedidos do site (JUSTRUBY) ----------------

export type PedidoNovo = {
  id: number;
  criado_em: string;
  casa: string | null;
  chegada: string | null;
  partida: string | null;
  hospedes: number | null;
  nome: string | null;
  preco: number | null;
};

/** Pedidos feitos no formulário do site que ainda não deram reserva (estado "novo"). */
export async function listarPedidosNovos(): Promise<PedidoNovo[]> {
  await garantirTabelas();
  return (await sql()`
    select id, criado_em, casa, chegada::text as chegada, partida::text as partida, hospedes, nome, preco::float8 as preco
    from pedidos where estado = 'novo' order by criado_em desc limit 30`) as unknown as PedidoNovo[];
}
