import { eur } from "../lib/calculos";
import type { Reserva } from "../lib/calculos";
import Copiar from "./Copiar";

// Mensagem para enviar ao hóspede por WhatsApp (sinal, restante, caução e condições).
// Os valores vêm da reserva; a caução e o sinal de 50 % seguem as regras da casa.
const CAUCAO = 300;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

function dataLonga(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay()];
  return `${dia}, ${d} de ${MESES[m - 1]} de ${a}`;
}

function diaAnterior(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function montarMensagem(r: Reserva) {
  if (!r.checkin || !r.checkout || !r.total) return "";
  const nome = (r.hospede ?? "").trim().split(/\s+/)[0] || "";
  const sinal = Math.round(r.total * 50) / 100;
  const restante = Math.round((r.total - sinal) * 100) / 100;
  const pessoas = r.hospedes ? `${r.hospedes} pessoas` : "";
  const noites = r.noites ?? Math.max(0, Math.round((Date.parse(r.checkout) - Date.parse(r.checkin)) / 86400000));
  return [
    `Olá ${nome}, boa tarde!`,
    "",
    "Obrigado pelo contacto. Reserva" + (pessoas ? ` para ${pessoas}` : "") + ` no ${r.al ?? "alojamento"}, de ${dataLonga(r.checkin)} a ${dataLonga(r.checkout)} (${noites} ${noites === 1 ? "noite" : "noites"}), no valor total de ${eur(r.total)}.`,
    "",
    "Condições:",
    "",
    `- Sinal de ${eur(sinal)} para confirmar a reserva`,
    `- Restante valor (${eur(restante)}) e caução (${eur(CAUCAO)}) pagos até ${dataLonga(diaAnterior(r.checkin))}, véspera da chegada`,
    "- A caução é devolvida até 3 dias após o check-out, depois de verificarmos a casa. Pode ser retida, total ou parcialmente, em caso de danos, objetos partidos, limpeza extra fora do normal ou presença de mais pessoas do que as combinadas",
    "- Check-in a partir das 17h00, check-out até às 11h00",
    "- Peço que a responsável pela reserva envie o documento de identificação.",
    "",
    "Qualquer dúvida, disponha. A reserva fica também disponível no nosso site.",
    "Se quiser avançar, envio-lhe os dados para pagamento.",
    "",
    "Cumprimentos,",
    "Bruno Justino",
  ].join("\n");
}

export default function MensagemHospede({ reserva }: { reserva: Reserva }) {
  const texto = reserva.cancelada ? "" : montarMensagem(reserva);
  if (!texto) return null;
  return (
    <div className="mt-6 rounded-lg bg-pedra/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-cinza">Mensagem para o hóspede (WhatsApp)</span>
        <Copiar texto={texto} rotulo="Copiar mensagem" />
      </div>
      <pre className="mt-2 whitespace-pre-wrap rounded-md bg-white p-3 font-sans text-sm">{texto}</pre>
    </div>
  );
}

// Mensagem automática para a equipa de limpeza: só a data do check-out, sem nomes.
export function MensagemLimpeza({ reserva }: { reserva: Reserva }) {
  if (!reserva.checkout || reserva.cancelada) return null;
  const texto = [
    "Mensagem automática",
    "",
    `Limpeza do ${reserva.al ?? "alojamento"} no dia ${dataLonga(reserva.checkout)}, após o check-out.`,
    "",
    "Confirmam se conseguem nesse dia? Se houver alguma alteração, avisem.",
    "",
    "Obrigado",
  ].join("\n");
  return (
    <div className="mt-6 rounded-lg bg-pedra/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-cinza">Mensagem para a limpeza</span>
        <Copiar texto={texto} rotulo="Copiar mensagem" />
      </div>
      <pre className="mt-2 whitespace-pre-wrap rounded-md bg-white p-3 font-sans text-sm">{texto}</pre>
    </div>
  );
}
