"use server";

import { validarCheckin } from "@/app/components/estadia/comum";
import { gravarCheckin, reservaDoToken } from "@/app/gestao/lib/estadia";
import { getGuia } from "@/app/guias";
import { slugDoAl } from "@/app/gestao/lib/calendario";

export type RespostaCheckin = { ok: true } | { ok: false; faltam?: string[]; erro?: "link" | "feito" | "servidor" };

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
