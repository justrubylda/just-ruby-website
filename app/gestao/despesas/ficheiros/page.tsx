import Link from "next/link";
import { list } from "@vercel/blob";
import { apagarFicheiroAcao, criarDespesaDoFicheiroOrfaoAcao } from "../../acoes-contas";
import { exigirSessao } from "../../lib/acesso";
import { dataPT } from "../../lib/calculos";
import { listarDespesas } from "../../lib/contas";
import { temBaseDados } from "../../lib/db";
import BotaoApagar from "../../componentes/BotaoApagar";
import { SemBaseDados, Titulo, botao, botaoSec, cartao } from "../../componentes/ui";

export const maxDuration = 120;

function nomeLegivel(pathname: string) {
  // "faturas-despesas/2026-11/1764..._pingo_doce.pdf" → "pingo_doce.pdf" (tira o timestamp)
  const base = pathname.split("/").pop() ?? pathname;
  return base.replace(/^\d+-/, "");
}

function tamanho(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function FicheirosDespesas() {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;

  const [despesas, { blobs }] = await Promise.all([
    listarDespesas(),
    list({ prefix: "faturas-despesas/", limit: 1000 }),
  ]);
  const despesaDoFicheiro = new Map(
    despesas.filter((d) => d.ficheiro?.startsWith("blob:")).map((d) => [d.ficheiro!.slice(5), d])
  );

  // Agrupa pelo mês da data da despesa (quando já reconhecida, pelo site ou à mão) — não pelo
  // mês em que o ficheiro foi carregado, que pode ser diferente (ex.: uma fatura de novembro
  // enviada em dezembro).
  const porMes = new Map<string, typeof blobs>();
  for (const b of blobs) {
    const mes = despesaDoFicheiro.get(b.pathname)?.data?.slice(0, 7) || b.pathname.split("/")[1] || "—";
    porMes.set(mes, [...(porMes.get(mes) ?? []), b]);
  }
  const meses = [...porMes.keys()].sort().reverse();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo sub={`${blobs.length} ficheiro(s) enviados pelo site, guardados na Blob Store`}>Ficheiros das faturas</Titulo>
        <Link href="/gestao/despesas" className={botaoSec}>
          ← Voltar às despesas
        </Link>
      </div>

      {meses.length === 0 ? (
        <p className="text-cinza">Ainda não foi enviado nenhum ficheiro pelo botão &quot;Tirar foto / ficheiro&quot;.</p>
      ) : (
        meses.map((mes) => {
          const lista = (porMes.get(mes) ?? []).slice().sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
          return (
            <section key={mes} className={cartao}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl">{mes}</h2>
                <a
                  href={`/api/gestao/ficheiros-zip?mes=${mes}&${lista.map((b) => `caminho=${encodeURIComponent(b.pathname)}`).join("&")}`}
                  className={botao}
                >
                  📦 Descarregar o mês em ZIP ({lista.length})
                </a>
              </div>
              <ul className="mt-3 divide-y divide-black/5">
                {lista.map((b) => {
                  const d = despesaDoFicheiro.get(b.pathname);
                  return (
                    <li key={b.pathname} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{nomeLegivel(b.pathname)}</div>
                        <div className="text-xs text-cinza">
                          {dataPT(b.uploadedAt.toISOString().slice(0, 10))} · {tamanho(b.size)} ·{" "}
                          {d ? (
                            <Link href={`/gestao/despesas/${d.id}`} className="text-ouro underline hover:no-underline">
                              despesa: {d.fornecedor || `#${d.id}`}
                            </Link>
                          ) : (
                            <>
                              <span className="text-[#8a2b1f]">sem despesa associada</span>
                              {" · "}
                              <form action={criarDespesaDoFicheiroOrfaoAcao} className="inline">
                                <input type="hidden" name="caminho" value={b.pathname} />
                                <input type="hidden" name="nome" value={nomeLegivel(b.pathname)} />
                                <button type="submit" className="text-ouro underline hover:no-underline">
                                  criar despesa agora
                                </button>
                              </form>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-xs">
                        <a
                          href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(b.pathname)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-ouro underline hover:no-underline"
                        >
                          👁 Ver
                        </a>
                        <a
                          href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(b.pathname)}&download=1`}
                          className="text-ouro underline hover:no-underline"
                        >
                          📥 Descarregar
                        </a>
                        <form action={apagarFicheiroAcao} className="inline">
                          <input type="hidden" name="caminho" value={b.pathname} />
                          {d && <input type="hidden" name="despesa_id" value={d.id} />}
                          <BotaoApagar
                            texto="🗑 Apagar"
                            confirmacao={
                              d
                                ? `Apagar o ficheiro e a despesa ligada (${d.fornecedor || `#${d.id}`})? Não dá para desfazer.`
                                : "Apagar este ficheiro? Não dá para desfazer."
                            }
                          />
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
