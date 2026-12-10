"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirSessao } from "./lib/acesso";
import { sql } from "./lib/db";
import { desligarOutlook, guardarEmailColado, lerEmailsOutlook, listarEmailsPendentes, marcarEmail } from "./lib/emailsReservas";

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
  if (id) await sql()`update pedidos set estado = 'arquivado' where id = ${id}`;
  revalidatePath("/gestao", "layout");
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
