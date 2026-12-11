import { exigirSessao } from "../lib/acesso";
import { garantirTabelas, sql, temBaseDados } from "../lib/db";
import { SelectAuto } from "../componentes/Filtros";
import { SemBaseDados, Titulo, cartao } from "../componentes/ui";
import { casas } from "@/app/site";
import { linguas, paginas, rota, rotaCasa, nomeLingua } from "@/app/i18n";

// Visitas ao site público, contadas pelo próprio site (app/api/visita), sem cookies e sem IP.
// "Pessoas" = visitantes diferentes em cada dia (a mesma pessoa em dois dias conta duas vezes).

const PERIODOS = [
  { valor: "1", texto: "Hoje" },
  { valor: "7", texto: "Últimos 7 dias" },
  { valor: "30", texto: "Últimos 30 dias" },
  { valor: "90", texto: "Últimos 3 meses" },
  { valor: "365", texto: "Último ano" },
];

const NOMES_PAGINAS: Record<string, string> = {
  inicio: "Página inicial",
  alojamentos: "Alojamentos",
  zona: "A zona",
  tabuleiros: "Festa dos Tabuleiros",
  castelo: "Castelo do Bode",
  cnema: "CNEMA Santarém",
  sobre: "Sobre nós",
  galeria: "Galeria",
  contactos: "Contactos",
  privacidade: "Privacidade",
};

function nomePagina(caminho: string) {
  for (const l of linguas) {
    for (const c of casas) if (caminho === rotaCasa(l, c.slug)) return { nome: c.nome, lingua: l };
    for (const p of paginas) if (caminho === rota(l, p)) return { nome: NOMES_PAGINAS[p] ?? p, lingua: l };
  }
  return { nome: caminho, lingua: null };
}

const nomesPaises = new Intl.DisplayNames(["pt-PT"], { type: "region" });
const nomePais = (c: string | null) => {
  if (!c) return "Desconhecido";
  try {
    return nomesPaises.of(c) ?? c;
  } catch {
    return c;
  }
};

const num = (n: number) => n.toLocaleString("pt-PT");

function Variacao({ agora, antes }: { agora: number; antes: number }) {
  if (!antes) return null;
  const v = Math.round(((agora - antes) / antes) * 100);
  if (v === 0) return <span className="text-xs text-cinza">igual ao período anterior</span>;
  return (
    <span className={`text-xs font-semibold ${v > 0 ? "text-[#1f5f2b]" : "text-[#8a2b1f]"}`}>
      {v > 0 ? "▲" : "▼"} {Math.abs(v)} % vs. período anterior
    </span>
  );
}

function Kpi({ rotulo, valor, ajuda, children }: { rotulo: string; valor: string; ajuda: string; children?: React.ReactNode }) {
  return (
    <div className={cartao}>
      <div className="text-xs font-semibold uppercase tracking-wide text-cinza">{rotulo}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{valor}</div>
      <div className="mt-1 min-h-4">{children}</div>
      <div className="mt-1 text-xs text-cinza">{ajuda}</div>
    </div>
  );
}

