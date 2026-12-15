import Link from "next/link";
import { notFound } from "next/navigation";
import { apagarReservaAcao, faturarAntesAcao } from "../../acoes";
import { guardarRecebimentoAcao } from "../../acoes-contas";
import { calcular, dataPT, eur } from "../../lib/calculos";
import { listarMovimentos } from "../../lib/contas";
import { RECEBIDO_POR } from "../../lib/contas-comum";
import { entradasPorReserva, inicioExtrato, recebimentoDe } from "../../lib/porReceber";
import { exigirSessao } from "../../lib/acesso";
import { temBaseDados } from "../../lib/db";
import { listarAlojamentos, obterReserva } from "../../lib/reservas";
import FormReserva from "../../componentes/FormReserva";
import BotaoApagar from "../../componentes/BotaoApagar";
import MensagemHospede, { MensagemLimpeza } from "../../componentes/MensagemHospede";
import EstadiaHospede from "../../componentes/EstadiaHospede";
import AvaliacaoHospede from "../../componentes/AvaliacaoHospede";
import { SemBaseDados, Titulo, botaoSec, campo, cartao, rotulo } from "../../componentes/ui";
import { dadosDoPedido, juntarEmail, obterEmail } from "../../lib/emailsReservas";

export default async function Editar({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const { id } = await params;
  const sp = await searchParams;
  const guardada = await obterReserva(Number(id));
  if (!guardada) notFound();
  // ?email=: completa esta reserva (ex.: criada pelo calendário só com datas) com os dados do email do Airbnb
  const emailId = Number(sp.email) || undefined;
  const email = emailId ? await obterEmail(emailId) : null;
  // ?pedido=: completa esta reserva com os dados de um pedido do site (em vez de criar outra)
  const pedidoId = Number(sp.pedido) || undefined;
  const pedido = pedidoId ? await dadosDoPedido(pedidoId) : null;
  const r = email ? juntarEmail(guardada, email.dados) : pedido ? { ...juntarEmail(guardada, pedido), pedido_id: pedidoId! } : guardada;
  const [als, movs] = await Promise.all([listarAlojamentos(), listarMovimentos()]);
  const rb = recebimentoDe(guardada, entradasPorReserva(movs), inicioExtrato(movs));
  const noBanco = movs.filter((m) => m.montante > 0 && m.reserva_id === guardada.id);
  const estado = calcular(guardada).estado;
  const origem = [r.origem, r.fonte && `fonte: ${r.fonte}`].filter(Boolean).join(" · ");
  return (
    <div>
      <Link href="/gestao/reservas" className="text-sm text-cinza hover:underline">
        ← Reservas
      </Link>
      <Titulo sub={email ? "Completada com os dados do email da reserva: confira e guarde" : pedido ? "Completada com os dados do pedido do site: confira e guarde" : origem || undefined}>{r.hospede || "Reserva"}</Titulo>
      <div className={cartao}>
        <FormReserva key={`e${emailId ?? 0}-p${pedidoId ?? 0}`} reserva={r} als={als} voltar={sp.voltar} emailId={email ? emailId : undefined} />
      </div>
      {/* Regra: só passa a "Por faturar" no check-out, exceto se o Bruno disser (13/12/2026). */}
      {estado === "Futura" && guardada.plataforma !== "Direto" && (
        <form action={faturarAntesAcao} className={`${cartao} mt-4 flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm text-cinza">Esta reserva só passa a &quot;Por faturar&quot; no dia da saída.</p>
          <input type="hidden" name="id" value={guardada.id} />
          <input type="hidden" name="antes" value="1" />
          <button className={botaoSec}>Passar já a &quot;Por faturar&quot;</button>
        </form>
      )}
      {guardada.faturar_antes && estado === "Por faturar" && (
        <form action={faturarAntesAcao} className={`${cartao} mt-4 flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm text-cinza">Passada a &quot;Por faturar&quot; antes da saída, à mão.</p>
          <input type="hidden" name="id" value={guardada.id} />
          <input type="hidden" name="antes" value="0" />
          <button className={botaoSec}>Voltar a esperar pela saída</button>
        </form>
      )}
      {rb && (
        <div className={`${cartao} mt-4`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl">Recebimento</h2>
            {rb.falta > 0 ? (
              <span className="font-semibold tabular-nums text-[#8a2b1f]">por receber {eur(rb.falta)}</span>
            ) : (
              <span className="font-semibold text-[#1f5f2b]">recebido</span>
            )}
          </div>
          <p className="mt-1 text-sm text-cinza">
            Devia chegar {eur(rb.esperado)} (sem a comissão).
            {guardada.recebido != null && ` Já recebido (campo Recebido): ${eur(Number(guardada.recebido))}.`}
            {noBanco.length > 0 && ` No banco: ${noBanco.map((m) => `${dataPT(m.data)} ${eur(Number(m.montante))}`).join(", ")}.`}
            {rb.recebidoPor && ` Recebido: ${rb.recebidoPor === "Empresa" ? "na conta da empresa (ainda sem extrato)" : rb.recebidoPor}.`}
            {rb.referencia && ` Referência por confirmar: ${rb.referencia}.`}
          </p>
          {noBanco.length === 0 && (
            <form action={guardarRecebimentoAcao} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={guardada.id} />
              <label className="block">
                <span className={rotulo}>Quem recebeu</span>
                <select name="recebido_por" defaultValue={rb.recebidoPor ?? ""} className={campo}>
                  <option value="">Ainda não recebido</option>
                  <option value="Empresa">Conta da empresa (ainda sem extrato)</option>
                  {RECEBIDO_POR.map((s) => (
                    <option key={s} value={s}>
                      {s === "Conta em comum" ? s : `A título particular: ${s}`}
                    </option>
                  ))}
                </select>
              </label>
              <button className={botaoSec}>Guardar</button>
            </form>
          )}
          <p className="mt-2 text-xs text-cinza">
            As entradas do extrato ligam-se em <Link href="/gestao/recebimentos" className="underline">Recebimentos</Link> e no <Link href="/gestao/banco" className="underline">Banco</Link>.
          </p>
        </div>
      )}
      <EstadiaHospede reserva={guardada} />
      <MensagemHospede reserva={r} />
      <MensagemLimpeza reserva={r} />
      <AvaliacaoHospede reserva={r} />
      <form action={apagarReservaAcao} className="mt-6">
        <input type="hidden" name="id" value={r.id} />
        <BotaoApagar />
      </form>
    </div>
  );
}
