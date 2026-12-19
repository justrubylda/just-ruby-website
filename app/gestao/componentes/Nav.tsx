"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { grupoAtivo, paginaAtiva } from "./menu";

// Botão "← Início" em todas as páginas menos no Início, para voltar sempre aos botões grandes.
export default function VoltarInicio() {
  const p = usePathname();
  if (p === "/gestao") return null;
  return (
    <Link
      href="/gestao"
      className="flex shrink-0 items-center gap-1 rounded-full bg-preto px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rocha"
    >
      <span aria-hidden="true">←</span> Início
    </Link>
  );
}

// Linha de baixo: as páginas do separador aberto.
export function SubNav() {
  const p = usePathname();
  const g = grupoAtivo(p);
  if (!g || g.paginas.length < 2) return null;
  return (
    <nav className="border-b border-black/10 bg-white print:hidden" aria-label={g.label}>
      <ul className="mx-auto flex w-full max-w-6xl gap-1 overflow-x-auto whitespace-nowrap px-2 py-2 sm:px-4">
        {g.paginas.map((i) => {
          const ativo = paginaAtiva(i.href, p);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={ativo ? "page" : undefined}
                className={`block rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                  ativo ? "bg-preto text-white" : "bg-black/5 text-xisto hover:bg-black/10"
                }`}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
