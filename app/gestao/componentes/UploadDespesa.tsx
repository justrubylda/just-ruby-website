"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { criarDespesasUploadAcao } from "../acoes-contas";
import { comprimirImagem } from "./comprimirImagem";
import { digitalizarDocumento } from "./digitalizarDocumento";
import { lerQrNoBrowser } from "./lerQrNoBrowser";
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

    // Cada ficheiro é enviado para o Blob e, logo a seguir, tem já a sua despesa criada — um a
    // um, não só no fim do ciclo todo. Assim, se um envio a meio falhar (ligação cai, telemóvel
    // perde sinal), os ficheiros já enviados antes dele já ficam com despesa associada, em vez
    // de ficarem "órfãos" no Blob sem nunca mais aparecerem em Despesas.
    let totalCriadas = 0;
    let totalDuplicadas = 0;
    let falhas = 0;
    for (const original of ficheiros) {
      setAEnviar(
        ficheiros.length > 1
          ? `A enviar ${totalCriadas + totalDuplicadas + falhas + 1} de ${ficheiros.length}…`
          : "A enviar…",
      );
      try {
        // O QR da AT lê-se na foto original, antes de a reduzir (depois fica pequeno demais).
        const qr = await lerQrNoBrowser(original);
        // Endireita a folha automaticamente (se a encontrar) antes de comprimir.
        const ficheiro = await comprimirImagem(await digitalizarDocumento(original));
        const pasta = new Date().toISOString().slice(0, 7);
        const blob = await upload(`faturas-despesas/${pasta}/${Date.now()}-${nomeSeguro(ficheiro.name)}`, ficheiro, {
          access: "private",
          handleUploadUrl: "/api/gestao/upload-despesa",
        });
        const fd = new FormData();
        fd.set("ficheiros", JSON.stringify([{ caminho: blob.pathname, nome: original.name, qr }]));
        const r = await criarDespesasUploadAcao(fd);
        totalCriadas += r.criadas;
        totalDuplicadas += r.duplicadas;
      } catch (err) {
        falhas++;
        setErro(
          (err as Error).message ||
            `Não consegui enviar "${original.name}". Os outros ficheiros já enviados ficaram guardados — tente este outra vez.`,
        );
      }
    }
    setAEnviar(null);
    if (totalCriadas > 0 || totalDuplicadas > 0) {
      if (totalDuplicadas > 0) {
        window.alert(
          totalCriadas > 0
            ? `${totalCriadas} despesa(s) nova(s) criada(s). ${totalDuplicadas} fatura(s) já tinha(m) sido carregada(s) antes — não ficaram duplicadas.`
            : "Esta fatura já tinha sido carregada antes — não foi criada despesa duplicada.",
        );
      }
      router.push(`/gestao/despesas?ano=Todos&estado=Pendente`);
      router.refresh();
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
