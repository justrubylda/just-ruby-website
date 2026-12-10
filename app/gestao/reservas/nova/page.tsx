import { verificarMailtrap } from "@/app/gestao/lib/entradaEmail";
import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirSessao } from "../../lib/acesso";
import { garantirTabelas, temBaseDados } from "../../lib/db";
import { listarAlojamentos, listarHospedes } from "../../lib/reservas";
import type { Reserva } from "../../lib/calculos";
import FormReserva from "../../componentes/FormReserva";
import { SemBaseDados, Titulo, cartao } from "../../componentes/ui";
import EmailsReservas from "../../componentes/EmailsReservas";
import { codigoTratados, estadoEntrada } from "../../lib/entradaEmail";
import { dadosDoPedido, estadoOutlook, listarEmailsPendentes, listarPedidosNovos, obterEmail, verificarEmailSeAntigo } from "../../lib/emailsReservas";

const AVISOS_OUTLOOK: Record<string, string> = {
  ligado: "Outlook ligado: o site passa a verificar os emails de reserva sozinho.",
  "sem-configuracao": "Faltam as variáveis MS_CLIENT_ID e MS_CLIENT_SECRET na Vercel.",
};

export default async function Nova({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  await garantirTabelas();
  const sp = await searchParams;
  // Verifica o email just_ruby@outlook.pt (no máximo de 10 em 10 minutos) antes de mostrar a lista.
  await verificarEmailSeAntigo();
  await verificarMailtrap(); // reservas reencaminhadas do Outlook para o Mailtrap
  const [als, hospedes, emails, outlook, pedidosNovos, entrada] = await Promise.all([
    listarAlojamentos(),
    listarHospedes(),
    listarEmailsPendentes(),
    estadoOutlook(),
    listarPedidosNovos(),
    estadoEntrada(),
  ]);
  // Ao abrir Nova reserva sem escolher nada, vem já preenchida com a reserva nova mais recente
  // (pedido do Bruno, 10/12/2026: "os campos deviam de ser preenchidos automaticamente").
  // "?vazio=1" abre o formulário em branco.
  if (!sp.pedido && !sp.email && !sp.vazio && !sp.outlook) {
    const maisRecente = [
      ...pedidosNovos.map((p) => ({ quando: String(p.criado_em), url: `/gestao/reservas/nova?pedido=${p.id}` })),
      ...emails.map((e) => ({ quando: String(e.recebido_em ?? ""), url: e.existente ? `/gestao/reservas/${e.existente.id}?email=${e.id}` : `/gestao/reservas/nova?email=${e.id}` })),
    ].sort((a, b) => (Date.parse(b.quando) || 0) - (Date.parse(a.quando) || 0))[0];
    if (maisRecente) redirect(maisRecente.url);
  }
  // "Direto" = entrada que não passa pela empresa (pedido do Bruno, 01/12/2026): sem IVA por
  // omissão. As outras plataformas (ex.: "Site", vindo de um pedido) ficam a 6 %.
  const inicial: Partial<Reserva> = { taxa_iva: 0.06, plataforma: "JUSTRUBY" };
  const pedidoId = Number(sp.pedido);
  if (pedidoId) {
    const p = await dadosDoPedido(pedidoId);
    if (p) Object.assign(inicial, p);
  }
  // Reserva vinda de um email (Airbnb, Booking, outra plataforma): campos preenchidos sozinhos.
  const emailId = Number(sp.email) || undefined;
  if (emailId && !pedidoId) {
    const e = await obterEmail(emailId);
    const pendente = emails.find((x) => x.id === emailId);
    // já existe a reserva (criada pelo calendário do Airbnb): completa-se essa, não se cria outra
    if (pendente?.existente) redirect(`/gestao/reservas/${pendente.existente.id}?email=${emailId}`);
    if (e) Object.assign(inicial, e.dados);
  }
  const aviso =
    sp.outlook === "erro" ? `Não foi possível ligar ao Outlook: ${sp.motivo ?? "erro desconhecido"}.` : sp.outlook ? AVISOS_OUTLOOK[sp.outlook] : null;
  return (
    <div>
      <Link href="/gestao/reservas" className="text-sm text-cinza hover:underline">
        ← Reservas
      </Link>
      <Titulo sub={pedidoId ? "Preenchida a partir de um pedido do site: confira e guarde" : emailId ? "Preenchida a partir do email da reserva: confira e guarde" : undefined}>
        Nova reserva
      </Titulo>
      {(pedidoId || emailId) && (
        <p className="-mt-2 mb-4 text-sm">
          <Link href="/gestao/reservas/nova?vazio=1" className="text-cinza underline">
            Começar uma reserva em branco
          </Link>
        </p>
      )}
      <EmailsReservas emails={emails} pedidos={pedidosNovos} outlook={outlook} entrada={entrada.endereco ? { ...entrada, codigo: await codigoTratados() } : entrada} aviso={aviso} emUso={emailId} pedidoEmUso={pedidoId || undefined} />
      <div className={cartao}>
        <FormReserva key={`p${pedidoId || 0}-e${emailId ?? 0}`} reserva={inicial} als={als} hospedes={hospedes} emailId={emailId} />
      </div>
    </div>
  );
}
