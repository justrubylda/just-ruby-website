"use server";

import { cookies } from "next/headers";
import { limparRascunho, reporDocumentos, validarCheckin } from "@/app/components/estadia/comum";
import type { LeituraMrz } from "@/app/components/estadia/mrz";
import { lerDocumento } from "@/app/gestao/lib/ler-documento";
import {
  COOKIE_COFRE,
  atualizarCheckin,
  cofrePeloAnfitriao,
  documentoCerto,
  gravarCheckin,
  gravarRascunho,
  obterRascunho,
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
    // n.º de documento em branco = o que outro hóspede já tinha gravado no rascunho
    const rascunho = await obterRascunho(r.id);
    const v = validarCheckin(reporDocumentos(entrada, rascunho?.hospedes ?? []), max, true);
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

/** Grava o check-in a meio, para os outros hóspedes da reserva completarem no mesmo link. */
export async function guardarRascunho(token: string, entrada: unknown): Promise<RespostaCheckin> {
  try {
    const r = await reservaComLimite(token);
    if (!r?.al) return { ok: false, erro: "link" };
    if (r.checkout && hojeLisboa() > r.checkout) return { ok: false, erro: "terminou" };
    if (await obterCheckin(r.id)) return { ok: false, erro: "feito" };
    const slug = slugDoAl(r.al);
    const max = Math.max(1, (slug && getGuia(slug)?.hospedesMax) || 8);
    const antes = await obterRascunho(r.id);
    await gravarRascunho(r.id, limparRascunho(reporDocumentos(entrada, antes?.hospedes ?? []), max));
    return { ok: true };
  } catch (e) {
    console.error("[estadia] rascunho não gravado", e);
    return { ok: false, erro: "servidor" };
  }
}

export type RespostaDocumento = { ok: true; dados: LeituraMrz } | { ok: false; erro: "ilegivel" | "bloqueado" | "link" | "servidor" };

/**
 * "Digitalizar documento": lê os dados da zona de leitura ótica (MRZ) de uma foto do passaporte
 * ou do cartão. A foto não fica guardada. Limite: 8 leituras em 15 minutos por visitante.
 */
export async function lerDocumentoAcao(token: string, f: FormData): Promise<RespostaDocumento> {
  try {
    if (await acessoBloqueado("documento")) return { ok: false, erro: "bloqueado" };
    const r = await reservaComLimite(token);
    if (!r?.al) return { ok: false, erro: "link" };
    const foto = f.get("foto");
    if (!(foto instanceof File) || !foto.type.startsWith("image/") || foto.size > 6_000_000) return { ok: false, erro: "ilegivel" };
    await registarFalhaAcesso("documento"); // conta cada leitura (o OCR é pesado)
    const dados = await lerDocumento(new Uint8Array(await foto.arrayBuffer()));
    return dados ? { ok: true, dados } : { ok: false, erro: "ilegivel" };
  } catch (e) {
    console.error("[estadia] leitura do documento", e);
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
