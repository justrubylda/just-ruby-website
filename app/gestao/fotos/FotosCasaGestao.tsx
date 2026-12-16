"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { alternarFotoAcao, apagarFotoAcao, legendaFotoAcao, moverFotoAcao, ordenarFotosAcao, registarFotosAcao } from "../acoes-fotos";
import { comprimirImagem } from "../componentes/comprimirImagem";
import { botao, botaoSec, campo, cartao, rotulo } from "../componentes/ui";
import type { FotoGestao } from "@/app/lib/fotos";

function nomeSeguro(nome: string) {
  return nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80);
}

const mini = "rounded border border-black/10 bg-white px-2 py-1 text-xs font-semibold hover:border-ouro disabled:opacity-40";

export default function FotosCasaGestao({ casa, nome, fotos: fotosServidor }: { casa: string; nome: string; fotos: FotoGestao[] }) {
  // ordem local, para a foto mudar de lugar enquanto se arrasta
  const [fotos, setFotos] = useState(fotosServidor);
  const [anterior, setAnterior] = useState(fotosServidor);
  if (anterior !== fotosServidor) {
    setAnterior(fotosServidor);
    setFotos(fotosServidor);
  }
  const [arrastar, setArrastar] = useState<number | null>(null);
  const ordemInicial = useRef<string>("");
  const [zoom, setZoom] = useState<number | null>(null);
  const id = useId();
  const router = useRouter();
  const [aEnviar, setAEnviar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [legenda, setLegenda] = useState("");
  const [editar, setEditar] = useState<number | null>(null);
  const [pendente, comecar] = useTransition();

  // Arrastar com o dedo ou o rato (pointer events: funciona no telemóvel, ao contrário do drag & drop do HTML).
  function inicioArrastar(e: React.PointerEvent, fid: number) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ordemInicial.current = fotos.map((f) => f.id).join(",");
    setArrastar(fid);
  }
  function moverArrastar(e: React.PointerEvent) {
    if (arrastar === null) return;
    const alvo = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-foto]");
    const sobre = alvo ? Number(alvo.dataset.foto) : null;
    if (sobre === null || sobre === arrastar) return;
    setFotos((lista) => {
      const de = lista.findIndex((f) => f.id === arrastar);
      const para = lista.findIndex((f) => f.id === sobre);
      if (de < 0 || para < 0) return lista;
      const nova = [...lista];
      const [f] = nova.splice(de, 1);
      nova.splice(para, 0, f);
      return nova;
    });
  }
  function fimArrastar() {
    if (arrastar === null) return;
    setArrastar(null);
    const ids = fotos.map((f) => f.id);
    if (ids.join(",") !== ordemInicial.current) fazer(() => ordenarFotosAcao(casa, ids));
  }

  const fotoZoom = zoom === null ? null : fotos.findIndex((f) => f.id === zoom);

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
    <section id={casa} className={`${cartao} scroll-mt-24`}>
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

      <p className="mt-3 text-xs text-cinza">Para mudar a ordem, carregue em ⠿ e arraste a foto. Toque na foto para a ver em grande.</p>
      <ul className={`mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 ${pendente ? "opacity-60" : ""}`}>
        {fotos.map((f, i) => (
          <li key={f.id} data-foto={f.id} className={`overflow-hidden rounded-md border ${arrastar === f.id ? "scale-95 ring-2 ring-ouro" : ""} ${f.visivel ? "border-black/10" : "border-dashed border-black/20 opacity-50"}`}>
            <div className="relative aspect-[4/3] bg-black/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.src} alt={f.alt} loading="lazy" onClick={() => setZoom(f.id)} className="h-full w-full cursor-zoom-in object-cover" />
              <button
                type="button"
                aria-label="Arrastar para mudar a ordem"
                onPointerDown={(e) => inicioArrastar(e, f.id)}
                onPointerMove={moverArrastar}
                onPointerUp={fimArrastar}
                onPointerCancel={fimArrastar}
                className="absolute right-1 top-1 cursor-grab touch-none rounded bg-white/90 px-2 py-1 text-lg leading-none shadow active:cursor-grabbing"
              >
                ⠿
              </button>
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
      {fotoZoom !== null && fotoZoom >= 0 && (
        <Zoom
          key={zoom}
          fotos={fotos}
          indice={fotoZoom}
          mudar={(i) => setZoom(fotos[(i + fotos.length) % fotos.length].id)}
          fechar={() => setZoom(null)}
        />
      )}
    </section>
  );
}

/** Foto em grande, com zoom: tocar/clicar amplia (e arrasta-se para ver o resto), ← → mudam de foto. */
function Zoom({ fotos, indice, mudar, fechar }: { fotos: FotoGestao[]; indice: number; mudar: (i: number) => void; fechar: () => void }) {
  const [ampliado, setAmpliado] = useState(false);
  const f = fotos[indice];
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
      if (e.key === "ArrowRight") mudar(indice + 1);
      if (e.key === "ArrowLeft") mudar(indice - 1);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [indice, mudar, fechar]);
  const btn = "rounded bg-white/15 px-3 py-2 text-lg font-semibold text-white hover:bg-white/30";
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/95" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between gap-2 p-2 text-sm text-white">
        <span className="truncate">{indice + 1} / {fotos.length} · {f.alt || "(sem descrição)"}</span>
        <div className="flex gap-1">
          <button className={btn} onClick={() => setAmpliado((a) => !a)}>{ampliado ? "−" : "+"}</button>
          <button className={btn} onClick={fechar} aria-label="Fechar">✕</button>
        </div>
      </div>
      <div className="relative flex-1 overflow-auto">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={f.src}
          alt={f.alt}
          onClick={() => setAmpliado((a) => !a)}
          className={ampliado ? "max-w-none cursor-zoom-out" : "mx-auto h-full w-full cursor-zoom-in object-contain"}
          style={ampliado ? { width: "250%" } : undefined}
        />
      </div>
      <div className="flex justify-between p-2">
        <button className={btn} onClick={() => mudar(indice - 1)} aria-label="Foto anterior">←</button>
        <button className={btn} onClick={() => mudar(indice + 1)} aria-label="Foto seguinte">→</button>
      </div>
    </div>
  );
}
