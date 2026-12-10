"use client";

import { useActionState, useState } from "react";
import { colarEmailReservaAcao } from "../acoes-email";
import { botaoSec, campo } from "./ui";

/** Colar o texto do email "Reserva confirmada" do Airbnb para preencher a reserva. */
export default function ColarEmail({ aberto = false }: { aberto?: boolean }) {
  const [erro, acao, aLer] = useActionState(colarEmailReservaAcao, null);
  const [mostrar, setMostrar] = useState(aberto);
  if (!mostrar)
    return (
      <button type="button" onClick={() => setMostrar(true)} className="text-sm font-semibold underline">
        Colar um email de reserva
      </button>
    );
  return (
    <form action={acao} className="space-y-2">
      <label className="block text-sm">
        Copie o email da reserva (Airbnb, Booking ou outra plataforma), com assunto e texto todo, e cole aqui:
        <textarea name="email" rows={5} className={campo} placeholder="Nova reserva confirmada! …" />
      </label>
      {erro && <p className="text-sm font-semibold text-[#8a2b1f]">{erro}</p>}
      <button className={botaoSec} disabled={aLer}>
        {aLer ? "A ler…" : "Preencher a partir do email"}
      </button>
    </form>
  );
}
