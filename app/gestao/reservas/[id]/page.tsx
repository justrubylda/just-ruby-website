import Link from "next/link";
import { notFound } from "next/navigation";
import { apagarReservaAcao } from "../../acoes";
import { exigirSessao } from "../../lib/acesso";
import { temBaseDados } from "../../lib/db";
import { listarAlojamentos, obterReserva } from "../../lib/reservas";
import FormReserva from "../../componentes/FormReserva";
import BotaoApagar from "../../componentes/BotaoApagar";
import MensagemHospede, { MensagemLimpeza } from "../../componentes/MensagemHospede";
import EstadiaHospede from "../../componentes/EstadiaHospede";
import AvaliacaoHospede from "../../componentes/AvaliacaoHospede";
import { SemBaseDados, Titulo, cartao } from "../../componentes/ui";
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
  const als = await listarAlojamentos();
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
