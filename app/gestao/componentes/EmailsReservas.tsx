import Link from "next/link";
import { apagarPedidoAcao, arquivarPedidoAcao, desligarOutlookAcao, ignorarEmailAcao, verificarEmailAgoraAcao } from "../acoes-email";
import { dataPT, eur } from "../lib/calculos";
import type { EmailPendente, PedidoNovo } from "../lib/emailsReservas";
import { casas } from "@/app/site";
import BotaoApagar from "./BotaoApagar";
import ColarEmail from "./ColarEmail";
import EntradaEmail from "./EntradaEmail";
import { botao, botaoSec, cartao } from "./ui";

type Estado = { configurado: boolean; ligado: boolean; ultima: string | null; erro: string | null };

const hora = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

export const linkPreencher = (e: EmailPendente) =>
  e.existente ? `/gestao/reservas/${e.existente.id}?email=${e.id}` : `/gestao/reservas/nova?email=${e.id}`;

const nomeCasa = (slug: string | null) => casas.find((c) => c.slug === slug)?.nome ?? slug ?? "casa por escolher";

/** Reservas novas: emails de qualquer plataforma (Airbnb, Booking, …) + pedidos do site (JUSTRUBY). */
export default function EmailsReservas({
  emails,
  pedidos = [],
  outlook,
  entrada,
  aviso,
  emUso,
  pedidoEmUso,
}: {
  entrada?: { chave: boolean; endereco: string | null; ultima: string | null; erro: string | null; segredo: boolean; codigo?: string };
  emails: EmailPendente[];
  pedidos?: PedidoNovo[];
  outlook: Estado;
  aviso?: string | null;
  /** Email que está a preencher o formulário agora (não se repete na lista). */
  emUso?: number;
  pedidoEmUso?: number;
}) {
  // o que está a preencher o formulário continua na lista (para se poder arquivar/ignorar), marcado
  const lista = emails;
  const listaPedidos = pedidos;
  const marca = <span className="px-2 py-2.5 text-xs font-semibold text-[#6b4f12]">↓ no formulário</span>;
  return (
    <section className={`${cartao} mb-5 space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">Reservas novas</h2>
          <p className="text-sm text-cinza">
            {outlook.ligado
              ? `Airbnb, Booking e outras plataformas pelo email just_ruby@outlook.pt (verificado sozinho ao abrir esta página e todas as manhãs), e os pedidos do site.${outlook.ultima ? ` Última verificação: ${hora(outlook.ultima)}.` : ""}`
              : entrada?.endereco
                ? "Emails de reserva (Airbnb, Booking ou outra plataforma), recebidos sozinhos por reencaminhamento do Outlook, e pedidos do site."
                : "Emails de reserva (Airbnb, Booking ou outra plataforma) e pedidos do site: escolha um para preencher a reserva."}
          </p>
        </div>
        {outlook.ligado ? (
          <div className="flex gap-2">
            <form action={verificarEmailAgoraAcao}>
              <button className={botaoSec}>Verificar agora</button>
            </form>
            <form action={desligarOutlookAcao}>
              <button className="px-2 py-2.5 text-xs text-cinza underline">Desligar</button>
            </form>
          </div>
        ) : outlook.configurado ? (
          <a href="/api/gestao/outlook" className={botao}>
            Ligar ao Outlook
          </a>
        ) : null}
      </div>

      {aviso && <p className="rounded-md bg-[#fde8b8] p-3 text-sm text-[#7a4b00]">{aviso}</p>}
      {outlook.ligado && outlook.erro && (
        <p className="rounded-md bg-[#f6e0dd] p-3 text-sm text-[#8a2b1f]">
          A última leitura do Outlook falhou ({outlook.erro}). Se continuar, desligue e volte a ligar.
        </p>
      )}
      {!outlook.ligado && entrada && <EntradaEmail estado={entrada} />}

      {lista.length + listaPedidos.length > 0 ? (
        <ul className="divide-y divide-black/5">
          {listaPedidos.map((p) => (
            <li key={`p${p.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="text-sm">
                <p className="font-semibold">
                  {p.nome ?? "Hóspede"} · {nomeCasa(p.casa)} · {dataPT(p.chegada)} → {dataPT(p.partida)}
                </p>
                <p className="text-cinza">
                  JUSTRUBY (pedido do site) · {p.hospedes ?? "?"} hóspedes{p.preco != null ? ` · total ${eur(p.preco)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {p.id === pedidoEmUso ? marca : (
                  <Link href={`/gestao/reservas/nova?pedido=${p.id}`} className={botao}>
                    Preencher
                  </Link>
                )}
                <form action={arquivarPedidoAcao}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="px-2 py-2.5 text-xs text-cinza underline">Arquivar</button>
                </form>
                <form action={apagarPedidoAcao} className="px-2">
                  <input type="hidden" name="id" value={p.id} />
                  <BotaoApagar texto="Apagar" confirmacao="Apagar este pedido de vez? Não dá para desfazer." />
                </form>
              </div>
            </li>
          ))}
          {lista.map((e) => {
            const d = e.dados;
            return (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="text-sm">
                  <p className="font-semibold">
                    {d.hospede ?? "Hóspede"} · {d.al ?? "casa por escolher"} · {dataPT(d.checkin)} → {dataPT(d.checkout)}
                  </p>
                  <p className="text-cinza">
                    {d.plataforma} {d.cod_reserva ?? ""} · {d.hospedes ?? "?"} hóspedes · total {eur(d.total)} · comissão {eur(d.comissao)}
                    {e.existente && ` · completa a reserva que já existe`}
                  </p>
                  {e.avisos && e.avisos.length > 0 && <p className="text-[#7a4b00]">{e.avisos.join(" ")}</p>}
                </div>
                <div className="flex items-center gap-2">
                  {e.id === emUso ? marca : (
                    <Link href={linkPreencher(e)} className={botao}>
                      Preencher
                    </Link>
                  )}
                  <form action={ignorarEmailAcao}>
                    <input type="hidden" name="id" value={e.id} />
                    <button className="px-2 py-2.5 text-xs text-cinza underline">Ignorar</button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-cinza">Nenhuma reserva nova por tratar.</p>
      )}
      <ColarEmail />
    </section>
  );
}
