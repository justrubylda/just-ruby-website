"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { configurarMailtrap, desligarMailtrap, guardarSegredoMailtrap } from "./lib/entradaEmail";
import { redirect } from "next/navigation";
import { exigirSessao } from "./lib/acesso";
import { sql } from "./lib/db";
import { desligarOutlook, guardarEmailColado, lerEmailsOutlook, listarEmailsPendentes, marcarEmail, mudarEstadoPedido, apagarPedido } from "./lib/emailsReservas";

/** Email do Airbnb copiado e colado no site: guarda-o e abre o formulário já preenchido. */
export async function colarEmailReservaAcao(_: string | null, f: FormData): Promise<string | null> {
  await exigirSessao();
  const texto = String(f.get("email") ?? "").trim();
  if (texto.length < 80) return "Cole o email completo da reserva (assunto e texto todo).";
  if (!/check-?in|chegada|arrival|entrada|llegada|arriv[ée]e/i.test(texto))
    return "Não encontrei datas de entrada: não parece um email de reserva.";
  const id = await guardarEmailColado(texto);
  const p = (await listarEmailsPendentes()).find((e) => e.id === id);
  revalidatePath("/gestao/reservas", "layout");
  if (p?.existente) redirect(`/gestao/reservas/${p.existente.id}?email=${id}`);
  redirect(`/gestao/reservas/nova?email=${id}`);
}

export async function ignorarEmailAcao(f: FormData) {
  await exigirSessao();
  const id = Number(f.get("id"));
  if (id) await marcarEmail(id, "ignorado");
  revalidatePath("/gestao/reservas", "layout");
  redirect("/gestao/reservas/nova?vazio=1");
}

/** Pedido do site que não vai dar reserva: arquiva-o (deixa de aparecer em "Reservas novas"). */
export async function arquivarPedidoAcao(f: FormData) {
  await exigirSessao();
  const id = Number(f.get("id"));
  if (id) await mudarEstadoPedido(id, "arquivado");
  revalidatePath("/gestao", "layout");
  redirect("/gestao/reservas/nova?vazio=1");
}

/** Apaga de vez um pedido do site e as cópias dele (pedido do Bruno, 18/12/2026). */
export async function apagarPedidoAcao(f: FormData) {
  await exigirSessao();
  const id = Number(f.get("id"));
  if (id) await apagarPedido(id);
  revalidatePath("/gestao", "layout");
  if (f.get("voltar") === "pedidos") redirect("/gestao/pedidos");
  redirect("/gestao/reservas/nova?vazio=1");
}

export async function verificarEmailAgoraAcao() {
  await exigirSessao();
  await lerEmailsOutlook();
  revalidatePath("/gestao/reservas", "layout");
}

export async function desligarOutlookAcao() {
  await exigirSessao();
  await desligarOutlook();
  revalidatePath("/gestao/reservas", "layout");
}

// ---------- receção por reencaminhamento (Mailtrap) ----------

async function urlEntrada() {
  // o aviso do Mailtrap vai sempre para a produção (a base de dados é a mesma)
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (prod) return `https://${prod}/api/gestao/email-entrada`;
  const h = await headers();
  return `https://${h.get("x-forwarded-host") ?? h.get("host")}/api/gestao/email-entrada`;
}

export async function configurarMailtrapAcao(_: string | null, f: FormData): Promise<string | null> {
  await exigirSessao();
  const token = String(f.get("token") ?? "").trim();
  if (token.length < 16) return "Cole a chave (API token) do Mailtrap.";
  try {
    const r = await configurarMailtrap(token, await urlEntrada());
    revalidatePath("/gestao/reservas", "layout");
    return r.erro ?? null;
  } catch (e) {
    console.error("[mailtrap] configurar", e);
    return `Erro ao ligar ao Mailtrap: ${(e as Error).message}`;
  }
}

export async function segredoMailtrapAcao(_: string | null, f: FormData): Promise<string | null> {
  await exigirSessao();
  const s = String(f.get("segredo") ?? "").trim();
  if (s.length < 8) return "Cole o signing secret do webhook.";
  await guardarSegredoMailtrap(s);
  revalidatePath("/gestao/reservas", "layout");
  return null;
}

export async function desligarMailtrapAcao() {
  await exigirSessao();
  await desligarMailtrap();
  revalidatePath("/gestao/reservas", "layout");
}
