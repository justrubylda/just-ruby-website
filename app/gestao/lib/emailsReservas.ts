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

export async function guardarEmail(e: {
  msgId: string;
  recebidoEm: string;
  assunto: string;
  conteudo: string;
  remetente?: string;
  graphId?: string;
}) {
  await garantirTabelas();
  const lido = lerEmailReserva(e.conteudo, { assunto: e.assunto, recebidoEm: e.recebidoEm, remetente: e.remetente });
  const d = lido.dados;
  // Se a reserva já está completa no site (mesmo código e com valor), não fica por tratar.
  const existente = reservaDoEmail(d, await listarReservas());
  const jaCompleta = Boolean(existente && existente.total != null && !ehNomeGenerico(existente.hospede));
  const [l] = await sql()`
    insert into emails_reservas (msg_id, graph_id, recebido_em, assunto, plataforma, cod_reserva, dados, avisos, estado, reserva_id)
    values (${e.msgId}, ${e.graphId ?? null}, ${e.recebidoEm}, ${e.assunto}, ${d.plataforma ?? null}, ${d.cod_reserva ?? null},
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
  // reserva certificada e gravada: o email leva já a categoria no Outlook (se estiver ligado)
  if (estado === "usado") await categorizarEmailsTratados().catch((e) => console.error("[gestao] categoria do Outlook falhou", e));
}

// ---------------- Outlook (Microsoft Graph, só leitura) ----------------
// Variáveis na Vercel: MS_CLIENT_ID e MS_CLIENT_SECRET (registo da aplicação no portal da
// Microsoft Entra, tipo "contas Microsoft pessoais", permissão delegada Mail.Read). O token de
// renovação fica na tabela config (chave outlook_refresh) depois de o Bruno ligar a conta.

const AUTORIDADE = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
// Mail.ReadWrite: ler os emails e pôr-lhes a categoria; MailboxSettings.ReadWrite: criar a categoria.
const ESCOPOS = "offline_access openid Mail.ReadWrite MailboxSettings.ReadWrite";
/** Categoria posta no Outlook nos emails cuja reserva já foi certificada e gravada (pedido do Bruno, 10/12/2026). */
// Mail.Send (17/12/2026): o site envia para o Outlook os pedidos feitos no formulário. Só é pedida
// ao ligar a conta; enquanto o Bruno não voltar a ligar, o pedido é posto direto na Caixa de
// entrada com Mail.ReadWrite (ver enviarPedidoParaOutlook).
const ESCOPO_ENVIAR = "Mail.Send";
// Calendars.ReadWrite (19/12/2026): o site põe as entradas e saídas na agenda do Outlook, com
// aviso no telemóvel (ver agendaOutlook.ts). Também só passa a valer depois de voltar a ligar.
const ESCOPO_AGENDA = "Calendars.ReadWrite";
export const CATEGORIA_TRATADO = "Tratado - Claude - Reserva";

export const outlookConfigurado = () => Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);

export function urlLigarOutlook(estado: string, redirectUri: string) {
  const p = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID ?? "",
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: `${ESCOPOS} ${ESCOPO_ENVIAR} ${ESCOPO_AGENDA}`,
    state: estado,
    login_hint: "just_ruby@outlook.pt",
    prompt: "select_account",
  });
  return `${AUTORIDADE}/authorize?${p}`;
}

async function pedirToken(campos: Record<string, string>, escopos = ESCOPOS) {
  const r = await fetch(`${AUTORIDADE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MS_CLIENT_ID ?? "",
      client_secret: process.env.MS_CLIENT_SECRET ?? "",
      scope: escopos,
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

/** Token com acesso à agenda (falha se a conta foi ligada antes de 19/12/2026: é preciso voltar a ligar). */
export async function tokenAgendaOutlook() {
  await garantirTabelas();
  const refresh = await lerConfig("outlook_refresh");
  if (!outlookConfigurado() || !refresh) return null;
  return pedirToken({ grant_type: "refresh_token", refresh_token: refresh }, `${ESCOPOS} ${ESCOPO_AGENDA}`);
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
        await guardarEmail({ msgId, graphId: m.id, recebidoEm: m.receivedDateTime, assunto: m.subject ?? "", conteudo, remetente });
        novos++;
      }
      url = j["@odata.nextLink"] ?? null;
    }
    await gravarConfig("outlook_ultima", new Date().toISOString());
    await gravarConfig("outlook_erro", "");
    await categorizarEmailsTratados(token); // os que ficaram por categorizar (ex.: Outlook em baixo)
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

const AL_DO_SLUG: Record<string, string> = { "o-nosso-cantinho": "Nosso Cantinho", "kingdom-of-stone": "Kingdom of Stone", torras: "Torras" };

/** Dados de um pedido do site para uma reserva (plataforma JUSTRUBY, regra de 08/12/2026). */
export async function dadosDoPedido(id: number): Promise<(NovaReserva & { pedido_id: number }) | null> {
  await garantirTabelas();
  const [p] = await sql()`select * from pedidos where id = ${id}`;
  if (!p) return null;
  return {
    checkin: p.chegada,
    checkout: p.partida,
    al: AL_DO_SLUG[p.casa as string] ?? null,
    plataforma: "JUSTRUBY",
    taxa_iva: 0.06,
    hospede: p.nome,
    hospedes: p.hospedes,
    ...(p.email ? { email: p.email } : {}),
    ...(p.telefone ? { telefone: p.telefone } : {}),
    notas: p.mensagem ? `Pedido do site: ${p.mensagem}` : "Pedido do site",
    pedido_id: p.id,
    ...(p.preco != null ? { total: Number(p.preco) } : {}),
  };
}

/** Pedidos feitos no formulário do site que ainda não deram reserva (estado "novo").
 * Pedidos repetidos (mesma casa, datas, hóspedes e nome) aparecem uma só vez. */
export async function listarPedidosNovos(): Promise<PedidoNovo[]> {
  await garantirTabelas();
  return (await sql()`
    select * from (
      select distinct on (casa, chegada, partida, hospedes, lower(trim(coalesce(nome, ''))))
        id, criado_em, casa, chegada::text as chegada, partida::text as partida, hospedes, nome, preco::float8 as preco
      from pedidos where estado = 'novo'
      order by casa, chegada, partida, hospedes, lower(trim(coalesce(nome, ''))), criado_em desc
    ) p order by criado_em desc limit 30`) as unknown as PedidoNovo[];
}

/**
 * Muda o estado de um pedido e das cópias dele ainda por tratar (mesma casa, datas, hóspedes e
 * nome), para que arquivar ou fazer a reserva trate o pedido repetido de uma só vez.
 */
export async function mudarEstadoPedido(id: number, estado: string, reservaId: number | null = null) {
  await sql()`update pedidos set estado = ${estado}, reserva_id = coalesce(${reservaId}, reserva_id)
    where id = ${id} or (estado = 'novo' and (casa, chegada, partida, hospedes, lower(trim(coalesce(nome, '')))) =
      (select casa, chegada, partida, hospedes, lower(trim(coalesce(nome, ''))) from pedidos where id = ${id}))`;
}

/**
 * Apaga um pedido e as cópias dele (mesma casa, datas, hóspedes e nome) que não deram reserva.
 * Um pedido que já deu reserva nunca é apagado.
 */
export async function apagarPedido(id: number) {
  await sql()`delete from pedidos where reserva_id is null and estado <> 'reserva' and (id = ${id} or
    (casa, chegada, partida, hospedes, lower(trim(coalesce(nome, '')))) =
      (select casa, chegada, partida, hospedes, lower(trim(coalesce(nome, ''))) from pedidos where id = ${id}))`;
}

// ---------------- Categoria "Tratado" - Claude - Reserva" no Outlook ----------------

async function tokenOutlook() {
  if (!outlookConfigurado()) return null;
  const refresh = await lerConfig("outlook_refresh");
  if (!refresh) return null;
  return pedirToken({ grant_type: "refresh_token", refresh_token: refresh });
}

/** Cria a categoria na lista de categorias do Outlook, se ainda não existir. */
async function garantirCategoria(token: string) {
  const url = "https://graph.microsoft.com/v1.0/me/outlook/masterCategories";
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as { value?: { displayName: string }[] };
  if (r.ok && j.value?.some((c) => c.displayName.toLowerCase() === CATEGORIA_TRATADO.toLowerCase())) return;
  await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ displayName: CATEGORIA_TRATADO, color: "preset4" }),
    cache: "no-store",
  });
}

