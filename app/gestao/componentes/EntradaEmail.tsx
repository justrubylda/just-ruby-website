"use client";

import { useActionState, useState } from "react";
import { configurarMailtrapAcao, desligarMailtrapAcao, segredoMailtrapAcao } from "../acoes-email";
import { botaoSec, campo } from "./ui";

type Estado = { chave: boolean; endereco: string | null; ultima: string | null; erro: string | null; segredo: boolean; codigo?: string };

const hora = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

/** Receção automática dos emails de reserva por reencaminhamento (regra do Outlook → Mailtrap → site). */
export default function EntradaEmail({ estado }: { estado: Estado }) {
  const [erroChave, acaoChave, aLigar] = useActionState(configurarMailtrapAcao, null);
  const [erroSeg, acaoSeg, aGuardar] = useActionState(segredoMailtrapAcao, null);
  const [copiado, setCopiado] = useState(false);

  if (!estado.endereco)
    return (
      <details className="rounded-md bg-black/[0.03] p-3 text-sm" open={Boolean(erroChave)}>
        <summary className="cursor-pointer font-semibold">Receber os emails de reserva sozinho (reencaminhamento)</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-cinza">
          <li>Crie uma conta gratuita em mailtrap.io (com o email da empresa).</li>
          <li>Em Settings → API Tokens, crie um token com acesso de administrador (Admin) à conta.</li>
          <li>Cole-o aqui: o site cria o endereço de receção e o aviso automático.</li>
        </ol>
        <form action={acaoChave} className="mt-3 flex flex-wrap gap-2">
          <input name="token" type="password" autoComplete="off" placeholder="API token do Mailtrap" className={`${campo} max-w-sm`} />
          <button className={botaoSec} disabled={aLigar}>
            {aLigar ? "A ligar…" : "Ligar"}
          </button>
        </form>
        {erroChave && <p className="mt-2 text-[#8a2b1f]">{erroChave}</p>}
      </details>
    );

  return (
    <div className="space-y-2 rounded-md bg-black/[0.03] p-3 text-sm">
      <p>
        <span className="font-semibold">Reencaminhamento ligado.</span> Endereço de receção:{" "}
        <code className="break-all">{estado.endereco}</code>{" "}
        <button
          type="button"
          className="text-xs underline"
          onClick={() => {
            navigator.clipboard?.writeText(estado.endereco ?? "").then(() => setCopiado(true), () => {});
          }}
        >
          {copiado ? "copiado" : "copiar"}
        </button>
      </p>
      <p className="text-cinza">
        No Outlook (Definições → Correio → Regras): os emails do Airbnb, do Booking e de outras plataformas com
        &quot;reserva&quot; no assunto são <b>redirecionados</b> para este endereço.
        {estado.ultima ? ` Último email recebido: ${hora(estado.ultima)}.` : " Ainda não chegou nenhum email."}
      </p>
      {estado.erro && <p className="text-[#8a2b1f]">Último erro: {estado.erro}</p>}
      {!estado.segredo && (
        <form action={acaoSeg} className="flex flex-wrap gap-2">
          <input name="segredo" type="password" autoComplete="off" placeholder="Signing secret do webhook" className={`${campo} max-w-sm`} />
          <button className={botaoSec} disabled={aGuardar}>
            Guardar
          </button>
          {erroSeg && <p className="w-full text-[#8a2b1f]">{erroSeg}</p>}
        </form>
      )}
      {estado.codigo && (
        <p className="text-xs text-cinza">
          Código da tarefa do Claude que põe a categoria &quot;Tratado - Claude - Reserva&quot; no Outlook: <code>{estado.codigo}</code>
        </p>
      )}
      <form action={desligarMailtrapAcao}>
        <button className="text-xs text-cinza underline">Desligar o reencaminhamento</button>
      </form>
    </div>
  );
}
