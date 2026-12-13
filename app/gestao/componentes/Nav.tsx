"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MENU, grupoAtivo, paginaAtiva } from "./menu";

// Linha de cima (no cabeçalho escuro): os grupos.
export default function Nav() {
  const p = usePathname();
  const atual = grupoAtivo(p);
  return (
    <nav className="mx-auto w-full max-w-6xl overflow-x-auto px-2 sm:px-4" aria-label="Gestão">
      <ul className="flex gap-1 whitespace-nowrap pt-3">
        {MENU.map((g) => {
          const ativo = atual?.id === g.id;
          return (
            <li key={g.id}>
              <Link
                href={g.paginas[0].href}
                aria-current={ativo ? "true" : undefined}
                className={`block rounded-t-md px-3 py-2.5 text-sm font-semibold transition-colors sm:px-4 ${
                  ativo ? "bg-[#f6f4f0] text-xisto" : "text-nevoa hover:text-white"
                }`}
              >
                {g.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// Linha de baixo (na zona clara): as páginas do grupo aberto.
export function SubNav() {
  const p = usePathname();
  const g = grupoAtivo(p);
  if (!g || g.paginas.length < 2) return null;
  return (
    <nav className="border-b border-black/10 print:hidden" aria-label={g.label}>
      <ul className="mx-auto flex w-full max-w-6xl gap-1 overflow-x-auto whitespace-nowrap px-2 py-2 sm:px-4">
        {g.paginas.map((i) => {
          const ativo = paginaAtiva(i.href, p);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={ativo ? "page" : undefined}
                className={`block rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                  ativo ? "bg-preto text-white" : "text-cinza hover:bg-black/5 hover:text-xisto"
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
