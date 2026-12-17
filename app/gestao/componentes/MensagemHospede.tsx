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

// Versão em inglês da mesma mensagem (mesmos valores e condições).
const MESES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DIAS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function dataLongaEn(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  const dia = DIAS_EN[new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay()];
  return `${dia}, ${d} ${MESES_EN[m - 1]} ${a}`;
}

export function montarMensagemEn(r: Reserva) {
  if (!r.checkin || !r.checkout || !r.total) return "";
  const nome = (r.hospede ?? "").trim().split(/\s+/)[0] || "";
  const sinal = Math.round(r.total * 50) / 100;
  const restante = Math.round((r.total - sinal) * 100) / 100;
  const noites = r.noites ?? Math.max(0, Math.round((Date.parse(r.checkout) - Date.parse(r.checkin)) / 86400000));
  const casa = r.al === "Nosso Cantinho" ? "O Nosso Cantinho" : r.al ?? "the property";
  return [
    `Hello ${nome}, good afternoon!`,
    "",
    "Thank you for getting in touch. Booking" + (r.hospedes ? ` for ${r.hospedes} ${r.hospedes === 1 ? "guest" : "guests"}` : "") + ` at ${casa}, from ${dataLongaEn(r.checkin)} to ${dataLongaEn(r.checkout)} (${noites} ${noites === 1 ? "night" : "nights"}), for a total of ${eur(r.total)}.`,
    "",
    "Conditions:",
    "",
    `- Deposit of ${eur(sinal)} to confirm the booking`,
    `- Remaining balance (${eur(restante)}) and security deposit (${eur(CAUCAO)}) to be paid by ${dataLongaEn(diaAnterior(r.checkin))}, the day before arrival`,
    "- The security deposit is refunded within 3 days after check-out, once we have checked the house. It may be withheld, in full or in part, in case of damage, broken items, extra cleaning beyond normal or more guests than agreed",
    "- Check-in from 5:00 pm, check-out by 11:00 am",
    "- Please ask the person responsible for the booking to send their ID document.",
    "",
    "If you have any questions, just let me know. The booking is also available on our website.",
    "If you would like to go ahead, I will send you the payment details.",
    "",
    "Kind regards,",
    "Bruno Justino",
  ].join("\n");
}

export default function MensagemHospede({ reserva }: { reserva: Reserva }) {
  if (reserva.cancelada) return null;
  const versoes = [
    { titulo: "Mensagem para o hóspede (WhatsApp)", rotulo: "Copiar mensagem", texto: montarMensagem(reserva) },
    { titulo: "Mensagem para o hóspede em inglês (WhatsApp)", rotulo: "Copy message", texto: montarMensagemEn(reserva) },
  ].filter((v) => v.texto);
  if (!versoes.length) return null;
  return (
    <>
      {versoes.map((v) => (
        <div key={v.titulo} className="mt-6 rounded-lg bg-pedra/60 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-cinza">{v.titulo}</span>
            <Copiar texto={v.texto} rotulo={v.rotulo} />
          </div>
          <pre className="mt-2 whitespace-pre-wrap rounded-md bg-white p-3 font-sans text-sm">{v.texto}</pre>
        </div>
      ))}
    </>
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
