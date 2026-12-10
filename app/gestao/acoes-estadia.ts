"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirSessao } from "./lib/acesso";
import { apagarCheckin, marcarSiba } from "./lib/estadia";

const voltarPara = (f: FormData) => {
  const v = String(f.get("voltar") ?? "");
  return v.startsWith("/gestao") ? v : "/gestao/checkins";
};

/** Marca (ou desmarca) que os boletins SIBA desta reserva já foram comunicados. */
export async function marcarSibaAcao(f: FormData) {
  await exigirSessao();
  const id = Number(f.get("reserva"));
  if (id) await marcarSiba(id, f.get("feito") === "1");
  revalidatePath("/gestao", "layout");
  redirect(voltarPara(f));
}

/** Apaga o check-in recebido (o hóspede pode voltar a preenchê-lo na página da estadia). */
export async function apagarCheckinAcao(f: FormData) {
  await exigirSessao();
  const id = Number(f.get("reserva"));
  if (id) await apagarCheckin(id);
  revalidatePath("/gestao", "layout");
  redirect(voltarPara(f));
}
