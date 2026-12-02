import Link from "next/link";
import { notFound } from "next/navigation";
import { apagarDespesaAcao, apagarFicheiroAcao } from "../../acoes-contas";
import { exigirSessao } from "../../lib/acesso";
import { dataPT, eur } from "../../lib/calculos";
import { CORES_ESTADO, GERAL } from "../../lib/contas-comum";
import { listarDespesas, listarMovimentos, obterDespesa } from "../../lib/contas";
import { temBaseDados } from "../../lib/db";
import { listarAlojamentos } from "../../lib/reservas";
import BotaoApagar from "../../componentes/BotaoApagar";
import FormDespesa from "../../componentes/FormDespesa";
import { SemBaseDados, Titulo, cartao } from "../../componentes/ui";
import { opcoesPagamento } from "../opcoes";

export default async function EditarDespesa({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const { id } = await params;
  const d = await obterDespesa(Number(id));
  if (!d) notFound();
  const [als, movs, desp] = await Promise.all([listarAlojamentos(), listarMovimentos(), listarDespesas()]);
  const ocupados = new Set([...desp.map((x) => x.movimento_id), ...movs.map((m) => (m.parte_de ? m.id : null))].filter(Boolean) as number[]);
  const partes = movs.filter((m) => m.parte_de === d.id);
  const casas = [...new Set([...als.map((a) => a.nome), GERAL, ...(d.casa ? [d.casa] : [])])];
  const repos = d.reposicao_id ? movs.find((m) => m.id === d.reposicao_id) : null;
  return (
    <div>
      <Link href="/gestao/despesas" className="text-sm text-cinza hover:underline">
        ← Despesas
      </Link>
      <Titulo
        sub={
          [
            d.origem && `origem: ${d.origem}`,
            repos && `reposta a ${dataPT(repos.data)} (${eur(-repos.montante)})`,
            partes.length && `mais ${partes.length} pagamento(s): ${partes.map((m) => `${dataPT(m.data)} ${eur(-m.montante)}`).join(", ")}`,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
      >
        {d.fornecedor || "Despesa"}
      </Titulo>

      <div className={`${cartao} mb-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Data</dt>
              <dd>{dataPT(d.data) || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Nº documento</dt>
              <dd>{d.documento || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">NIF fornecedor</dt>
              <dd>{d.nif_fornecedor || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Cidade</dt>
              <dd>{d.cidade || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Casa</dt>
              <dd>{d.casa || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Categoria</dt>
              <dd>{d.categoria || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Total</dt>
              <dd className="font-semibold tabular-nums">{eur(d.total)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-cinza">Estado</dt>
              <dd>
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${CORES_ESTADO[d.estado] ?? ""}`}>{d.estado}</span>
              </dd>
            </div>
          </dl>
          {d.ficheiro &&
            (d.ficheiro.startsWith("blob:") ? (
              <span className="flex shrink-0 items-center gap-2 text-xs">
                <a
                  href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(d.ficheiro.slice(5))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ouro underline hover:no-underline"
                >
                  📎 Ver fatura digitalizada
                </a>
                <a
                  href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(d.ficheiro.slice(5))}&download=1`}
                  className="text-ouro underline hover:no-underline"
                >
                  📥 Descarregar
                </a>
                <form action={apagarFicheiroAcao} className="inline">
                  <input type="hidden" name="caminho" value={d.ficheiro.slice(5)} />
                  <input type="hidden" name="despesa_id" value={d.id} />
                  <input type="hidden" name="redirecionar" value="/gestao/despesas" />
                  <BotaoApagar
                    texto="🗑 Apagar ficheiro e despesa"
                    confirmacao="Apagar o ficheiro e esta despesa inteira (dados, categoria, ligação ao banco se houver)? Não dá para desfazer."
                  />
                </form>
              </span>
            ) : (
              <span className="shrink-0 text-xs text-cinza" title={d.ficheiro}>
                📎 {d.ficheiro.split("/").pop()}
              </span>
            ))}
        </div>
        {d.itens && (
          <div className="mt-4 border-t border-black/5 pt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-cinza">O que foi comprado</h3>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm">
              {d.itens
                .split("\n")
                .map((i) => i.trim())
                .filter(Boolean)
                .map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
            </ul>
          </div>
        )}
        {d.notas && <p className="mt-3 border-t border-black/5 pt-3 text-sm text-cinza">{d.notas}</p>}
      </div>

      <div className={cartao}>
        <FormDespesa despesa={d} casas={casas} movimentos={opcoesPagamento(d, movs, ocupados)} />
      </div>
      <form action={apagarDespesaAcao} className="mt-6">
        <input type="hidden" name="id" value={d.id} />
        <BotaoApagar texto="Apagar esta despesa" />
      </form>
    </div>
  );
}
