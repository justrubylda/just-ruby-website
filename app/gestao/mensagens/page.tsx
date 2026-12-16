import Link from "next/link";
import { todasAsCasas } from "@/app/site";
import { exigirSessao } from "../lib/acesso";
import { dataPT, hojeISO } from "../lib/calculos";
import { garantirTabelas, sql, temBaseDados } from "../lib/db";
import { listarReservas } from "../lib/reservas";
import { SemBaseDados } from "../componentes/ui";

// "Mensagens" como na app do Airbnb: uma lista por hóspede, com a casa, as datas e a última
// coisa que se sabe (pedido do site ou notas da reserva). As mensagens do Airbnb não chegam
// ao site (não há ligação), por isso cada linha abre a reserva, o WhatsApp ou o pedido.

type Pedido = {
  id: number;
  criado_em: Date;
  casa: string;
  chegada: string;
  partida: string;
  hospedes: number | null;
  nome: string | null;
  mensagem: string | null;
  estado: string;
};

type Linha = {
  chave: string;
  tipo: "hospedar" | "pedidos";
  nome: string;
  topo: string;
  titulo: string;
  texto: string;
  quando: string;
  href: string;
  whatsapp?: string;
  ordem: string;
};

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function estadoDaEstadia(hoje: string, checkin: string, checkout: string) {
  if (checkout === hoje) return "Check-out: hoje";
  if (diasEntre(hoje, checkout) === 1 && checkin <= hoje) return "Check-out: amanhã";
  if (checkin <= hoje && hoje < checkout) return "A decorrer";
  if (checkin === hoje) return "Chega hoje";
  if (diasEntre(hoje, checkin) === 1) return "Chega amanhã";
  return `${dataPT(checkin).slice(0, 5)}–${dataPT(checkout).slice(0, 5)}`;
}

const grupo = (n: number | null | undefined, nome: string) => (n && n > 1 ? `O grupo de ${n} pessoas de ${nome}` : nome);

export default async function Mensagens({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  await garantirTabelas();
  const sp = await searchParams;
  const filtro = sp.f === "hospedar" || sp.f === "pedidos" ? sp.f : "todas";
  const hoje = hojeISO();
  const desde = new Date(`${hoje}T12:00:00Z`);
  desde.setUTCDate(desde.getUTCDate() - 30);
  const limite = desde.toISOString().slice(0, 10);

  const [reservas, pedidos] = await Promise.all([
    listarReservas(),
    sql()`select id, criado_em, casa, chegada, partida, hospedes, nome, mensagem, estado from pedidos
      where estado = 'novo' order by criado_em desc limit 100` as unknown as Promise<Pedido[]>,
  ]);

  const linhas: Linha[] = [];
  for (const r of reservas) {
    if (r.cancelada || !r.checkin || !r.checkout || r.checkout < limite) continue;
    const nome = (r.hospede ?? "").trim() || "Hóspede";
    const tel = (r.telefone ?? "").replace(/[^\d]/g, "");
    linhas.push({
      chave: `r${r.id}`,
      tipo: "hospedar",
      nome,
      topo: `${estadoDaEstadia(hoje, r.checkin, r.checkout)} · ${r.al ?? ""}`,
      titulo: grupo(r.hospedes, nome.split(/\s+/)[0]),
      texto: (r.notas ?? "").trim() || [r.plataforma, r.email, r.telefone].filter(Boolean).join(" · "),
      quando: r.checkout < hoje ? "Terminada" : `${dataPT(r.checkin).slice(0, 5)}`,
      href: `/gestao/reservas/${r.id}`,
      whatsapp: tel.length >= 9 ? `https://wa.me/${tel.length === 9 ? "351" + tel : tel}` : undefined,
      // as estadias a decorrer e as próximas primeiro; as que já acabaram no fim
      ordem: r.checkout < hoje ? `2-${9999999999 - Date.parse(r.checkout)}` : `1-${r.checkin}`,
    });
  }
  for (const p of pedidos) {
    const nome = (p.nome ?? "").trim() || "Pedido do site";
    const casa = todasAsCasas.find((c) => c.slug === p.casa)?.nome ?? p.casa;
    linhas.push({
      chave: `p${p.id}`,
      tipo: "pedidos",
      nome,
      topo: `Pedido · ${dataPT(p.chegada).slice(0, 5)}–${dataPT(p.partida).slice(0, 5)} · ${casa}`,
      titulo: grupo(p.hospedes, nome.split(/\s+/)[0]),
      texto: (p.mensagem ?? "").trim() || "Pedido de disponibilidade",
      quando: new Date(p.criado_em).toLocaleDateString("pt-PT", { day: "numeric", month: "short", timeZone: "Europe/Lisbon" }),
      href: "/gestao/pedidos",
      ordem: `0-${9999999999999 - new Date(p.criado_em).getTime()}`,
    });
  }
  const mostrar = linhas.filter((l) => filtro === "todas" || l.tipo === filtro).sort((a, b) => a.ordem.localeCompare(b.ordem));

  const chip = (f: string, rotulo: string) => (
    <Link
      href={f === "todas" ? "/gestao/mensagens" : `/gestao/mensagens?f=${f}`}
      className={`rounded-full px-4 py-2 text-sm font-semibold ${filtro === f ? "bg-preto text-white" : "bg-black/5 hover:bg-black/10"}`}
    >
      {rotulo}
    </Link>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl">Mensagens</h1>
      <div className="my-4 flex flex-wrap gap-2">
        {chip("todas", "Todas")}
        {chip("hospedar", "Hospedar")}
        {chip("pedidos", "Pedidos do site")}
      </div>
      {mostrar.length === 0 && <p className="text-cinza">Nada por aqui.</p>}
      <ul className="divide-y divide-black/10">
        {mostrar.map((l) => (
          <li key={l.chave} className="flex gap-3 py-4">
            <span
              aria-hidden="true"
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-semibold ${
                l.tipo === "pedidos" ? "bg-[#fde8b8] text-[#7a4b00]" : "bg-[#f6dde6] text-[#b0124f]"
              }`}
            >
              {l.nome.charAt(0).toUpperCase()}
            </span>
            <Link href={l.href} className="min-w-0 flex-1">
              <p className="flex justify-between gap-2 text-xs text-cinza">
                <span className="truncate">{l.topo}</span>
                <span className="shrink-0">{l.quando}</span>
              </p>
              <p className="truncate font-semibold">{l.titulo}</p>
              <p className="line-clamp-2 text-sm text-cinza">{l.texto}</p>
            </Link>
            {l.whatsapp && (
              <a
                href={l.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="self-center rounded-full border border-black/15 px-3 py-1.5 text-xs font-semibold hover:border-black/40"
              >
                WhatsApp
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
