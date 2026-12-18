import { apagarCheckinAcao, marcarSibaAcao } from "../acoes-estadia";
import type { Reserva } from "../lib/calculos";
import { slugDoAl } from "../lib/calendario";
import { faltasHospede } from "@/app/components/estadia/comum";
import { CODIGO_AIRBNB, codigoChegada, cofreDaCasa, hojeLisboa, obterCheckin, obterRascunho, paisPT, prazoSiba, precisaSiba, tokenDaReserva, type Checkin } from "../lib/estadia";
import { site } from "@/app/site";
import { getGuia } from "@/app/guias";
import Copiar from "./Copiar";

// as datas chegam como texto (JSON) ou como Date (colunas timestamptz lidas diretamente)
const dataPT = (v: string | Date | null | undefined) => {
  const iso = v instanceof Date ? v.toISOString() : v ? String(v) : "";
  return iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
};

export const linkEstadia = (token: string) => `${site.url}/estadia/${token}`;

/** Texto para as mensagens automáticas do Airbnb; [código] = atalho "Código de confirmação" do Airbnb. */
export const MENSAGEM_AIRBNB = {
  pt: [
    "Olá [nome próprio do hóspede]!",
    "",
    "Obrigado pela reserva. Nesta página tem tudo para a sua estadia: como chegar, como entrar e o check-in online, que é obrigatório por lei e demora cerca de 3 minutos:",
    `${site.url}/estadia/[código de confirmação]`,
    "",
    "O código do cofre envio-lhe por mensagem no dia da chegada, depois de feito o check-in.",
    "",
    "Até breve,",
    "Bruno & Rúbia",
  ].join("\n"),
  en: [
    "Hello [guest first name]!",
    "",
    "Thank you for your booking. This page has everything for your stay: how to get there, how to get in and the online check-in, which is required by Portuguese law and takes about 3 minutes:",
    `${site.url}/estadia/[confirmation code]`,
    "",
    "I will send you the key safe code by message on arrival day, once check-in is done.",
    "",
    "See you soon,",
    "Bruno & Rúbia",
  ].join("\n"),
};

export function mensagensEstadia(r: Reserva, link: string) {
  const nome = (r.hospede ?? "").trim().split(/\s+/)[0];
  const ola = nome && !/^h[óo]spede/i.test(nome) ? nome : "";
  // Reserva direta (não Airbnb nem Booking): falta receber o resto do pagamento, por isso o
  // código do cofre é o Bruno que o envia no dia da chegada (texto do Bruno, 15/12/2026).
  const direta = !/airbnb|booking/i.test(r.plataforma ?? "");
  if (direta)
    return {
      pt: [
        `Olá${ola ? ` ${ola}` : ""}!`,
        "",
        "Espero que esteja bem.",
        "",
        `Está quase tudo pronto para a vossa estadia no ${r.al}.`,
        "",
        "Nesta página têm a chegada, as instruções para entrar e o check-in online:",
        "",
        link,
        "",
        "Peço que façam o preenchimento antes de chegar (cerca de 3 minutos). O código do cofre enviarei no dia da chegada, depois de feito o preenchimento e o restante do pagamento.",
        "",
        "Qualquer dúvida, disponham.",
        "",
        "Bruno Justino",
      ].join("\n"),
      en: [
        `Hello${ola ? ` ${ola}` : ""}!`,
        "",
        "I hope you are well.",
        "",
        `Almost everything is ready for your stay at ${r.al}.`,
        "",
        "This page has your arrival details, how to get in and the online check-in:",
        "",
        link,
        "",
        "Please fill it in before you arrive (about 3 minutes). I will send you the key safe code on arrival day, once the form is filled in and the remaining payment is made.",
        "",
        "Any questions, just let me know.",
        "",
        "Bruno Justino",
      ].join("\n"),
    };
  return {
    pt: [
      `Olá${ola ? ` ${ola}` : ""}!`,
      "",
      `Está tudo pronto para a vossa estadia no ${r.al}. Nesta página têm a chegada, as instruções para entrar e o check-in online:`,
      link,
      "",
      "Peço que façam o check-in antes de chegar (cerca de 3 minutos). O código do cofre envio-lhe por mensagem no dia da chegada, depois de feito o check-in.",
      "",
      "Qualquer dúvida, disponham.",
      "Bruno Justino",
    ].join("\n"),
    en: [
      `Hello${ola ? ` ${ola}` : ""}!`,
      "",
      `Everything is ready for your stay at ${r.al}. This page has your arrival details, how to get in and the online check-in:`,
      link,
      "",
      "Please complete the check-in before you arrive (about 3 minutes). I will send you the key safe code by message on arrival day, once check-in is done.",
      "",
      "Any questions, just let me know.",
      "Bruno Justino",
    ].join("\n"),
  };
}

