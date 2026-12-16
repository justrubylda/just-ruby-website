"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MENU, SEPARADORES, grupoAtivo, paginaAtiva } from "./menu";

// Separadores do cabeçalho, como no Airbnb: Hoje, Calendário, Anúncios, Mensagens… (computador).
export default function Nav() {
  const p = usePathname();
  const atual = grupoAtivo(p);
  return (
    <nav className="hidden min-w-0 flex-1 justify-center md:flex" aria-label="Gestão">
      <ul className="flex gap-1 overflow-x-auto whitespace-nowrap">
        {SEPARADORES.map((g) => {
          const ativo = atual?.id === g.id;
          return (
            <li key={g.id}>
              <Link
                href={g.paginas[0].href}
                aria-current={ativo ? "true" : undefined}
                className={`block px-3 py-2 text-sm transition-colors ${
                  ativo ? "font-semibold text-xisto underline decoration-2 underline-offset-[10px]" : "text-cinza hover:text-xisto"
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

// Botão "Menu" (☰) e painel lateral com todas as páginas, como o menu do Airbnb.
export function MenuLateral({ sair }: { sair: () => Promise<void> }) {
  const p = usePathname();
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto]);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label="Abrir o menu"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 hover:bg-black/10"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fechar o menu" className="absolute inset-0 bg-black/30" onClick={() => setAberto(false)} />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col overflow-y-auto bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl">Menu</h2>
              <button
                type="button"
                onClick={() => setAberto(false)}
                aria-label="Fechar"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/5 hover:bg-black/10"
              >
                ✕
              </button>
            </div>
            <Link href="/gestao/reservas/nova" onClick={() => setAberto(false)} className="mt-5 block rounded-xl bg-[#f6f4f0] p-4 hover:bg-[#efe9df]">
              <span className="block font-semibold">+ Nova reserva</span>
              <span className="block text-sm text-cinza">Reserva direta, por telefone ou WhatsApp.</span>
            </Link>
            <div className="mt-4 space-y-5">
              {MENU.map((g) => (
                <section key={g.id}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-cinza">{g.label}</h3>
                  <ul className="mt-1">
                    {g.paginas.map((i) => (
                      <li key={i.href}>
                        <Link
                          href={i.href}
                          onClick={() => setAberto(false)}
                          className={`flex items-center justify-between rounded-md px-2 py-2 hover:bg-black/5 ${
                            paginaAtiva(i.href, p) ? "font-semibold" : ""
                          }`}
                        >
                          {i.label}
                          <span aria-hidden="true" className="text-cinza">›</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div className="mt-6 flex items-center gap-4 border-t border-black/10 pt-4 text-sm">
              <Link href="/" onClick={() => setAberto(false)} className="font-semibold underline underline-offset-4">
                Ver o site
              </Link>
              <form action={sair}>
                <button className="font-semibold underline underline-offset-4">Sair</button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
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
