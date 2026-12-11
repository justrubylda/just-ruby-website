"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// Conta as visitas ao site público, de forma anónima: sem cookies e sem guardar o IP.
// Envia só a página vista e de onde a pessoa veio (o site anterior). Os números aparecem
// em /gestao/visitas. A gestão e as páginas dos hóspedes (guia, estadia) não contam.
const FORA = /^\/(gestao|guia|estadia|api)(\/|$)/;

export default function ContadorVisitas() {
  const caminho = usePathname();
  const ultimo = useRef<string | null>(null);

  useEffect(() => {
    if (!caminho || FORA.test(caminho) || ultimo.current === caminho) return;
    const primeira = ultimo.current === null;
    ultimo.current = caminho;
    // O site anterior só interessa na primeira página da visita (depois é o próprio site).
    const origem = primeira ? document.referrer : "";
    const corpo = JSON.stringify({ caminho, origem });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/visita", new Blob([corpo], { type: "application/json" }));
      } else {
        fetch("/api/visita", { method: "POST", body: corpo, keepalive: true }).catch(() => {});
      }
    } catch {
      // contar visitas nunca pode estragar a página
    }
  }, [caminho]);

  return null;
}