function Lista({ titulo, linhas, vazio }: { titulo: string; linhas: { nome: string; n: number; extra?: string }[]; vazio: string }) {
  const max = Math.max(1, ...linhas.map((l) => l.n));
  return (
    <section className={cartao}>
      <h2 className="font-display text-xl">{titulo}</h2>
      {linhas.length === 0 ? (
        <p className="mt-3 text-sm text-cinza">{vazio}</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {linhas.map((l) => (
            <li key={l.nome + (l.extra ?? "")}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate">
                  {l.nome}
                  {l.extra && <span className="ml-1.5 text-xs text-cinza">{l.extra}</span>}
                </span>
                <span className="font-semibold tabular-nums">{num(l.n)}</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-[#ecebe8]">
                <div className="h-2 rounded-full bg-ouro" style={{ width: `${Math.max(3, (l.n / max) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Linha = { nome: string | null; n: number };

export default async function Visitas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  await garantirTabelas();
  const sp = await searchParams;
  const dias = PERIODOS.some((p) => p.valor === sp.periodo) ? Number(sp.periodo) : 30;
  const db = sql();

  // Início do período em dias de Lisboa ("Hoje" = desde a meia-noite).
  const inicio = () => db`(date_trunc('day', now() at time zone 'Europe/Lisbon') - make_interval(days => ${dias - 1})) at time zone 'Europe/Lisbon'`;
  const inicioAnterior = () => db`(date_trunc('day', now() at time zone 'Europe/Lisbon') - make_interval(days => ${2 * dias - 1})) at time zone 'Europe/Lisbon'`;
  const pessoas = () => db`count(distinct (visitante, (em at time zone 'Europe/Lisbon')::date))::int`;
  const porMes = dias > 90;

  const [[totais], [anteriores], [ped], [pedAnt], serie, paginasVistas, origens, paises, aparelhos, linguasVistas, [primeira]] =
    await Promise.all([
      db`select ${pessoas()} as pessoas, count(*)::int as vistas from visitas where em >= ${inicio()}`,
      db`select ${pessoas()} as pessoas, count(*)::int as vistas from visitas where em >= ${inicioAnterior()} and em < ${inicio()}`,
      db`select count(*)::int as n from pedidos where criado_em >= ${inicio()}`,
      db`select count(*)::int as n from pedidos where criado_em >= ${inicioAnterior()} and criado_em < ${inicio()}`,
      porMes
        ? db`select to_char(date_trunc('month', em at time zone 'Europe/Lisbon'), 'YYYY-MM') as dia, ${pessoas()} as n
             from visitas where em >= ${inicio()} group by 1 order by 1`
        : db`select to_char((em at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD') as dia, ${pessoas()} as n
             from visitas where em >= ${inicio()} group by 1 order by 1`,
      db`select caminho as nome, ${pessoas()} as n from visitas where em >= ${inicio()} group by 1 order by 2 desc limit 15`,
      db`select origem as nome, ${pessoas()} as n from visitas where em >= ${inicio()} group by 1 order by 2 desc limit 10`,
      db`select pais as nome, ${pessoas()} as n from visitas where em >= ${inicio()} group by 1 order by 2 desc limit 10`,
      db`select aparelho as nome, ${pessoas()} as n from visitas where em >= ${inicio()} group by 1 order by 2 desc`,
      db`select lingua as nome, ${pessoas()} as n from visitas where em >= ${inicio()} group by 1 order by 2 desc`,
      db`select min(em) as em from visitas`,
    ]);

  // Série completa (dias ou meses sem visitas aparecem a zero).
  const mapa = new Map((serie as unknown as { dia: string; n: number }[]).map((s) => [s.dia, s.n]));
  const pontos: { chave: string; rotulo: string; n: number }[] = [];
  const hoje = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Lisbon" }));
  if (porMes) {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      pontos.push({ chave, rotulo: d.toLocaleDateString("pt-PT", { month: "short" }), n: mapa.get(chave) ?? 0 });
    }
  } else {
    for (let i = dias - 1; i >= 0; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - i);
      const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      pontos.push({ chave, rotulo: d.toLocaleDateString("pt-PT", { day: "numeric", month: "short" }), n: mapa.get(chave) ?? 0 });
    }
  }
  const maxSerie = Math.max(1, ...pontos.map((p) => p.n));

  // Pessoas que viram a página de cada casa (em qualquer língua).
  const porCaminho = new Map((paginasVistas as unknown as Linha[]).map((p) => [p.nome ?? "", p.n]));
  const casasVistas = casas.map((c) => ({
    nome: c.nome,
    n: linguas.reduce((s, l) => s + (porCaminho.get(rotaCasa(l, c.slug)) ?? 0), 0),
  }));

  const conversao = totais.pessoas ? (ped.n / totais.pessoas) * 100 : 0;
  const semDados = !primeira?.em;

  return (
    <div className="space-y-5">
      <Titulo sub="Quantas pessoas visitam o site, o que veem e de onde vêm. Contagem anónima, sem cookies.">Visitas ao site</Titulo>

      <form className="max-w-xs">
        <SelectAuto name="periodo" rotulo="Período" value={String(dias)} opcoes={PERIODOS} />
      </form>

      {semDados && (
        <div className={`${cartao} border-ouro`}>
          <p className="text-sm">
            Ainda não há visitas registadas. A contagem começa assim que esta página estiver em produção (justruby.pt); a
            pré-visualização não conta, para não misturar testes. Para ver como o site aparece no Google (pesquisas e cliques),
            continua a valer o{" "}
            <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer" className="font-semibold underline">
              Google Search Console
            </a>
            .
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi rotulo="Pessoas" valor={num(totais.pessoas)} ajuda="Visitantes diferentes em cada dia.">
          <Variacao agora={totais.pessoas} antes={anteriores.pessoas} />
        </Kpi>
        <Kpi rotulo="Páginas vistas" valor={num(totais.vistas)} ajuda="Total de páginas abertas.">
          <Variacao agora={totais.vistas} antes={anteriores.vistas} />
        </Kpi>
        <Kpi rotulo="Pedidos de disponibilidade" valor={num(ped.n)} ajuda="Feitos no formulário do site.">
          <Variacao agora={ped.n} antes={pedAnt.n} />
        </Kpi>
        <Kpi
          rotulo="Pessoas que pediram"
          valor={totais.pessoas ? `${conversao.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} %` : "—"}
          ajuda="Pedidos por cada 100 pessoas que visitaram."
        />
      </div>

      <section className={cartao}>
        <h2 className="font-display text-xl">Pessoas por {porMes ? "mês" : "dia"}</h2>
        <div className="mt-4 flex h-44 items-end gap-[2px]" role="img" aria-label={`Pessoas por ${porMes ? "mês" : "dia"}`}>
          {pontos.map((p) => (
            <div key={p.chave} className="group relative flex h-full flex-1 flex-col justify-end" title={`${p.rotulo}: ${p.n}`}>
              <div
                className={`rounded-t-sm ${p.n ? "bg-ouro group-hover:bg-preto" : "bg-[#ecebe8]"}`}
                style={{ height: `${p.n ? Math.max(4, (p.n / maxSerie) * 100) : 2}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-cinza">
          <span>{pontos[0]?.rotulo}</span>
          <span>máx. {num(maxSerie)} por {porMes ? "mês" : "dia"}</span>
          <span>{pontos[pontos.length - 1]?.rotulo}</span>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        {casasVistas.map((c) => (
          <div key={c.nome} className={cartao}>
            <div className="text-xs font-semibold uppercase tracking-wide text-cinza">Viram a página da casa</div>
            <div className="mt-1 font-display text-xl">{c.nome}</div>
            <div className="mt-1 text-3xl font-semibold tabular-nums">{num(c.n)}</div>
            <div className="text-xs text-cinza">pessoas, nas 4 línguas</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Lista
          titulo="Páginas mais vistas"
          vazio="Sem visitas neste período."
          linhas={(paginasVistas as unknown as Linha[]).map((p) => {
            const { nome, lingua } = nomePagina(p.nome ?? "");
            return { nome, n: p.n, extra: lingua && lingua !== "pt" ? lingua.toUpperCase() : undefined };
          })}
        />
        <Lista
          titulo="De onde vêm"
          vazio="Sem visitas neste período."
          linhas={(origens as unknown as Linha[]).map((o) => ({ nome: o.nome ?? "Direto", n: o.n }))}
        />
        <Lista
          titulo="Países"
          vazio="Sem visitas neste período."
          linhas={(paises as unknown as Linha[]).map((p) => ({ nome: nomePais(p.nome), n: p.n }))}
        />
        <div className="space-y-5">
          <Lista
            titulo="Aparelho"
            vazio="Sem visitas neste período."
            linhas={(aparelhos as unknown as Linha[]).map((a) => ({ nome: a.nome ?? "Desconhecido", n: a.n }))}
          />
          <Lista
            titulo="Língua do site"
            vazio="Sem visitas neste período."
            linhas={(linguasVistas as unknown as Linha[]).map((l) => ({
              nome: nomeLingua[(l.nome ?? "pt") as keyof typeof nomeLingua] ?? l.nome ?? "pt",
              n: l.n,
            }))}
          />
        </div>
      </div>

      <p className="text-xs text-cinza">
        &quot;Direto&quot; = escreveram o endereço, usaram um favorito ou vieram de uma app que não diz de onde. Robôs (Google, Bing,
        pré-visualizações de links) não contam. As visitas da gestão e das páginas dos hóspedes também não.
      </p>
    </div>
  );
}
