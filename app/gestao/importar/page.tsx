import Link from "next/link";
import { importarMapasAcao } from "../acoes-deslocacoes";
import { exigirSessao } from "../lib/acesso";
import { hojeISO } from "../lib/calculos";
import { temBaseDados } from "../lib/db";
import { listarAlojamentos } from "../lib/reservas";
import BotaoSincronizar from "../componentes/BotaoSincronizar";
import FormContas from "../componentes/FormContas";
import FormImportar from "../componentes/FormImportar";
import { SemBaseDados, Titulo, botao, botaoSec, cartao } from "../componentes/ui";

export const maxDuration = 60;

// Página única para carregar e descarregar ficheiros (pedido do Bruno, 15/12/2026):
// tudo o que se importa (banco, faturas, reservas, deslocações) e tudo o que se exporta
// (Excel para o contabilista) num só sítio. As páginas de cada área mantêm os seus botões.

export default async function ImportarExportar({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  const esteAno = Number(hojeISO().slice(0, 4));
  const ano = /^\d{4}$/.test(sp.ano ?? "") ? sp.ano! : String(esteAno);
  const anos = Array.from({ length: esteAno - 2019 }, (_, i) => String(esteAno - i));
  const als = (await listarAlojamentos()).map((a) => a.nome);

  const exportacoes = [
    { t: "Reservas", d: "Todas as reservas do ano, com valores, comissões e faturas.", href: `/gestao/exportar?ano=${ano}` },
    { t: "Despesas", d: "Faturas de despesa do ano, com IVA dedutível e quem pagou.", href: `/gestao/exportar/contas?tipo=despesas&ano=${ano}` },
    { t: "Banco", d: "Movimentos do Millennium do ano, com a fatura ou a reserva ligada.", href: `/gestao/exportar/contas?tipo=banco&ano=${ano}` },
    { t: "Deslocações", d: "Km e ajudas de custo dos dois sócios-gerentes no ano.", href: `/gestao/exportar/deslocacoes?ano=${ano}` },
  ];

  return (
    <div className="space-y-6">
      <Titulo sub="Tudo o que se carrega e se descarrega, num só sítio. Pode repetir-se qualquer importação: nada é duplicado.">
        Importar e exportar
      </Titulo>

      <nav className="flex flex-wrap gap-2 text-sm">
        {[
          ["#banco", "Extrato do banco"],
          ["#faturas", "Faturas de despesa"],
          ["#reservas", "Reservas"],
          ["#deslocacoes", "Deslocações"],
          ["#exportar", "Exportar"],
        ].map(([h, t]) => (
          <a key={h} href={h} className={botaoSec}>
            {t}
          </a>
        ))}
      </nav>

      <h2 className="font-display text-2xl">Importar</h2>

      <section className={cartao}>
        <h3 id="banco" className="font-display text-xl">Extrato do banco (Millennium)</h3>
        <p className="mt-1 text-sm text-cinza">
          No Millennium (Empresas): Contas → Movimentos → escolher as datas → exportar em <b>PDF ou Excel</b>, e carregar aqui tal como
          sai. O site classifica cada movimento pelas regras e liga as saídas às faturas e as entradas às reservas, quando não há dúvida.
          Os movimentos ficam em <Link href="/gestao/banco" className="underline">Banco</Link>.
        </p>
        <div className="mt-3">
          <FormContas
            rotuloFicheiro="Extrato (.pdf, .xlsx ou .csv) ou a folha de acerto"
            dicaColar={"Data\tDescrição\tMontante\tSaldo\n02/10/2026\tCOMPRA 1234 PINGO DOCE TOMAR\t-42,10\t3.210,55"}
          />
        </div>
      </section>

      <section className={cartao}>
        <h3 id="faturas" className="font-display text-xl">Faturas de despesa (e-Fatura)</h3>
        <p className="mt-1 text-sm text-cinza">
          No e-Fatura (Adquirente → Consultar faturas): filtrar o período, exportar e carregar o ficheiro aqui. Também serve a folha de
          acerto ou qualquer lista com as colunas Fornecedor e Total. Para uma fatura solta (PDF ou foto), use “Tirar foto / ficheiro” em{" "}
          <Link href="/gestao/despesas" className="underline">Despesas</Link>.
        </p>
        <div className="mt-3">
          <FormContas
            rotuloFicheiro="Ficheiro do e-Fatura (.csv) ou lista de faturas (.xlsx)"
            dicaColar={"Data\tFornecedor\tNIF fornecedor\tNº documento\tTotal\tIVA\n15/08/2026\tPingo Doce\t500829993\tFS 1/123\t42,10\t3,20"}
          />
        </div>
      </section>

      <section className={cartao}>
        <h3 id="reservas" className="font-display text-xl">Reservas</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-cinza">
          <li>
            <b>Airbnb</b>: Menu → Ganhos → Histórico de transações → escolher as datas → “Obter relatório” → CSV.
          </li>
          <li>
            <b>Booking</b>: Extranet → Reservas → escolher o período → Descarregar (escolha a casa abaixo se o ficheiro for de uma só).
          </li>
          <li>
            <b>Booking, pagamentos</b>: Extranet → Finanças → Pagamentos → Descarregar (CSV “Payout_from_…”). Carregue antes o extrato do
            banco, para ligar cada transferência.
          </li>
          <li>
            <b>Faturacao_JustRuby.xlsx</b>: o histórico de 2020 a 2026 (só uma vez).
          </li>
        </ul>
        <div className="mt-3">
          <FormImportar als={als} />
        </div>
        <div className="mt-4 border-t border-black/5 pt-3 text-sm text-cinza">
          <p>
            As reservas novas do Airbnb e do Booking entram sozinhas pelos calendários (iCal), todas as manhãs e ao abrir o painel. O
            iCal só traz as datas: o nome e o valor completam-se com os ficheiros acima.
          </p>
          <div className="mt-2">
            <BotaoSincronizar />
          </div>
        </div>
      </section>

      <section className={cartao}>
        <h3 id="deslocacoes" className="font-display text-xl">Mapas de deslocações</h3>
        <p className="mt-1 text-sm text-cinza">
          O ficheiro Mapa_Deslocacoes_JUST_RUBY (uma folha por mês e por pessoa, ex.: “Jul Bruno”) ou o Excel descarregado do site. No
          fim abre a página <Link href="/gestao/deslocacoes" className="underline">Deslocações</Link>.
        </p>
        <form action={importarMapasAcao} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="mes" value={hojeISO().slice(0, 7)} />
          <input type="file" name="ficheiro" accept=".xlsx" className="text-sm" />
          <button className={botao}>Importar</button>
        </form>
      </section>

      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <h2 id="exportar" className="font-display text-2xl">
          Exportar (Excel)
        </h2>
        <form className="flex items-center gap-2 text-sm">
          <label htmlFor="ano" className="text-cinza">
            Ano
          </label>
          <select id="ano" name="ano" defaultValue={ano} className="rounded-md border border-black/15 bg-white px-2 py-1.5">
            {anos.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <button className={botaoSec}>Mudar</button>
        </form>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {exportacoes.map((x) => (
          <a key={x.t} href={x.href} className={`${cartao} block hover:border-ouro`}>
            <div className="font-semibold">
              {x.t} {ano} <span className="text-cinza">↓</span>
            </div>
            <div className="mt-1 text-sm text-cinza">{x.d}</div>
          </a>
        ))}
      </div>
      <p className="text-sm text-cinza">
        Para descarregar só uma parte (um mês, uma casa, um filtro), use o botão “Descarregar Excel” na página de cada área.
      </p>
    </div>
  );
}