/** Mensagem com o código do cofre, para enviar ao hóspede no dia da chegada (pt e en). */
export function mensagensCofre(r: Reserva, cofre: string, chegada: string) {
  const nome = (r.hospede ?? "").trim().split(/\s+/)[0];
  const ola = nome && !/^h[óo]spede/i.test(nome) ? nome : "";
  const slug = r.al ? slugDoAl(r.al) : null;
  const depois = slug ? getGuia(slug)?.cofreDepois : undefined;
  const casa = r.al === "Nosso Cantinho" ? "O Nosso Cantinho" : r.al ?? "";
  return {
    pt: [
      `Olá${ola ? ` ${ola}` : ""}!`,
      "",
      `O código do cofre das chaves do ${casa} é: ${cofre}`,
      "",
      "Localização, como entrar e o Wi-Fi:",
      chegada,
      "",
      depois?.pt ?? "Depois de tirar as chaves, voltem a fechar o cofre e baralhem os dígitos.",
      "À saída, deixem as chaves de novo no cofre, com os dígitos baralhados.",
      "",
      "Boa estadia!",
      "Bruno Justino",
    ].join("\n"),
    en: [
      `Hello${ola ? ` ${ola}` : ""}!`,
      "",
      `The key safe code for ${casa} is: ${cofre}`,
      "",
      "Location, how to get in and the Wi-Fi:",
      chegada,
      "",
      depois?.en ?? "Once you have the keys, please close the safe again and scramble the digits.",
      "When you leave, please put the keys back in the key safe and scramble the digits.",
      "",
      "Enjoy your stay!",
      "Bruno Justino",
    ].join("\n"),
  };
}

