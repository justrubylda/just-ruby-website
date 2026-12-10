"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { alternarFotoAcao, apagarFotoAcao, legendaFotoAcao, moverFotoAcao, registarFotosAcao } from "../acoes-fotos";
import { comprimirImagem } from "../componentes/comprimirImagem";
import { botao, botaoSec, campo, cartao, rotulo } from "../componentes/ui";
import type { FotoGestao } from "@/app/lib/fotos";

function nomeSeguro(nome: string) {
  return nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80);
}

const mini = "rounded border border-black/10 bg-white px-2 py-1 text-xs font-semibold hover:border-ouro disabled:opacity-40";

export default function FotosCasaGestao({ casa, nome, fotos }: { casa: string; nome: string; fotos: FotoGestao[] }) {
  const id = useId();
  const router = useRouter();
  const [aEnviar, setAEnviar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [legenda, setLegenda] = useState("");
  const [editar, setEditar] = useState<number | null>(null);
  const [pendente, comecar] = useTransition();

  const visiveis = fotos.filter((f) => f.visivel).length;
  const noCartao = fotos.filter((f) => f.visivel && f.cartao).length;

  const fazer = (fn: () => Promise<unknown>) =>
    comecar(async () => {
      setErro(null);
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setErro((e as Error).message);
      }
    });

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const ficheiros = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!ficheiros.length) return;
    setErro(null);
    const caminhos: string[] = [];
    try {
      for (const [i, original] of ficheiros.entries()) {
        setAEnviar(ficheiros.length > 1 ? `A enviar ${i + 1} de ${ficheiros.length}…` : "A enviar…");
        const ficheiro = await comprimirImagem(original, 2400, 0.85);
        const blob = await upload(`fotos-site/${casa}/${Date.now()}-${nomeSeguro(ficheiro.name)}`, ficheiro, {
          access: "private",
          handleUploadUrl: "/api/gestao/upload-foto",
        });
        caminhos.push(blob.pathname);
      }
      await registarFotosAcao(casa, caminhos, legenda);
      setLegenda("");
      router.refresh();
    } catch (err) {
      setErro((err as Error).message || "Não consegui enviar a foto. Tente outra vez.");
    } finally {
      setAEnviar(null);
    }
  }

  return (
    <section className={cartao}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">{nome}</h2>
          <p className="text-sm text-cinza">
            {visiveis} de {fotos.length} no site · a 1.ª é a capa · cartão da página inicial:{" "}
            {noCartao ? `${noCartao} escolhida(s)` : "automático"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className={rotulo}>Descrição das fotos novas (opcional)</span>
            <input value={legenda} onChange={(e) => setLegenda(e.target.value)} placeholder="Ex.: Piscina ao fim da tarde" className={campo} />
          </label>
          <label htmlFor={id} className={`${botao} cursor-pointer ${aEnviar ? "pointer-events-none opacity-50" : ""}`}>
            {aEnviar ?? "📷 Carregar fotos"}
          </label>
          <input id={id} type="file" accept="image/*" multiple className="hidden" onChange={aoEscolher} disabled={Boolean(aEnviar)} />
          {/* Sem "image/*", o Android abre o explorador de ficheiros (com OneDrive, Google Drive…) em vez da galeria. */}
          <label htmlFor={`${id}-od`} className={`${botaoSec} cursor-pointer ${aEnviar ? "pointer-events-none opacity-50" : ""}`}>
            ☁️ OneDrive / ficheiros
          </label>
          <input id={`${id}-od`} type="file" accept=".jpg,.jpeg,.png,.webp,.heic" multiple className="hidden" onChange={aoEscolher} disabled={Boolean(aEnviar)} />
          <a href="https://onedrive.live.com/" target="_blank" rel="noopener noreferrer" className={`${botaoSec}`}>
            Abrir o OneDrive
          </a>
        </div>
      </div>
      {erro && <p className="mt-2 text-sm text-[#8a2b1f]">{erro}</p>}

      <ul className={`mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 ${pendente ? "opacity-60" : ""}`}>
        {fotos.map((f, i) => (
          <li key={f.id} className={`overflow-hidden rounded-md border ${f.visivel ? "border-black/10" : "border-dashed border-black/20 opacity-50"}`}>
            <div className="relative aspect-[4/3] bg-black/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.src} alt={f.alt} loading="lazy" className="h-full w-full object-cover" />
              <div className="absolute left-1 top-1 flex gap-1 text-[0.7rem] font-semibold">
                {f.visivel && fotos.filter((x) => x.visivel)[0]?.id === f.id && <span className="rounded bg-ouro px-1.5 py-0.5 text-preto">Capa</span>}
                {f.cartao && f.visivel && <span className="rounded bg-preto/70 px-1.5 py-0.5 text-white">Cartão</span>}
                {!f.visivel && <span className="rounded bg-white px-1.5 py-0.5">Escondida</span>}
                {f.carregada && <span className="rounded bg-white/85 px-1.5 py-0.5">Nova</span>}
              </div>
            </div>
            <div className="space-y-1.5 p-2">
              <p className="line-clamp-2 min-h-[2.5em] text-xs text-cinza">{f.alt || "(sem descrição)"}</p>
              <div className="flex flex-wrap gap-1">
                <button className={mini} disabled={pendente} onClick={() => fazer(() => alternarFotoAcao(f.id, "visivel"))}>
                  {f.visivel ? "Esconder" : "Mostrar"}
                </button>
                <button className={mini} disabled={pendente || i === 0} onClick={() => fazer(() => moverFotoAcao(f.id, "capa"))}>
                  Capa
                </button>
                <button className={mini} disabled={pendente || i === 0} onClick={() => fazer(() => moverFotoAcao(f.id, "cima"))} aria-label="Mover para trás">
                  ←
                </button>
                <button className={mini} disabled={pendente || i === fotos.length - 1} onClick={() => fazer(() => moverFotoAcao(f.id, "baixo"))} aria-label="Mover para a frente">
                  →
                </button>
                <button className={mini} disabled={pendente} onClick={() => fazer(() => alternarFotoAcao(f.id, "cartao"))}>
                  {f.cartao ? "Tirar do cartão" : "No cartão"}
                </button>
                <button className={mini} onClick={() => setEditar(editar === f.id ? null : f.id)}>
                  Descrição
                </button>
                {f.carregada && (
                  <button
                    className={`${mini} text-[#8a2b1f]`}
                    disabled={pendente}
                    onClick={() => window.confirm("Apagar esta foto de vez?") && fazer(() => apagarFotoAcao(f.id))}
                  >
                    Apagar
                  </button>
                )}
              </div>
              {editar === f.id && (
                <form
                  action={(fd) => fazer(async () => { await legendaFotoAcao(fd); setEditar(null); })}
                  className="space-y-1 pt-1"
                >
                  <input type="hidden" name="id" value={f.id} />
                  {(["alt", "en", "es", "fr"] as const).map((k) => (
                    <input key={k} name={k} defaultValue={f[k]} placeholder={{ alt: "Português", en: "Inglês (vazio = PT)", es: "Espanhol (vazio = PT)", fr: "Francês (vazio = PT)" }[k]} className={`${campo} text-xs`} />
                  ))}
                  <button className={`${botaoSec} text-xs`}>Guardar descrição</button>
                </form>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
