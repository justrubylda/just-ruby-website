"use server";

import { del } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { exigirSessao } from "./lib/acesso";
import { garantirTabelas, sql } from "./lib/db";
import { todasAsCasas as casas } from "@/app/site";

// Ações da página Fotos (/gestao/fotos). Cada alteração regenera o site inteiro (4 línguas).

const casaValida = (c: string) => casas.some((x) => x.slug === c);

function publicar() {
  revalidatePath("/", "layout");
}

/** Regista as fotos acabadas de carregar para o Blob (fotos-site/<casa>/...), no fim da lista. */
export async function registarFotosAcao(casa: string, caminhos: string[], legenda: string) {
  await exigirSessao();
  if (!casaValida(casa)) throw new Error("Casa inválida.");
  await garantirTabelas();
  const db = sql();
  const [{ max }] = await db`select coalesce(max(ordem), -1)::int as max from fotos_casa where casa = ${casa}`;
  let ordem = max + 1;
  for (const c of caminhos) {
    if (!c.startsWith(`fotos-site/${casa}/`)) continue;
    const src = `/${c}`;
    await db`insert into fotos_casa (casa, src, alt, ordem, carregada)
      values (${casa}, ${src}, ${legenda.trim().slice(0, 200)}, ${ordem++}, true)
      on conflict (casa, src) do nothing`;
  }
  publicar();
}

export async function alternarFotoAcao(id: number, campo: "visivel" | "cartao") {
  await exigirSessao();
  const db = sql();
  if (campo === "visivel") await db`update fotos_casa set visivel = not visivel where id = ${id}`;
  else await db`update fotos_casa set cartao = not cartao where id = ${id}`;
  publicar();
}

/** Move a foto: "cima"/"baixo" uma posição, ou "capa" para o primeiro lugar. */
export async function moverFotoAcao(id: number, para: "cima" | "baixo" | "capa") {
  await exigirSessao();
  const db = sql();
  const [foto] = await db`select casa from fotos_casa where id = ${id}`;
  if (!foto) return;
  const lista = (await db`select id from fotos_casa where casa = ${foto.casa} order by ordem, id`).map((r) => r.id as number);
  const i = lista.indexOf(id);
  lista.splice(i, 1);
  const j = para === "capa" ? 0 : para === "cima" ? Math.max(0, i - 1) : Math.min(lista.length, i + 1);
  lista.splice(j, 0, id);
  for (const [n, fid] of lista.entries()) await db`update fotos_casa set ordem = ${n} where id = ${fid}`;
  if (para === "capa") await db`update fotos_casa set visivel = true where id = ${id}`;
  publicar();
}

export async function legendaFotoAcao(fd: FormData) {
  await exigirSessao();
  const id = Number(fd.get("id"));
  const t = (k: string) => String(fd.get(k) ?? "").trim().slice(0, 200);
  await sql()`update fotos_casa set alt = ${t("alt")}, en = ${t("en")}, es = ${t("es")}, fr = ${t("fr")} where id = ${id}`;
  publicar();
}

/** Apaga uma foto carregada (e o ficheiro no Blob). As fotos fixas do site só se escondem. */
export async function apagarFotoAcao(id: number) {
  await exigirSessao();
  const db = sql();
  const [f] = await db`select src, carregada from fotos_casa where id = ${id}`;
  if (!f) return;
  if (!f.carregada) throw new Error("As fotos originais do site não se apagam: use Esconder.");
  await db`delete from fotos_casa where id = ${id}`;
  try {
    await del(String(f.src).slice(1));
  } catch (e) {
    console.error("[fotos] não consegui apagar o ficheiro do Blob", e);
  }
  publicar();
}

/** Grava a ordem nova (lista de ids pela ordem em que ficaram depois de arrastar). */
export async function ordenarFotosAcao(casa: string, ids: number[]) {
  await exigirSessao();
  if (!casaValida(casa)) throw new Error("Casa inválida.");
  const db = sql();
  for (const [n, id] of ids.entries()) await db`update fotos_casa set ordem = ${n} where id = ${id} and casa = ${casa}`;
  publicar();
}
