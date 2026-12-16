"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Barra em baixo no telemóvel, como na app do Airbnb: Hoje, Calendário, Anúncios, Mensagens, Menu.

const I = {
  hoje: "M6 3h12v18l-6-4-6 4z",
  calendario: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  anuncios: "M5 4h14v16H5zM5 9h14",
  mensagens: "M4 5h16v11H9l-5 4z",
  menu: "M4 7h16M4 12h16M4 17h16",
};

const ITENS = [
  { href: "/gestao", label: "Hoje", icone: I.hoje, ativo: (p: string) => p === "/gestao" },
  {
    href: "/gestao/calendarios",
    label: "Calendário",
    icone: I.calendario,
    ativo: (p: string) => ["/gestao/calendarios", "/gestao/disponibilidade", "/gestao/calendario", "/gestao/precos"].some((x) => p.startsWith(x)),
  },
  { href: "/gestao/anuncios", label: "Anúncios", icone: I.anuncios, ativo: (p: string) => p.startsWith("/gestao/anuncios") },
  {
    href: "/gestao/mensagens",
    label: "Mensagens",
    icone: I.mensagens,
    ativo: (p: string) => p.startsWith("/gestao/mensagens") || p.startsWith("/gestao/pedidos"),
  },
  { href: "/gestao/menu", label: "Menu", icone: I.menu, ativo: (p: string) => p.startsWith("/gestao/menu") },
];

export default function BarraBaixo() {
  const p = usePathname();
  return (
    <nav
      aria-label="Atalhos"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="grid grid-cols-5">
        {ITENS.map((i) => {
          const ativo = i.ativo(p);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={ativo ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[0.7rem] ${ativo ? "font-semibold text-[#e0115f]" : "text-cinza"}`}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                  <path d={i.icone} />
                </svg>
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
