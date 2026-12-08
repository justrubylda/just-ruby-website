"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { criarDespesasUploadAcao } from "../acoes-contas";
import { comprimirImagem } from "./comprimirImagem";
import { digitalizarDocumento } from "./digitalizarDocumento";
import { botao } from "./ui";

function nomeSeguro(nome: string) {
  return nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_");
}

/** Botão "Tirar foto / ficheiro": carrega direto para o Vercel Blob e cria uma despesa
 * "Pendente" por ficheiro, já com a fatura anexada, para o Bruno só completar os dados. */
export default function UploadDespesa({ texto = "📷 Tirar foto / ficheiro" }: { texto?: string }) {
  const id = useId();
  const router = useRouter();
  const [aEnviar, setAEnviar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const idDigitalizar = useId();

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const ficheiros = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!ficheiros.length) return;
    setErro(null);

    const enviados: { caminho: string; nome: string }[] = [];
    try {
      for (const original of ficheiros) {
        setAEnviar(ficheiros.length > 1 ? `A enviar ${enviados.length + 1} de ${ficheiros.length}…` : "A enviar…");
        // Endireita a folha automaticamente (se a encontrar) antes de comprimir.
        const ficheiro = await comprimirImagem(await digitalizarDocumento(original));
        const pasta = new Date().toISOString().slice(0, 7);
        const blob = await upload(`faturas-despesas/${pasta}/${Date.now()}-${nomeSeguro(ficheiro.name)}`, ficheiro, {
          access: "private",
          handleUploadUrl: "/api/gestao/upload-despesa",
        });
        enviados.push({ caminho: blob.pathname, nome: original.name });
      }
      const fd = new FormData();
      fd.set("ficheiros", JSON.stringify(enviados));
      const r = await criarDespesasUploadAcao(fd);
      if (r.duplicadas > 0) {
        window.alert(
          r.criadas > 0
            ? `${r.criadas} despesa(s) nova(s) criada(s). ${r.duplicadas} fatura(s) já tinha(m) sido carregada(s) antes — não ficaram duplicadas.`
            : "Esta fatura já tinha sido carregada antes — não foi criada despesa duplicada.",
        );
      }
      router.push(`/gestao/despesas?ano=Todos&estado=Pendente`);
      router.refresh();
    } catch (err) {
      setErro((err as Error).message || "Não consegui enviar o ficheiro. Tente outra vez.");
    } finally {
      setAEnviar(null);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <div className="flex flex-wrap gap-2">
        <label htmlFor={id} className={`${botao} cursor-pointer ${aEnviar ? "pointer-events-none opacity-50" : ""}`}>
          {aEnviar ?? texto}
        </label>
        <label
          htmlFor={idDigitalizar}
          className={`${botao} cursor-pointer ${aEnviar ? "pointer-events-none opacity-50" : ""}`}
        >
          🖨 Digitalizar
        </label>
      </div>
      <input
        id={id}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="hidden"
        onChange={aoEscolher}
        disabled={Boolean(aEnviar)}
      />
      <input
        id={idDigitalizar}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={aoEscolher}
        disabled={Boolean(aEnviar)}
      />
      {erro && <p className="text-xs text-[#8a2b1f]">{erro}</p>}
    </div>
  );
}
