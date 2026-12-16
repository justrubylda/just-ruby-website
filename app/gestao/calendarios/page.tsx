import Image from "next/image";
import Link from "next/link";
import { exigirSessao } from "../lib/acesso";
import { temBaseDados } from "../lib/db";
import { listarReservas } from "../lib/reservas";
import { hojeISO } from "../lib/calculos";
import { SemBaseDados, Titulo } from "../componentes/ui";
import { anuncios } from "../anuncios/dados";

// "Calendários" como na app do Airbnb: uma linha por casa (foto, nome, estado) com os próximos
// 35 dias em pontos (ocupado = ponto escuro). Ao abrir, o calendário só dessa casa.

export default async function Calendarios() {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const [lista, reservas] = await Promise.all([anuncios(), listarReservas()]);
  const hoje = hojeISO();
  const dias = Array.from({ length: 35 }, (_, i) => {
    const d = new Date(`${hoje}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  return (
    <div className="mx-auto max-w-2xl">
      <Titulo>Calendários</Titulo>
      <ul className="space-y-3">
        {lista.map(({ casa, al, publicado }) => {
          const ocupados = new Set(
            dias.filter((iso) =>
              reservas.some((r) => r.al === al && !r.cancelada && r.checkin && r.checkout && r.checkin <= iso && iso < r.checkout),
            ),
          );
          return (
            <li key={casa.slug}>
              <Link
                href={`/gestao/disponibilidade?casa=${casa.slug}`}
                className="flex items-center gap-4 rounded-2xl border border-black/10 bg-white p-3 shadow-sm transition-colors hover:border-black/30"
              >
                <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-pedra">
                  {casa.fotos[0] && <Image src={casa.fotos[0].src} alt={casa.fotos[0].alt} fill sizes="80px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{casa.nome}</p>
                  <p className="truncate text-sm text-cinza">{casa.local}</p>
                  <p className="text-sm text-cinza">{publicado ? "Publicado" : "Não publicado"}</p>
                </div>
                <div className="grid shrink-0 grid-cols-7 gap-1" aria-label={`${ocupados.size} noites ocupadas nos próximos 35 dias`}>
                  {dias.map((iso, i) => (
                    <span
                      key={iso}
                      className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-[#e0115f]" : ocupados.has(iso) ? "bg-xisto" : "bg-black/15"}`}
                    />
                  ))}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-cinza">Pontos: os próximos 35 dias (hoje a vermelho; escuro = ocupado).</p>
    </div>
  );
}
