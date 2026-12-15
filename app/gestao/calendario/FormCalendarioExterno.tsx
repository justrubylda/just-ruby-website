"use client";

import { useActionState } from "react";
import { juntarCalendarioAcao } from "../acoes";
import { botao, campo, rotulo } from "../componentes/ui";

// Juntar o calendário (link iCal de exportação) de outra app: Vrbo, Google, outro Booking…
export default function FormCalendarioExterno({ slug }: { slug: string }) {
  const [erro, acao, aEnviar] = useActionState(juntarCalendarioAcao, null);
  return (
    <form action={acao} className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
      <input type="hidden" name="slug" value={slug} />
      <label className="block">
        <span className={rotulo}>App</span>
        <input name="nome" required maxLength={40} list={`apps-${slug}`} placeholder="Vrbo" className={campo} />
        <datalist id={`apps-${slug}`}>
          <option value="Vrbo" />
          <option value="Booking" />
          <option value="Airbnb" />
          <option value="Google" />
        </datalist>
      </label>
      <label className="block">
        <span className={rotulo}>Link de exportação do calendário (iCal / .ics)</span>
        <input name="url" required inputMode="url" autoComplete="off" placeholder="https://… ou webcal://…" className={campo} />
      </label>
      <button className={botao} disabled={aEnviar}>
        {aEnviar ? "A experimentar…" : "Juntar"}
      </button>
      {erro && (
        <p role="alert" className="text-sm font-semibold text-[#8a2b1f] sm:col-span-3">
          {erro}
        </p>
      )}
    </form>
  );
}
