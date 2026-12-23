import Link from "next/link";
import { eur, type GrupoNaoFaturado, type NaoFaturadas as Dados } from "../lib/calculos";
import { cartao } from "./ui";

const GRUPOS: { g: GrupoNaoFaturado; titulo: string; texto: string; estados: string[] }[] = [
  { g: "Por faturar", titulo: "Ainda por faturar", texto: "entram nos totais quando tiverem fatura no CentralGest", estados: ["Por faturar", "Futura"] },
  { g: "Direto", titulo: "Direto (sem fatura)", texto: "nunca entram nos totais", estados: ["Sem fatura"] },
];

/** Reservas sem fatura no CentralGest: só para noção, fora de todos os totais. */
export default function NaoFaturadas({ dados, ano, al }: { dados: Dados; ano: number | string; al?: string }) {
  const link = (estados: string[]) =>
    `/gestao/reservas?${new URLSearchParams([
      ["ano", String(ano)],
      ...(al && al !== "Todos" ? [["al", al]] : []),
      ...estados.map((e) => ["estado", e]),
    ])}`;
  return (
    <section className={`${cartao} border-dashed border-black/25 bg-pedra/30`}>
      <h2 className="font-display text-xl">Não faturadas em {ano} (só para noção)</h2>
      <p className="mt-1 text-xs text-cinza">
        Reservas sem fatura no CentralGest. Não contam em nenhum total da empresa nem no lucro.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {GRUPOS.map(({ g, titulo, texto, estados }) => (
          <Link key={g} href={link(estados)} className="block rounded-md border border-black/10 bg-white p-3 hover:border-ouro">
            <div className="text-xs font-semibold uppercase tracking-wide text-cinza">{titulo}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-cinza">{eur(dados[g].total)}</div>
            <div className="text-xs text-cinza">
              {dados[g].reservas} {dados[g].reservas === 1 ? "reserva" : "reservas"} · {dados[g].noites} noites · {texto}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
