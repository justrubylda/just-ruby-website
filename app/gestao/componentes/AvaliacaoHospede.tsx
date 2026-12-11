import type { Reserva } from "../lib/calculos";
import Copiar from "./Copiar";

// Texto pronto a copiar para a avaliação do hóspede no Airbnb/Booking (pedido do Bruno, 11/12/2026).
// Varia de reserva para reserva (pelo id), para as avaliações não ficarem todas iguais.

type Modelo = { pt: (n: string, casa: string) => string; en: (n: string, casa: string) => string };

const MODELOS: Modelo[] = [
  {
    pt: (n, c) => `${n} foi um hóspede excelente. Comunicação fácil e simpática, cumpriu as regras da casa e deixou o ${c} limpo e arrumado. Recomendamos sem reservas e será sempre bem-vindo de volta!`,
    en: (n, c) => `${n} was an excellent guest. Easy and friendly communication, followed the house rules and left ${c} clean and tidy. Highly recommended and always welcome back!`,
  },
  {
    pt: (n, c) => `Foi um prazer receber ${n} no ${c}. Respeitou os horários e as regras, cuidou muito bem da casa e foi sempre muito simpático na comunicação. Recomendamos a qualquer anfitrião!`,
    en: (n, c) => `It was a pleasure to host ${n} at ${c}. Respected the check-in/check-out times and house rules, took great care of the house and was always friendly. Recommended to any host!`,
  },
  {
    pt: (n, c) => `Hóspede de 5 estrelas! ${n} foi pontual, comunicou de forma clara e deixou o ${c} em ótimo estado. Esperamos voltar a recebê-lo em breve.`,
    en: (n, c) => `A 5-star guest! ${n} was punctual, communicated clearly and left ${c} in great condition. We hope to welcome them back soon.`,
  },
  {
    pt: (n, c) => `Recomendamos vivamente ${n}. Estadia sem qualquer problema, casa deixada limpa e organizada e comunicação sempre rápida e cordial. As portas do ${c} estão sempre abertas!`,
    en: (n, c) => `We highly recommend ${n}. A trouble-free stay, the house was left clean and organised and communication was always quick and polite. ${c}'s doors are always open!`,
  },
];

function nota(n: string) {
  return {
    pt: `Olá ${n}, obrigado pela estadia e por ter cuidado tão bem da casa. Foi um prazer recebê-lo. Volte sempre! Bruno`,
    en: `Hi ${n}, thank you for staying with us and for taking such good care of the house. It was a pleasure to host you. Hope to see you again! Bruno`,
  };
}

function Bloco({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-cinza">{titulo}</span>
        <Copiar texto={texto} rotulo="Copiar" />
      </div>
      <p className="mt-1 rounded-md bg-white p-3 text-sm">{texto}</p>
    </div>
  );
}

export default function AvaliacaoHospede({ reserva: r }: { reserva: Reserva }) {
  if (r.cancelada || !r.checkout) return null;
  const nome = (r.hospede ?? "").trim().split(/\s+/)[0];
  if (!nome || /^h[oó]spede$/i.test(nome)) return null;
  const casa = r.al ?? "alojamento";
  const m = MODELOS[Math.abs(r.id) % MODELOS.length];
  const n = nota(nome);
  return (
    <div className="mt-6 rounded-lg bg-pedra/60 p-4">
      <span className="text-xs font-semibold uppercase tracking-wider text-cinza">
        Avaliação do hóspede{r.plataforma ? ` (${r.plataforma})` : ""}
      </span>
      <Bloco titulo="Avaliação pública — português" texto={m.pt(nome, casa)} />
      <Bloco titulo="Avaliação pública — inglês" texto={m.en(nome, casa)} />
      <Bloco titulo="Nota privada para o hóspede — português" texto={n.pt} />
      <Bloco titulo="Nota privada para o hóspede — inglês" texto={n.en} />
    </div>
  );
}
