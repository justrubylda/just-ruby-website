"use server";

import { reporDocumentos, validarCheckin } from "@/app/components/estadia/comum";
import { atualizarCheckin, gravarCheckin, hojeLisboa, obterCheckin, reservaDoToken } from "@/app/gestao/lib/estadia";
import { getGuia } from "@/app/guias";
import { slugDoAl } from "@/app/gestao/lib/calendario";

export type RespostaCheckin = { ok: true } | { ok: false; faltam?: string[]; erro?: "link" | "feito" | "terminou" | "servidor" };

/** Check-in online enviado pelo hóspede a partir da página da estadia. */
export async function enviarCheckin(token: string, entrada: unknown): Promise<RespostaCheckin> {
  try {
    const r = await reservaDoToken(String(token));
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
    const r = await reservaDoToken(String(token));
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