/** Lista dos hóspedes de um check-in, pela ordem dos campos do boletim SIBA. */
export function TabelaHospedes({ c }: { c: Checkin }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-cinza">
          <tr>
            <th className="py-1.5 pr-3">Apelido, nome</th>
            <th className="py-1.5 pr-3">Nascimento</th>
            <th className="py-1.5 pr-3">Nacionalidade</th>
            <th className="py-1.5 pr-3">Residência</th>
            <th className="py-1.5 pr-3">Documento</th>
            <th className="py-1.5">SIBA</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {c.hospedes.map((h, i) => (
            <tr key={i}>
              <td className="py-2 pr-3 font-semibold">
                {h.apelido}, {h.nome}
              </td>
              <td className="py-2 pr-3 tabular-nums">{dataPT(h.nascimento)}</td>
              <td className="py-2 pr-3">{paisPT(h.nacionalidade)}</td>
              <td className="py-2 pr-3">
                {paisPT(h.residencia)}
                {h.localResidencia ? ` · ${h.localResidencia}` : ""}
              </td>
              <td className="py-2 pr-3">
                {h.tipoDoc} <span className="font-mono">{h.numDoc}</span> · {paisPT(h.paisDoc)}
              </td>
              <td className="py-2">{precisaSiba(h) ? "Sim" : "Não (PT)"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Estado do SIBA de uma reserva: prazo, se já foi comunicado e o botão para marcar. */
export function EstadoSiba({ r, c, voltar }: { r: Reserva; c: Checkin; voltar: string }) {
  const estrangeiros = c.hospedes.filter(precisaSiba).length;
  if (!estrangeiros) return <p className="text-sm text-cinza">Só hóspedes portugueses: não há boletins SIBA (ficam no livro de hóspedes).</p>;
  const prazo = r.checkin ? prazoSiba(r.checkin) : "";
  const atrasado = !c.siba_comunicado_em && prazo && hojeLisboa() > prazo;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {c.siba_comunicado_em && c.atualizado_em && new Date(c.atualizado_em) > new Date(c.siba_comunicado_em) && (
        <span className="rounded-full bg-[#f6e0dd] px-2.5 py-0.5 font-semibold text-[#8a2b1f]">
          O hóspede alterou os dados depois de comunicados ao SIBA: rever o boletim
        </span>
      )}
      {c.siba_comunicado_em ? (
        <span className="rounded-full bg-[#e3f1e5] px-2.5 py-0.5 font-semibold text-[#1f5f2b]">SIBA comunicado a {dataPT(c.siba_comunicado_em)}</span>
      ) : (
        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${atrasado ? "bg-[#f6e0dd] text-[#8a2b1f]" : "bg-[#fde8b8] text-[#7a4b00]"}`}>
          {estrangeiros} boletim{estrangeiros === 1 ? "" : "ns"} SIBA por comunicar · prazo {dataPT(prazo)}
          {atrasado ? " (passou)" : ""}
        </span>
      )}
      <form action={marcarSibaAcao}>
        <input type="hidden" name="reserva" value={r.id} />
        <input type="hidden" name="voltar" value={voltar} />
        <input type="hidden" name="feito" value={c.siba_comunicado_em ? "0" : "1"} />
        <button className="text-xs font-semibold underline underline-offset-4">
          {c.siba_comunicado_em ? "Desmarcar" : "Marcar como comunicado no SIBA"}
        </button>
      </form>
    </div>
  );
}

/** Cartão na página da reserva: link da estadia, mensagem para o hóspede e check-in recebido. */
export default async function EstadiaHospede({ reserva: r }: { reserva: Reserva }) {
  if (r.cancelada || !r.al || !slugDoAl(r.al) || !r.id) return null;
  const token = await tokenDaReserva(r.id);
  if (!token) return null;
  const link = linkEstadia(token);
  const c = await obterCheckin(r.id);
  const rascunho = c ? null : await obterRascunho(r.id);
  const msg = mensagensEstadia(r, link);
  const cofre = await cofreDaCasa(r.al);
  const msgCofre = cofre ? mensagensCofre(r, cofre, `${site.url}/chegada/${codigoChegada(r.id)}`) : null;
  const slugCasa = slugDoAl(r.al);
  const voltar = `/gestao/reservas/${r.id}`;
  return (
    <div className="mt-6 rounded-lg border border-ouro/40 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-cinza">Página da estadia (link do hóspede)</span>
        <div className="flex gap-2">
          <Copiar texto={link} rotulo="Copiar link" />
          <a href={link} target="_blank" rel="noopener noreferrer" className="rounded-md border border-black/15 bg-white px-3 py-1.5 text-xs font-semibold hover:border-black/40">
            Abrir
          </a>
        </div>
      </div>
      <p className="mt-2 break-all font-mono text-sm">{link}</p>
      <p className="mt-1 text-xs text-cinza">Secreto, só desta reserva. O código do cofre não aparece nesta página: só segue quando enviar a mensagem do código (abaixo).</p>
      {r.cod_reserva && CODIGO_AIRBNB.test(r.cod_reserva) && (
        <p className="mt-1 text-xs text-cinza">
          Também abre com o código do Airbnb (é o link que segue na mensagem automática do Airbnb):{" "}
          <span className="font-mono">{linkEstadia(r.cod_reserva.toUpperCase())}</span>
        </p>
      )}

      <div className="mt-4 border-t border-black/5 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-cinza">Check-in online</p>
        {c ? (
          <div className="mt-2 space-y-3">
            <p className="text-sm">
              <span className="font-semibold text-[#1f5f2b]">✓ Feito a {dataPT(c.criado_em)}</span>
              {c.atualizado_em ? ` · corrigido pelo hóspede a ${dataPT(c.atualizado_em)}` : ""}
              {" · "}chegada prevista {c.hora_chegada} · {c.telefone}
              {c.email ? ` · ${c.email}` : ""}
            </p>
            {c.notas && <p className="rounded-md bg-pedra/60 p-2 text-sm">“{c.notas}”</p>}
            <TabelaHospedes c={c} />
            {c.assinatura && (
              <div>
                <p className="text-xs text-cinza">Assinatura do responsável</p>
                {/* eslint-disable-next-line @next/next/no-img-element -- imagem guardada na base de dados (data URL) */}
                <img src={c.assinatura} alt="Assinatura do responsável" className="mt-1 h-16 w-auto rounded border border-black/10 bg-white" />
              </div>
            )}
            <EstadoSiba r={r} c={c} voltar={voltar} />
            <form action={apagarCheckinAcao}>
              <input type="hidden" name="reserva" value={r.id} />
              <input type="hidden" name="voltar" value={voltar} />
              <button className="text-xs text-cinza underline underline-offset-4 hover:text-[#8a2b1f]">Apagar o check-in (o hóspede preenche tudo de novo; para corrigir basta ele abrir o link, alterar e guardar)</button>
            </form>
          </div>
        ) : (
          <p className="mt-2 text-sm text-cinza">
            Ainda não foi feito.
            {rascunho?.hospedes?.length
              ? ` Em curso: ${rascunho.hospedes.filter((h) => !faltasHospede(h).length).length} de ${rascunho.hospedes.length} hóspedes com os dados completos (os outros completam no mesmo link).`
              : ""}
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-3 border-t border-black/5 pt-4 md:grid-cols-2">
        {(["pt", "en"] as const).map((k) => (
          <div key={k}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-cinza">Mensagem com o link ({k === "pt" ? "português" : "inglês"})</span>
              <Copiar texto={msg[k]} rotulo="Copiar" />
            </div>
            <pre className="mt-2 whitespace-pre-wrap rounded-md bg-pedra/60 p-3 font-sans text-sm">{msg[k]}</pre>
          </div>
        ))}
      </div>

      <div className="mt-4 border-t border-black/5 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-cinza">Mensagem com o código do cofre (nada é enviado sozinho: copie e envie quando quiser)</span>
          <a href={`/gestao/anuncios/${slugCasa}?tab=chegada#cofre`} className="text-xs font-semibold underline underline-offset-4">
            {cofre ? `Código do ${r.al}: ${cofre} · mudar` : "Introduzir o código do cofre"}
          </a>
        </div>
        {msgCofre ? (
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {(["pt", "en"] as const).map((k) => (
              <div key={k}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-cinza">{k === "pt" ? "Português" : "Inglês"}</span>
                  <Copiar texto={msgCofre[k]} rotulo={k === "pt" ? "Copiar" : "Copy"} />
                </div>
                <pre className="mt-2 whitespace-pre-wrap rounded-md bg-pedra/60 p-3 font-sans text-sm">{msgCofre[k]}</pre>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-cinza">Ainda não há código do cofre para esta casa. Introduza-o no anúncio da casa (Guia de chegada) e a mensagem aparece aqui.</p>
        )}
      </div>
    </div>
  );
}

