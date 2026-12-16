import Link from "next/link";
import type { Reserva } from "../lib/calculos";
import { dataPT } from "../lib/calculos";

// Bloco "Hoje" do Painel, como no Airbnb: quem chega, quem sai e quem está, e as próximas reservas.

const somar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const nomeCurto = (r: Reserva) => ((r.hospede ?? "").trim().split(/\s+/)[0] || "Hóspede");
const grupo = (r: Reserva) => (r.hospedes && r.hospedes > 1 ? `O grupo de ${r.hospedes} pessoas de ${nomeCurto(r)}` : nomeCurto(r));

function Cartao({ r, etiqueta }: { r: Reserva; etiqueta: string }) {
  return (
    <Link
      href={`/gestao/reservas/${r.id}`}
      className="flex min-w-[15rem] flex-1 flex-col items-center rounded-2xl border border-black/10 bg-white p-5 text-center shadow-sm transition-colors hover:border-black/30"
    >
      <span className="text-xs font-semibold text-cinza">{etiqueta}</span>
      <span className="mt-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#f6dde6] text-xl font-semibold text-[#b0124f]">
        {nomeCurto(r).charAt(0).toUpperCase()}
      </span>
      <span className="mt-3 font-semibold">{grupo(r)}</span>
      <span className="text-sm text-cinza">
        {r.al} · {dataPT(r.checkin).slice(0, 5)}–{dataPT(r.checkout).slice(0, 5)}
      </span>
    </Link>
  );
}

export default function Hoje({ reservas, hoje }: { reservas: Reserva[]; hoje: string }) {
  const ativas = reservas.filter((r) => !r.cancelada && r.checkin && r.checkout);
  const chegam = ativas.filter((r) => r.checkin === hoje);
  const saem = ativas.filter((r) => r.checkout === hoje);
  const estao = ativas.filter((r) => r.checkin! < hoje && hoje < r.checkout!);
  const amanha = somar(hoje, 1);
  const proximas = ativas
    .filter((r) => r.checkin! > hoje && r.checkin! <= somar(hoje, 30))
    .sort((a, b) => a.checkin!.localeCompare(b.checkin!))
    .slice(0, 6);
  const hojeN = chegam.length + saem.length + estao.length;
  return (
    <section className="space-y-4">
      <h1 className="text-center font-display text-3xl">
        {hojeN === 0 ? "Hoje não há hóspedes" : hojeN === 1 ? "Tem 1 reserva hoje" : `Tem ${hojeN} reservas hoje`}
      </h1>
      {hojeN > 0 && (
        <div className="flex flex-wrap justify-center gap-3">
          {chegam.map((r) => <Cartao key={`c${r.id}`} r={r} etiqueta="Chega hoje" />)}
          {saem.map((r) => <Cartao key={`s${r.id}`} r={r} etiqueta="Sai hoje" />)}
          {estao.map((r) => <Cartao key={`e${r.id}`} r={r} etiqueta={r.checkout === amanha ? "Sai amanhã" : "Está na casa"} />)}
        </div>
      )}
      {proximas.length > 0 && (
        <div>
          <h2 className="mb-2 font-display text-xl">Próximas reservas</h2>
          <ul className="divide-y divide-black/10 rounded-2xl border border-black/10 bg-white">
            {proximas.map((r) => (
              <li key={r.id}>
                <Link href={`/gestao/reservas/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/[0.03]">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{grupo(r)}</span>
                    <span className="block text-sm text-cinza">
                      {r.al} · {r.plataforma ?? ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm">
                    {r.checkin === amanha ? "Amanhã" : dataPT(r.checkin).slice(0, 5)}–{dataPT(r.checkout).slice(0, 5)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
