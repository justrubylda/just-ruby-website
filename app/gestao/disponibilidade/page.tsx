import Link from "next/link";
import { linksDe } from "@/app/lib/disponibilidade";
import { exigirSessao } from "../lib/acesso";
import { AL_DO_SLUG, importarBloqueiosDasPlataformas, listarBloqueios, ocupadoNoSite, periodosDasPlataformas, type Periodo } from "../lib/calendario";
import { hojeISO } from "../lib/calculos";
import { temBaseDados } from "../lib/db";
import { lerPrecos, precoDaNoite } from "../lib/precos";
import { SemBaseDados, Titulo, cartao } from "../componentes/ui";
import CalendarioGestao from "./CalendarioGestao";

export default async function Disponibilidade({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  // O que foi bloqueado no Airbnb/Booking passa sozinho para o site, como no Calendário.
  try {
    await importarBloqueiosDasPlataformas(linksDe);
  } catch (e) {
    console.error("[disponibilidade] passagem automática falhou", e);
  }
  const hoje = hojeISO();
  const [{ casas, periodos: periodosPrecos }, bloqueiosTodos] = await Promise.all([lerPrecos(), listarBloqueios()]);
  const casasAl = Object.entries(AL_DO_SLUG);

  const porCasa = await Promise.all(
    casasAl.map(async ([slug, al]) => {
      const [plat, site] = await Promise.all([periodosDasPlataformas(linksDe(slug)), ocupadoNoSite(al)]);
      const periodos: Periodo[] = [
        ...site.map((o) => ({ inicio: o.inicio, fim: o.fim, origem: "site" as const, nota: o.resumo })),
        ...plat.periodos,
      ];
      const casa = casas.find((c) => c.al === al) ?? { al, base: null, fim_semana: null, limpeza: null, noites_min: 2 };
      const precos: Record<string, number> = {};
      for (let i = 0; i < 400; i++) {
        const d = new Date(`${hoje}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + i);
        const iso = d.toISOString().slice(0, 10);
        const p = precoDaNoite(iso, casa, periodosPrecos);
        if (p) precos[iso] = p.preco;
      }
      return {
        slug,
        al,
        periodos,
        precos,
        bloqueiosSite: bloqueiosTodos.filter((b) => b.al === al).map((b) => ({ id: b.id, inicio: b.inicio, fim: b.fim })),
      };
    }),
  );

  const sinal = `${sp.preco ?? ""}-${sp.bloqueado ?? ""}-${sp.desbloqueado ?? ""}`;

  return (
    <div className="space-y-6">
      <Titulo sub="Clique no primeiro dia livre e depois no dia de saída, tal como no calendário de anfitrião do Airbnb: aí marca o preço dessas noites ou bloqueia-as. Um dia bloqueado no site abre logo o botão para desbloquear.">
        Disponibilidade e preços
      </Titulo>

      {sp.preco && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Preço gravado. O site já o mostra.</p>}
      {sp.bloqueado && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Datas bloqueadas.</p>}
      {sp.desbloqueado && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Datas desbloqueadas: voltam a ficar livres.</p>}

      {porCasa.map((c) => (
        <section key={c.slug} className={cartao}>
          <h2 className="mb-3 font-display text-2xl">{c.al}</h2>
          <CalendarioGestao
            key={`${c.slug}-${sinal}`}
            al={c.al}
            hoje={hoje}
            periodos={c.periodos}
            bloqueiosSite={c.bloqueiosSite}
            precos={c.precos}
          />
        </section>
      ))}

      <p className="text-sm text-cinza">
        Para épocas especiais com nome (Natal, agosto…), taxa de limpeza, comissões ou para ver todos os bloqueios e
        épocas de uma vez, use <Link href="/gestao/precos" className="font-semibold underline underline-offset-2">Preços</Link>{" "}
        e <Link href="/gestao/calendario" className="font-semibold underline underline-offset-2">Calendário</Link>.
      </p>
    </div>
  );
}
