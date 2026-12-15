"use server";

import { cookies } from "next/headers";
import { reporDocumentos, validarCheckin } from "@/app/components/estadia/comum";
import {
  COOKIE_COFRE,
  atualizarCheckin,
  cofrePeloAnfitriao,
  documentoCerto,
  gravarCheckin,
  hojeLisboa,
  obterCheckin,
  reservaDoToken,
  valorCookieCofre,
} from "@/app/gestao/lib/estadia";
import { acessoBloqueado, limparFalhasAcesso, registarFalhaAcesso } from "@/app/gestao/lib/limite-acesso";
import { getGuia } from "@/app/guias";
import { slugDoAl } from "@/app/gestao/lib/calendario";

export type RespostaCheckin = { ok: true } | { ok: false; faltam?: string[]; erro?: "link" | "feito" | "terminou" | "servidor" };

/** Reserva do link, com limite de tentativas (8 em 15 min por visitante) contra quem tenta adivinhar códigos. */
async function reservaComLimite(token: string) {
  if (await acessoBloqueado("estadia")) return null;
  const r = await reservaDoToken(String(token));
  if (!r) await registarFalhaAcesso("estadia");
  return r;
}

/** Check-in online enviado pelo hóspede a partir da página da estadia. */
export async function enviarCheckin(token: string, entrada: unknown): Promise<RespostaCheckin> {
  try {
    const r = await reservaComLimite(token);
    if (!r?.al) return { ok: false, erro: "link" };
    const slug = slugDoAl(r.al);
    const max = Math.max(1, (slug && getGuia(slug)?.hospedesMax) || 8);
    const v = validarCheckin(entrada, max);
    if ("faltam" in v) return { ok: false, faltam: v.faltam };
    const gravou = await gravarCheckin(r.id, v.dados);
    return gravou ? { ok: true } : { ok: false, erro: "feito" };
  } catch (e) {
    console.error("[estadia] check-in não gravado", e);
    return { ok: false, erro: "servidor" };
  }
}

/** O hóspede revê e corrige o check-in no mesmo link (até ao dia da saída). */
export async function guardarCheckin(token: string, entrada: unknown): Promise<RespostaCheckin> {
  try {
    const r = await reservaComLimite(token);
    if (!r?.al) return { ok: false, erro: "link" };
    if (r.checkout && hojeLisboa() > r.checkout) return { ok: false, erro: "terminou" };
    const atual = await obterCheckin(r.id);
    if (!atual) return enviarCheckin(token, entrada);
    const slug = slugDoAl(r.al);
    const max = Math.max(1, (slug && getGuia(slug)?.hospedesMax) || 8);
    const v = validarCheckin(reporDocumentos(entrada, atual.hospedes ?? []), max);
    if ("faltam" in v) return { ok: false, faltam: v.faltam };
    return (await atualizarCheckin(r.id, v.dados)) ? { ok: true } : { ok: false, erro: "servidor" };
  } catch (e) {
    console.error("[estadia] check-in não atualizado", e);
    return { ok: false, erro: "servidor" };
  }
}

export type RespostaCofre = { ok: true } | { ok: false; erro: "documento" | "bloqueado" | "link" | "servidor" };

/** Mostra o código do cofre a quem escrever o n.º do documento de um dos hóspedes do check-in. */
export async function verCofre(token: string, documento: string): Promise<RespostaCofre> {
  try {
    if (await acessoBloqueado("cofre")) return { ok: false, erro: "bloqueado" };
    const r = await reservaComLimite(token);
    if (!r?.checkin || !r.checkout) return { ok: false, erro: "link" };
    const hoje = hojeLisboa();
    if (hoje < r.checkin || hoje > r.checkout) return { ok: false, erro: "link" };
    if (cofrePeloAnfitriao(r)) return { ok: false, erro: "link" };
    const c = await obterCheckin(r.id);
    if (!c || !documentoCerto(String(documento ?? "").slice(0, 60), c.hospedes ?? [])) {
      await registarFalhaAcesso("cofre");
      return { ok: false, erro: "documento" };
    }
    await limparFalhasAcesso("cofre");
    const fim = new Date(`${r.checkout}T23:59:59Z`);
    (await cookies()).set(COOKIE_COFRE, valorCookieCofre(r.id), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/estadia",
      expires: fim,
    });
    return { ok: true };
  } catch (e) {
    console.error("[estadia] cofre", e);
    return { ok: false, erro: "servidor" };
  }
}