/**
 * Põe a categoria "Tratado - Claude - Reserva" nos emails cuja reserva já está gravada no site
 * (estado "usado"), mantendo as categorias que o email já tinha. Só depois da certificação: a
 * reserva tem de ter sido gravada (sem duplicados). Emails colados no site não têm mensagem
 * no Outlook e ficam de fora.
 */
export async function categorizarEmailsTratados(tokenDado?: string) {
  await garantirTabelas();
  const pendentes = (await sql()`
    select id, msg_id, graph_id from emails_reservas
    where estado = 'usado' and categorizado = false and msg_id not like 'colado:%'
    order by id limit 30`) as unknown as { id: number; msg_id: string; graph_id: string | null }[];
  if (!pendentes.length) return 0;
  const token = tokenDado ?? (await tokenOutlook());
  if (!token) return 0;
  await garantirCategoria(token);
  const cab = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  let feitos = 0;
  for (const e of pendentes) {
    // o id da mensagem muda se o email for movido de pasta: procura-se pelo Message-ID
    let graphId = e.graph_id;
    let categorias: string[] | null = null;
    if (graphId) {
      const r = await fetch(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(graphId)}?$select=categories`, { headers: cab, cache: "no-store" });
      if (r.ok) categorias = ((await r.json()) as { categories?: string[] }).categories ?? [];
      else graphId = null;
    }
    if (!graphId) {
      const filtro = encodeURIComponent(`internetMessageId eq '${e.msg_id.replace(/'/g, "''")}'`);
      const r = await fetch(`https://graph.microsoft.com/v1.0/me/messages?$filter=${filtro}&$select=id,categories&$top=1`, { headers: cab, cache: "no-store" });
      const m = r.ok ? ((await r.json()) as { value?: { id: string; categories?: string[] }[] }).value?.[0] : undefined;
      if (!m) continue;
      graphId = m.id;
      categorias = m.categories ?? [];
    }
    const novas = Array.from(new Set([...(categorias ?? []), CATEGORIA_TRATADO]));
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(graphId)}`, {
      method: "PATCH",
      headers: cab,
      body: JSON.stringify({ categories: novas }),
      cache: "no-store",
    });
    if (!r.ok) continue;
    await sql()`update emails_reservas set categorizado = true, graph_id = ${graphId} where id = ${e.id}`;
    feitos++;
  }
  return feitos;
}

// ---------------- Pedidos do site → Outlook ----------------

/**
 * Faz chegar ao Outlook (just_ruby@outlook.pt) um pedido feito no formulário do site, com
 * "Responder" a ir para o email do hóspede. 1.º: envia (Mail.Send, se a conta foi ligada com
 * essa permissão). 2.º: se não houver Mail.Send, cria a mensagem já recebida, por ler, na Caixa
 * de entrada (Mail.ReadWrite). O remetente é a própria JUST RUBY, por isso a leitura dos emails
 * de reserva ignora-a (o pedido já está na tabela "pedidos"). Devolve false se não conseguir.
 */
export async function enviarPedidoParaOutlook(p: { para: string; assunto: string; texto: string; responderA: string; nome: string }) {
  if (!outlookConfigurado()) return false;
  const refresh = await lerConfig("outlook_refresh");
  if (!refresh) return false;
  const mensagem = {
    subject: p.assunto,
    body: { contentType: "Text", content: p.texto },
    toRecipients: [{ emailAddress: { address: p.para, name: "JUST RUBY" } }],
    replyTo: [{ emailAddress: { address: p.responderA, name: p.nome || p.responderA } }],
  };
  try {
    const token = await pedirToken({ grant_type: "refresh_token", refresh_token: refresh }, `${ESCOPOS} ${ESCOPO_ENVIAR}`);
    const r = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: mensagem, saveToSentItems: false }),
      cache: "no-store",
    });
    if (r.ok) return true;
  } catch {
    /* sem Mail.Send: segue para a Caixa de entrada */
  }
  try {
    const token = await tokenOutlook();
    if (!token) return false;
    const cab = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const r = await fetch("https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages", {
      method: "POST",
      headers: cab,
      body: JSON.stringify({
        ...mensagem,
        from: { emailAddress: { address: p.para, name: "Site JUST RUBY" } },
        // PR_MESSAGE_FLAGS = 1: mensagem "recebida" (não rascunho)
        singleValueExtendedProperties: [{ id: "Integer 0x0E07", value: "1" }],
      }),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!r.ok || !j.id) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
    await fetch(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(j.id)}`, {
      method: "PATCH",
      headers: cab,
      body: JSON.stringify({ isRead: false }),
      cache: "no-store",
    }).catch(() => {});
    return true;
  } catch (e) {
    console.error("[pedidos] não consegui pôr o pedido no Outlook", e);
    return false;
  }
}
