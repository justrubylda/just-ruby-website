import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirSessao } from "../../lib/acesso";
import {
  artigoCentralGest,
  calcular,
  dataPT,
  descricaoFatura,
  eur,
  hojeISO,
  numPT,
  precoSemIva,
} from "../../lib/calculos";
import { temBaseDados } from "../../lib/db";
import { listarAlojamentos, obterReserva } from "../../lib/reservas";
import { site } from "../../../site";
import { SemBaseDados, botaoSec, cartao } from "../../componentes/ui";
import Imprimir from "./Imprimir";

// Pré-visualização de como a fatura ficará no CentralGest Cloud (não é gerada lá: é só
// uma réplica, para o Bruno conferir tudo — incluindo as notas da reserva — antes de
// confirmar). O nº de documento só existe depois de emitida no CentralGest.

const PARECE_EMPRESA = /\b(lda|unipessoal|s\.?a\.?|sociedade)\b/i;

export default async function PreVisualizarFatura({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const { id: idTxt } = await params;
  const id = Number(idTxt);
  const [r, als] = await Promise.all([obterReserva(id), listarAlojamentos()]);
  if (!r) return notFound();

  const hoje = hojeISO();
  const c = calcular(r, hoje);
  const art = artigoCentralGest(r.al);
  const desc = descricaoFatura(r, als);
  const preco = precoSemIva(r);
  const nif = (r.nif ?? "").replace(/\s/g, "") || "999999990";
  const nome = r.nif ? r.hospede || "" : r.hospede || "Consumidor Final";
  const serie = PARECE_EMPRESA.test(nome) ? "FT 11.1 (Fatura)" : "FR 2.1 (Fatura-Recibo)";

  return (
    <div className="mx-auto max-w-[800px]">
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/gestao/reservas/${r.id}?voltar=/gestao/faturar`} className={botaoSec}>
          ← Voltar
        </Link>
        <Imprimir />
        <span className="text-sm text-cinza">
          Isto é uma réplica para conferir — o número de documento só fica a saber quando emitir no CentralGest.
        </span>
      </div>

      {/* ---------- Documento (o que vai para o CentralGest) ---------- */}
      <div className="bg-white p-8 text-black shadow-sm print:p-0 print:shadow-none">
        <style>{`@page { size: A4; margin: 15mm; }`}</style>
        <div className="flex items-start justify-between border-b-2 border-black/80 pb-4">
          <div>
            <h1 className="font-display text-2xl">{site.empresa}</h1>
            <p className="text-sm">NIF {site.nif} · Sede em {site.sede}</p>
          </div>
          <div className="text-right text-sm">
            <p className="text-lg font-bold">{serie}</p>
            <p className="text-cinza">Nº: — (atribuído pelo CentralGest)</p>
            <p>Data: {dataPT(hoje)}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-cinza">Cliente</p>
            <p className="font-semibold">{nome || "—"}</p>
            <p>NIF: {nif}</p>
            {r.morada && <p>{r.morada}</p>}
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wide text-cinza">Reserva</p>
            <p>
              {r.al} · {r.plataforma}
            </p>
            <p>
              {dataPT(r.checkin)} → {dataPT(r.checkout)} · {c.noites} noite(s)
            </p>
            {r.cod_reserva && <p>Cód.: {r.cod_reserva}</p>}
          </div>
        </div>

        <table className="mt-6 w-full border-collapse text-sm">
          <thead>
            <tr className="border-y border-black/40 bg-black/5">
              <th className="px-2 py-1.5 text-left font-semibold">Artigo</th>
              <th className="px-2 py-1.5 text-left font-semibold">Descrição</th>
              <th className="px-2 py-1.5 text-right font-semibold">Qtd.</th>
              <th className="px-2 py-1.5 text-right font-semibold">Preço s/ IVA</th>
              <th className="px-2 py-1.5 text-right font-semibold">IVA</th>
              <th className="px-2 py-1.5 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-black/15">
              <td className="px-2 py-2 align-top">
                {art.codigo}
                <br />
                {art.nome}
              </td>
              <td className="px-2 py-2 align-top">{desc || "—"}</td>
              <td className="px-2 py-2 text-right align-top">1</td>
              <td className="px-2 py-2 text-right align-top tabular-nums">{preco == null ? "—" : numPT(preco, 4)}</td>
              <td className="px-2 py-2 text-right align-top tabular-nums">
                {Math.round(r.taxa_iva * 100)} %<br />
                {eur(c.iva)}
              </td>
              <td className="px-2 py-2 text-right align-top font-semibold tabular-nums">{eur(r.total)}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-4 flex justify-end">
          <table className="text-sm">
            <tbody>
              <tr>
                <td className="pr-6 text-right text-cinza">Total s/ IVA</td>
                <td className="text-right tabular-nums">{eur(preco == null ? null : preco)}</td>
              </tr>
              <tr>
                <td className="pr-6 text-right text-cinza">IVA ({Math.round(r.taxa_iva * 100)} %)</td>
                <td className="text-right tabular-nums">{eur(c.iva)}</td>
              </tr>
              <tr className="border-t border-black/40 text-base font-bold">
                <td className="pr-6 pt-1 text-right">Total</td>
                <td className="pt-1 text-right tabular-nums">{eur(r.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ---------- Detalhes de apoio (não entram na fatura) ---------- */}
      <div className={`${cartao} mt-6 print:mt-4 print:border-black/20 print:shadow-none`}>
        <h2 className="font-display text-lg">Detalhes da reserva (não vão para o CentralGest)</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-3">
          <Detalhe rotulo="Hóspedes" valor={r.hospedes} />
          <Detalhe rotulo="Comissão" valor={eur(r.comissao)} />
          <Detalhe rotulo="Recebido" valor={eur(r.recebido)} />
          <Detalhe rotulo="Limpeza" valor={eur(r.limpeza)} />
          <Detalhe rotulo="Origem" valor={r.origem} />
          <Detalhe rotulo="Fonte" valor={r.fonte} />
          <Detalhe rotulo="Estado" valor={c.estado} />
          <Detalhe rotulo="Pronta para faturar" valor={r.pronta_faturar ? "Sim" : "Não"} />
        </dl>
        {r.notas && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-cinza">Notas</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{r.notas}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Detalhe({ rotulo, valor }: { rotulo: string; valor: string | number | null | undefined }) {
  if (valor == null || valor === "") return null;
  return (
    <div>
      <dt className="text-xs text-cinza">{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}
