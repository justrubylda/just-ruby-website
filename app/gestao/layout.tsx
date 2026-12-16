import type { Metadata } from "next";
import Link from "next/link";
import { sair } from "./acoes";
import { temSessao } from "./lib/acesso";
import Nav, { MenuLateral, SubNav } from "./componentes/Nav";
import BarraBaixo from "./componentes/BarraBaixo";

export const metadata: Metadata = {
  title: { absolute: "Gestão · JUST RUBY" },
  robots: { index: false, follow: false },
};

export default async function GestaoLayout({ children }: { children: React.ReactNode }) {
  const logado = await temSessao();
  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#f6f4f0] print:bg-white text-[0.95rem] text-xisto">
      <header className="border-b border-black/10 bg-white print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/gestao" className="shrink-0 font-display text-xl tracking-wide text-ouro-escuro">
            JUST RUBY <span className="text-sm text-cinza">· Gestão</span>
          </Link>
          {logado && <Nav />}
          <div className="flex shrink-0 items-center gap-2 text-sm">
            <Link
              href="/"
              className="hidden rounded-full px-3 py-2 font-semibold text-xisto transition-colors hover:bg-black/5 sm:block"
            >
              Ver o site
            </Link>
            {logado && <MenuLateral sair={sair} />}
          </div>
        </div>
      </header>
      {logado && <SubNav />}
      <main className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 print:max-w-none print:p-0 ${logado ? "pb-24 md:pb-6" : ""}`}>{children}</main>
      {logado && <BarraBaixo />}
    </div>
  );
}
