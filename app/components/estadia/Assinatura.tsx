"use client";

import { useEffect, useRef } from "react";

// Quadro para assinar com o dedo ou o rato. Desenha numa tela de tamanho fixo (600×200) para a
// imagem gravada ficar pequena, seja qual for o ecrã; devolve um PNG (data URL) a cada traço.

const W = 600;
const H = 200;

export default function Assinatura({
  valor,
  onChange,
  rotuloLimpar,
  rotuloQuadro,
  invalido,
}: {
  valor: string;
  onChange: (png: string) => void;
  rotuloLimpar: string;
  rotuloQuadro: string;
  invalido?: boolean;
}) {
  const tela = useRef<HTMLCanvasElement>(null);
  const aDesenhar = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);

  // valor vazio apaga o quadro; ao voltar a este passo, volta a mostrar a assinatura já feita
  useEffect(() => {
    const ctx = tela.current?.getContext("2d");
    if (!ctx) return;
    if (!valor) {
      ctx.clearRect(0, 0, W, H);
      return;
    }
    if (aDesenhar.current) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(img, 0, 0, W, H);
    };
    img.src = valor;
  }, [valor]);

  const ponto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const traco = (de: { x: number; y: number }, a: { x: number; y: number }) => {
    const ctx = tela.current?.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(de.x, de.y);
    ctx.lineTo(a.x, a.y);
    ctx.stroke();
  };

  return (
    <div>
      <canvas
        ref={tela}
        width={W}
        height={H}
        aria-label={rotuloQuadro}
        aria-invalid={invalido || undefined}
        tabIndex={0}
        className="block aspect-[3/1] w-full touch-none rounded-sm border border-dashed border-xisto/40 bg-white aria-[invalid=true]:border-solid aria-[invalid=true]:border-[#9a2b1f] aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-[#9a2b1f]"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          aDesenhar.current = true;
          const p = ponto(e);
          ultimo.current = p;
          traco(p, { x: p.x + 0.1, y: p.y + 0.1 });
        }}
        onPointerMove={(e) => {
          if (!aDesenhar.current || !ultimo.current) return;
          const p = ponto(e);
          traco(ultimo.current, p);
          ultimo.current = p;
        }}
        onPointerUp={() => {
          if (!aDesenhar.current) return;
          aDesenhar.current = false;
          ultimo.current = null;
          const png = tela.current?.toDataURL("image/png");
          if (png) onChange(png);
        }}
        onPointerCancel={() => {
          aDesenhar.current = false;
          ultimo.current = null;
        }}
      />
      <button type="button" onClick={() => onChange("")} className="mt-2 text-sm font-semibold text-ouro-escuro underline underline-offset-4">
        {rotuloLimpar}
      </button>
    </div>
  );
}
