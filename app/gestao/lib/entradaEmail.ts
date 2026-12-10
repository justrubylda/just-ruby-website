import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { garantirTabelas, gravarConfig, lerConfig, sql } from "./db";
import { desembrulhar, detetarPlataforma } from "./emailReserva";
import { guardarEmail } from "./emailsReservas";

// Emails de reserva reencaminhados para o site (pedido do Bruno, 10/12/2026: "Talvez o
// reencaminho seja melhor", em vez de registar o site na Microsoft, que exige uma conta Azure
// com cartão). Funcionamento:
//   regra no Outlook da JUST RUBY → reencaminha/redireciona os emails de reserva
//   → endereço de receção do Mailtrap (…@inbound-mailtrap.io, plano gratuito)
//   → o Mailtrap avisa o site (webhook assinado em /api/gestao/email-entrada)
//   → o site vai buscar a mensagem à API do Mailtrap e guarda-a em emails_reservas.
// A chave da API do Mailtrap é colada pelo Bruno na gestão e fica na tabela config
// (nunca no repositório, que é público). A caixa e o webhook são criados pelo site.

const API = "https://mailtrap.io/api";

type Estado = { chave: boolean; endereco: string | null; inbox: string | null; ultima: string | null; erro: string | null; segredo: boolean };

export async function estadoEntrada(): Promise<Estado> {
  await garantirTabelas();
  const [chave, endereco, inbox, ultima, erro, segredo] = await Promise.all(
    ["mailtrap_token", "mailtrap_endereco", "mailtrap_inbox", "mailtrap_ultima", "mailtrap_erro", "mailtrap_segredo"].map(lerConfig)
  );
  return {
    chave: Boolean(chave),
    endereco: endereco || null,
    inbox: inbox || null,
    ultima: ultima || null,
    erro: erro || null,
    segredo: Boolean(segredo),
  };
}

