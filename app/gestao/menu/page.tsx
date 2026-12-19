import Link from "next/link";
import { sair } from "../acoes";
import { exigirSessao } from "../lib/acesso";
import { MENU } from "../componentes/menu";

// Todas as páginas da gestão numa lista, por grupos, com o que faz cada uma.

export default async function Menu() {
  await exigirSessao();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-5 font-display text-3xl">Todas as páginas</h1>
      <div className="space-y-6">
        {MENU.map((g) => (
          <section key={g.id}>
            <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-cinza">{g.label}</h2>
            <ul className="divide-y divide-black/10 border-y border-black/10">
              {g.paginas.map((p) => (
                <li key={p.href}>
                  <Link href={p.href} className="flex items-center justify-between gap-3 py-3.5 hover:text-ouro-escuro">
                    <span>
                      <span className="block text-base">{p.label}</span>
                      <span className="block text-xs text-cinza">{p.descricao}</span>
                    </span>
                    <span aria-hidden="true" className="text-xl text-cinza">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <form action={sair}>
          <button className="py-3 text-base underline underline-offset-4">Sair</button>
        </form>
      </div>
    </div>
  );
}
