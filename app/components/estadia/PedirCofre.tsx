"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { verCofre } from "@/app/(hospedes)/estadia/acoes";
import { useLingua } from "../guia/Lingua";

// Antes de mostrar o código do cofre, pede o n.º do documento de um dos hóspedes do
// check-in (o site nunca o mostra de volta, por isso quem só tiver o link não o sabe).

const TXT = {
  titulo: {
    pt: "Para ver o código do cofre, escreva o n.º do documento de identificação (passaporte ou cartão) de um dos hóspedes do check-in.",
    en: "To see the key safe code, type the ID number (passport or ID card) of one of the guests in the check-in.",
    es: "Para ver el código de la caja, escriba el n.º del documento de identidad (pasaporte o DNI) de uno de los huéspedes del check-in.",
    fr: "Pour voir le code de la boîte à clés, saisissez le n° de la pièce d’identité (passeport ou carte) d’un des voyageurs de l’enregistrement.",
  },
  campo: { pt: "N.º do documento", en: "ID number", es: "N.º del documento", fr: "N° de la pièce d’identité" },
  ver: { pt: "Ver o código", en: "Show the code", es: "Ver el código", fr: "Voir le code" },
  documento: {
    pt: "O número não corresponde a nenhum hóspede do check-in.",
    en: "This number does not match any guest in the check-in.",
    es: "El número no corresponde a ningún huésped del check-in.",
    fr: "Ce numéro ne correspond à aucun voyageur de l’enregistrement.",
  },
  bloqueado: {
    pt: "Demasiadas tentativas. Tente daqui a 15 minutos ou fale connosco por WhatsApp.",
    en: "Too many attempts. Try again in 15 minutes or message us on WhatsApp.",
    es: "Demasiados intentos. Inténtelo dentro de 15 minutos o escríbanos por WhatsApp.",
    fr: "Trop de tentatives. Réessayez dans 15 minutes ou écrivez-nous sur WhatsApp.",
  },
  outro: {
    pt: "Não foi possível confirmar. Fale connosco por WhatsApp.",
    en: "We could not confirm it. Please message us on WhatsApp.",
    es: "No se ha podido confirmar. Escríbanos por WhatsApp.",
    fr: "Impossible de confirmer. Écrivez-nous sur WhatsApp.",
  },
};

export default function PedirCofre({ token }: { token: string }) {
  const { lingua } = useLingua();
  const router = useRouter();
  const [doc, setDoc] = useState("");
  const [erro, setErro] = useState("");
  const [aEnviar, setAEnviar] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setAEnviar(true);
    setErro("");
    const r = await verCofre(token, doc);
    setAEnviar(false);
    if (r.ok) return router.refresh();
    setErro(TXT[r.erro === "documento" ? "documento" : r.erro === "bloqueado" ? "bloqueado" : "outro"][lingua]);
  }

  return (
    <form onSubmit={enviar} className="border border-dashed border-ouro bg-pedra p-5">
      <p>{TXT.titulo[lingua]}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          {TXT.campo[lingua]}
          <input
            value={doc}
            onChange={(e) => setDoc(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            className="w-60 rounded-sm border border-black/20 bg-white px-3 py-2.5 text-base uppercase"
          />
        </label>
        <button disabled={aEnviar} className="rounded-sm bg-ouro px-5 py-2.5 font-semibold text-preto hover:bg-ouro-claro disabled:opacity-60">
          {TXT.ver[lingua]}
        </button>
      </div>
      {erro && (
        <p role="alert" className="mt-3 font-semibold text-[#9a2b1f]">
          {erro}
        </p>
      )}
    </form>
  );
}