async function api(caminho: string, token: string, init: RequestInit = {}) {
  const r = await fetch(`${API}${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "justruby.pt", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  const bruto = await r.text();
  let j: Record<string, unknown> = {};
  try {
    j = bruto ? (JSON.parse(bruto) as Record<string, unknown>) : {};
  } catch {
    j = { texto: bruto.slice(0, 200) };
  }
  return { ok: r.ok, status: r.status, j };
}

const texto = (x: unknown) => (typeof x === "string" ? x : "");
const lista = (j: unknown) =>
  (Array.isArray(j) ? j : j && typeof j === "object" && Array.isArray((j as Record<string, unknown>).data) ? (j as Record<string, unknown>).data : []) as Record<string, unknown>[];
const dados = (j: Record<string, unknown>) =>
  (j.data && typeof j.data === "object" && !Array.isArray(j.data) ? j.data : j) as Record<string, unknown>;

/**
 * Guarda a chave e cria (ou reaproveita) a pasta "JUST RUBY", a caixa "Reservas" e o webhook para
 * este site. Devolve o endereço para pôr na regra do Outlook, ou uma mensagem de erro.
 */
export async function configurarMailtrap(token: string, urlWebhook: string): Promise<{ endereco?: string; erro?: string }> {
  await garantirTabelas();
  token = token.trim();
  // 1. pasta
  const pastas = await api("/inbound/folders", token);
  if (pastas.status === 401 || pastas.status === 403)
    return { erro: "A chave do Mailtrap não foi aceite (tem de ser um API token com acesso de administrador da conta)." };
  let pasta = lista(pastas.j).find((f) => texto(f.name) === "JUST RUBY");
  if (!pasta) {
    const r = await api("/inbound/folders", token, { method: "POST", body: JSON.stringify({ name: "JUST RUBY" }) });
    if (!r.ok) return { erro: `Não consegui criar a pasta no Mailtrap (HTTP ${r.status}).` };
    pasta = dados(r.j);
  }
  // 2. caixa
  const caixas = await api(`/inbound/folders/${pasta.id}/inboxes`, token);
  let caixa = lista(caixas.j).find((c) => texto(c.name) === "Reservas");
  if (!caixa) {
    const r = await api(`/inbound/folders/${pasta.id}/inboxes`, token, { method: "POST", body: JSON.stringify({ name: "Reservas" }) });
    if (!r.ok) return { erro: `Não consegui criar a caixa de receção no Mailtrap (HTTP ${r.status}).` };
    caixa = dados(r.j);
  }
  const endereco = texto(caixa.address) || texto(caixa.email);
  if (!endereco || !caixa.id) return { erro: "O Mailtrap não devolveu o endereço da caixa de receção." };
  await gravarConfig("mailtrap_token", token);
  await gravarConfig("mailtrap_inbox", String(caixa.id));
  await gravarConfig("mailtrap_endereco", endereco);
  // 3. webhook (o segredo de assinatura só vem na criação)
  const corpo = JSON.stringify({ webhook: { url: urlWebhook, webhook_type: "inbound_receiving", inbound_inbox_id: caixa.id } });
  let w = await api("/webhooks", token, { method: "POST", body: corpo });
  if (!w.ok) {
    const contas = await api("/accounts", token);
    const conta = lista(contas.j)[0];
    if (conta?.id) w = await api(`/accounts/${conta.id}/webhooks`, token, { method: "POST", body: corpo });
  }
  const d = dados(w.j);
  const segredo = texto(d.signing_secret) || texto((d.webhook as Record<string, unknown> | undefined)?.signing_secret);
  if (!w.ok || !segredo)
    return {
      endereco,
      erro:
        `Endereço criado, mas não consegui criar o aviso automático (webhook) no Mailtrap (HTTP ${w.status}). ` +
        `Crie-o em mailtrap.io → Webhooks → Inbound Inboxes, com o URL ${urlWebhook}, e cole aqui o "signing secret".`,
    };
  await gravarConfig("mailtrap_segredo", segredo);
  await gravarConfig("mailtrap_erro", "");
  return { endereco };
}

/** Segredo do webhook colado à mão (quando o webhook foi criado no site do Mailtrap). */
export async function guardarSegredoMailtrap(segredo: string) {
  await garantirTabelas();
  await gravarConfig("mailtrap_segredo", segredo.trim());
}

export async function desligarMailtrap() {
  await garantirTabelas();
  for (const k of ["mailtrap_token", "mailtrap_inbox", "mailtrap_endereco", "mailtrap_segredo", "mailtrap_erro"]) await gravarConfig(k, "");
}

/** Confirma a assinatura Mailtrap-Signature (HMAC-SHA256 do corpo, em hexadecimal). */
export async function assinaturaValida(corpo: string, assinatura: string | null) {
  const segredo = await lerConfig("mailtrap_segredo");
  if (!segredo || !assinatura) return false;
  const esperado = createHmac("sha256", segredo).update(corpo).digest("hex");
  const a = Buffer.from(esperado);
  const b = Buffer.from(assinatura.trim().replace(/^sha256=/, "").toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Primeiro campo de texto com um destes nomes (o Mailtrap não documenta todos os nomes). */
function campo(o: Record<string, unknown>, nomes: string[]): string {
  for (const n of nomes) {
    const v = o[n];
    if (typeof v === "string" && v) return v;
    if (Array.isArray(v) && v.length) {
      const r = campo({ x: v[0] }, ["x"]);
      if (r) return r;
    } else if (v && typeof v === "object") {
      const e = (v as Record<string, unknown>).email ?? (v as Record<string, unknown>).address;
      if (typeof e === "string" && e) return e;
    }
  }
  return "";
}

/** Uma mensagem chegou ao Mailtrap: vai buscá-la e guarda-a se for uma reserva nova. */
export async function receberMensagem(inboxId: string, mensagemId: string, deAviso: string) {
  await garantirTabelas();
  const token = await lerConfig("mailtrap_token");
  const minha = await lerConfig("mailtrap_inbox");
  if (!token || (minha && String(minha) !== String(inboxId))) return "ignorada";
  const msgId = `mailtrap:${mensagemId}`;
  const [ja] = await sql()`select 1 from emails_reservas where msg_id = ${msgId}`;
  if (ja) return "repetida";
  const r = await api(`/inbound/inboxes/${inboxId}/messages/${mensagemId}`, token);
  if (!r.ok) throw new Error(`Mailtrap HTTP ${r.status} ao ler a mensagem`);
  const m = dados(r.j);
  const html = campo(m, ["html_body", "html", "body_html", "html_part"]);
  const txt = campo(m, ["text_body", "text", "body_text", "text_part", "plain"]);
  const conteudo = html || txt;
  const { assunto, remetente } = desembrulhar(campo(m, ["subject"]), campo(m, ["from", "sender", "from_email"]) || deAviso, conteudo);
  await gravarConfig("mailtrap_ultima", new Date().toISOString());
  if (!detetarPlataforma(assunto, remetente, conteudo)) return "nao-e-reserva";
  const recebido = campo(m, ["created_at", "received_at", "date"]) || new Date().toISOString();
  await guardarEmail({ msgId, recebidoEm: recebido, assunto, conteudo, remetente });
  return "guardada";
}

/** Código para a tarefa agendada ler as reservas já certificadas (categoria no Outlook). */
export async function codigoTratados() {
  await garantirTabelas();
  let c = await lerConfig("emails_codigo");
  if (!c) {
    c = randomBytes(18).toString("hex");
    await gravarConfig("emails_codigo", c);
  }
  return c;
}

/**
 * Vai à caixa do Mailtrap buscar as mensagens que o site ainda não tem (pedido do Bruno,
 * 10/12/2026: "cada vez que faço login ele vai ao email"). Complementa o aviso automático
 * (webhook): se este falhar, a reserva aparece na mesma ao abrir a gestão. No máximo de
 * `minutos` em `minutos`.
 */
export async function verificarMailtrap(minutos = 2) {
  try {
    await garantirTabelas();
    const [token, inbox, tentativa] = await Promise.all(["mailtrap_token", "mailtrap_inbox", "mailtrap_tentativa"].map(lerConfig));
    if (!token || !inbox) return null;
    if (tentativa && Date.now() - Date.parse(tentativa) < minutos * 60_000) return null;
    await gravarConfig("mailtrap_tentativa", new Date().toISOString());
    const r = await api(`/inbound/inboxes/${inbox}/messages`, token);
    if (!r.ok) throw new Error(`Mailtrap HTTP ${r.status} ao listar as mensagens`);
    const msgs = lista(r.j).length ? lista(r.j) : lista((r.j as Record<string, unknown>).messages);
    let novos = 0;
    for (const m of msgs.slice(0, 30)) {
      const id = m.id ?? m.message_id;
      if (id == null) continue;
      const [ja] = await sql()`select 1 from emails_reservas where msg_id = ${`mailtrap:${id}`}`;
      if (ja) continue;
      // mensagens que não são reservas também ficam registadas como vistas, para não as ler sempre
      const res = await receberMensagem(String(inbox), String(id), campo(m, ["from"]));
      if (res === "guardada") novos++;
      else if (res === "nao-e-reserva") await marcarVista(String(id));
    }
    return { novos };
  } catch (e) {
    console.error("[mailtrap] verificar", e);
    await gravarConfig("mailtrap_erro", `${new Date().toISOString()} · ${(e as Error).message}`).catch(() => {});
    return null;
  }
}

/** Mensagem do Mailtrap que não é reserva: fica marcada para não se voltar a ler. */
async function marcarVista(id: string) {
  await sql()`
    insert into emails_reservas (msg_id, dados, estado) values (${`mailtrap:${id}`}, ${sql().json({} as never)}, 'ignorado')
    on conflict (msg_id) do nothing`;
}
