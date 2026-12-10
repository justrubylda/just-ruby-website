import Link from "next/link";
import { exigirSessao } from "../lib/acesso";
import { temBaseDados } from "../lib/db";
import { hojeLisboa, listarEstadias, prazoSiba, precisaSiba, tokenDaReserva } from "../lib/estadia";
import Copiar from "../componentes/Copiar";
import { EstadoSiba, MENSAGEM_AIRBNB, TabelaHospedes, linkEstadia } from "../componentes/EstadiaHospede";
import { SemBaseDados, Titulo, botaoSec, cartao } from "../componentes/ui";

export const dynamic = "force-dynamic";

const dataPT = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

export default async function Checkins() {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const hoje = hojeLisboa();
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 14);
  const linhas = await listarEstadias(d.toISOString().slice(0, 10));
  // cada reserva fica com o seu link (cria-se na primeira vez)
  const tokens = await Promise.all(linhas.map((r) => (r.estadia_token ? r.estadia_token : tokenDaReserva(r.id))));
  const porComunicar = linhas.filter(
    (r) => r.checkin_dados && !r.checkin_dados.siba_comunicado_em && r.checkin_dados.hospedes.some(precisaSiba),
  );
  const atrasados = porComunicar.filter((r) => r.checkin && hoje > prazoSiba(r.checkin)).length;

  return (
    <div>
      <Titulo sub="Página da estadia de cada reserva, check-in online dos hóspedes e boletins SIBA (estrangeiros, até 3 dias úteis depois da entrada).">
        Check-ins
      </Titulo>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${atrasados ? "bg-[#f6e0dd] text-[#8a2b1f]" : porComunicar.length ? "bg-[#fde8b8] text-[#7a4b00]" : "bg-[#e3f1e5] text-[#1f5f2b]"}`}>
          {porComunicar.length ? `${porComunicar.length} reserva(s) com boletins SIBA por comunicar${atrasados ? ` · ${atrasados} fora do prazo` : ""}` : "Nada por comunicar ao SIBA"}
        </span>
        <a href="/gestao/checkins/csv" className={botaoSec}>
          Descarregar hóspedes (CSV, para o SIBA e o livro de hóspedes)
        </a>
        <a href="https://siba.ssi.gov.pt" target="_blank" rel="noopener noreferrer" className="text-sm font-semibold underline underline-offset-4">
          Abrir o portal SIBA
        </a>
      </div>

      <details className={`${cartao} mb-5`}>
        <summary className="cursor-pointer font-semibold">Mensagem automática do Airbnb (envia o link sozinha a cada reserva)</summary>
        <p className="mt-2 text-sm text-cinza">
          No Airbnb: Mensagens → Mensagens programadas → Nova mensagem, nas duas casas, enviada na confirmação da reserva (e, se quiser, outra 2 dias
          antes da chegada). No sítio de [código de confirmação] e [nome próprio do hóspede], inserir os atalhos do Airbnb com esses nomes.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {(["pt", "en"] as const).map((k) => (
            <div key={k}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-cinza">{k === "pt" ? "Português" : "Inglês"}</span>
                <Copiar texto={MENSAGEM_AIRBNB[k]} rotulo="Copiar" />
              </div>
              <pre className="mt-2 whitespace-pre-wrap rounded-md bg-pedra/60 p-3 font-sans text-sm">{MENSAGEM_AIRBNB[k]}</pre>
            </div>
          ))}
        </div>
      </details>

      {!linhas.length && <p className={cartao}>Não há reservas a partir de {dataPT(d.toISOString().slice(0, 10))}.</p>}

      <div className="space-y-4">
        {linhas.map((r, i) => {
          const c = r.checkin_dados;
          const link = tokens[i] ? linkEstadia(tokens[i]!) : "";
          const emCurso = r.checkin && r.checkout && hoje >= r.checkin && hoje <= r.checkout;
          return (
            <div key={r.id} className={cartao}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/gestao/reservas/${r.id}`} className="font-display text-xl hover:underline">
                    {r.hospede || "Reserva"}
                  </Link>
                  <p className="text-sm text-cinza">
                    {r.al} · {dataPT(r.checkin)} → {dataPT(r.checkout)}
                    {r.hospedes ? ` · ${r.hospedes} hóspedes` : ""} · {r.plataforma}
                    {emCurso ? " · em curso" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {c ? (
                    <span className="rounded-full bg-[#e3f1e5] px-2.5 py-0.5 text-xs font-semibold text-[#1f5f2b]">Check-in feito · chegada {c.hora_chegada}</span>
                  ) : (
                    <span className="rounded-full bg-[#ecebe8] px-2.5 py-0.5 text-xs font-semibold text-cinza">Check-in por fazer</span>
                  )}
                  {link && <Copiar texto={link} rotulo="Copiar link" />}
                </div>
              </div>
              {c && (
                <div className="mt-3 space-y-3 border-t border-black/5 pt-3">
                  <TabelaHospedes c={c} />
                  <EstadoSiba r={r} c={c} voltar="/gestao/checkins" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
