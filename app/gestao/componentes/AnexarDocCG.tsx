"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { anexarFicheiroCGAcao, apagarFicheiroCGAcao } from "../acoes";

function nomeSeguro(nome: string) {
  return nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_");
}

/**
 * Anexa (ou mostra/apaga) o ficheiro da fatura ou do recibo emitidos no CentralGest Cloud,
 * guardado junto da reserva. "campo" é "fatura" ou "recibo"; "doc" é o nº do documento (só
 * para o nome do ficheiro e da ligação). Mostra-se junto do campo Nº Fatura/Nº Recibo em
 * FormReserva, só quando a reserva já existe e tem um nº de documento.
 */
export default function AnexarDocCG({
  reservaId,
  campo,
  doc,
  ficheiro,
}: {
  reservaId: number;
  campo: "fatura" | "recibo";
  doc: string;
  ficheiro: string | null | undefined;
}) {
  const id = useId();
  const router = useRouter();
  const [aEnviar, setAEnviar] = useState(false);
  const [aApagar, setAApagar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const caminho = ficheiro?.startsWith("blob:") ? ficheiro.slice(5) : null;

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const ficheiro = e.target.files?.[0];
    e.target.value = "";
    if (!ficheiro) return;
    setErro(null);
    setAEnviar(true);
    try {
      const pasta = new Date().toISOString().slice(0, 7);
      const blob = await upload(`faturas-cg/${pasta}/${Date.now()}-${nomeSeguro(ficheiro.name)}`, ficheiro, {
        access: "private",
        handleUploadUrl: "/api/gestao/upload-doc-cg",
      });
      const fd = new FormData();
      fd.set("id", String(reservaId));
      fd.set("campo", campo);
      fd.set("caminho", blob.pathname);
      await anexarFicheiroCGAcao(fd);
      router.refresh();
    } catch (err) {
      setErro((err as Error).message || "Não consegui enviar o ficheiro. Tente outra vez.");
    } finally {
      setAEnviar(false);
    }
  }

  async function apagar() {
    if (!caminho) return;
    setAApagar(true);
    try {
      const fd = new FormData();
      fd.set("id", String(reservaId));
      fd.set("campo", campo);
      fd.set("caminho", caminho);
      await apagarFicheiroCGAcao(fd);
      router.refresh();
    } finally {
      setAApagar(false);
    }
  }

  if (caminho) {
    const nome = caminho.split("/").pop() || doc;
    return (
      <div className="mt-1 flex items-center gap-2 text-xs">
        <a
          href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(caminho)}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-md bg-[#e3f1e5] px-2 py-1 font-semibold text-[#1f5f2b] hover:underline"
          title={nome}
        >
          📎 Ver {campo === "fatura" ? "fatura" : "recibo"}
        </a>
        <button
          type="button"
          onClick={apagar}
          disabled={aApagar}
          className="text-cinza hover:text-[#8a2b1f] disabled:opacity-50"
          title="Apagar ficheiro"
        >
          {aApagar ? "a apagar…" : "🗑"}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-1 text-xs">
      <label
        htmlFor={id}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border border-black/15 px-2 py-1 font-semibold text-cinza hover:border-black/40 ${
          aEnviar ? "pointer-events-none opacity-50" : ""
        }`}
      >
        {aEnviar ? "a enviar…" : "📎 Anexar ficheiro"}
      </label>
      <input
        id={id}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={aoEscolher}
        disabled={aEnviar}
      />
      {erro && <p className="mt-0.5 text-[#8a2b1f]">{erro}</p>}
    </div>
  );
}
