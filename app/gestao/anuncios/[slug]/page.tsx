import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getGuia } from "@/app/guias";
import { rotaCasa } from "@/app/i18n";
import { guardarCofreCasa, mudarOnline } from "../../acoes";
import { cofreDaCasa } from "../../lib/estadia";
import { exigirSessao } from "../../lib/acesso";
import { temBaseDados } from "../../lib/db";
import { lerPrecos } from "../../lib/precos";
import { SemBaseDados, botao, botaoSec } from "../../componentes/ui";
import { anuncios } from "../dados";

// Editor do anúncio, por secções (como o "Editor de anúncios" do Airbnb). Cada cartão leva à
// página da gestão onde isso se muda; o estado Publicado / Não publicado muda aqui mesmo.

const eur = (v: number | null | undefined) => (v == null ? null : `${Number(v).toLocaleString("pt-PT")} €`);

function Seccao({ titulo, href, children }: { titulo: string; href?: string; children: React.ReactNode }) {
  const corpo = (
    <>
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">{titulo}</h2>
        {href && <span aria-hidden="true" className="text-cinza">›</span>}
      </div>
      <div className="mt-1 text-cinza">{children}</div>
    </>
  );
  const cls = "block rounded-2xl border border-black/5 bg-white p-5 shadow-sm";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-black/20`}>
      {corpo}
    </Link>
  ) : (
    <section className={cls}>{corpo}</section>
  );
}

export default async function EditorAnuncio({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const { slug } = await params;
  const sp = await searchParams;
  const [lista, precos] = await Promise.all([anuncios(), lerPrecos()]);
  const a = lista.find((x) => x.casa.slug === slug);
  if (!a) notFound();
  const { casa, al, publicado } = a;
  const cofre = await cofreDaCasa(al);
  const guia = getGuia(slug);
  const p = precos.casas.find((c) => c.al === al);
  const periodos = precos.periodos.filter((x) => x.al === al);
  const tab = sp.tab === "chegada" ? "chegada" : "espaco";
  const aba = (t: string) =>
    `rounded-full px-4 py-2 text-sm font-semibold ${tab === t ? "bg-white shadow" : "text-cinza hover:text-xisto"}`;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link href="/gestao/anuncios" className="text-sm font-semibold text-ouro-escuro hover:underline">
          ← Os seus anúncios
        </Link>
        <Link href={rotaCasa("pt", slug)} target="_blank" className={botaoSec}>
          Ver no site
        </Link>
      </div>
      <p className="text-sm font-semibold uppercase tracking-wider text-cinza">Editor de anúncios</p>
      <h1 className="font-display text-3xl">{casa.nome}</h1>

      <div className="my-5 inline-flex rounded-full bg-black/5 p-1">
        <Link href={`/gestao/anuncios/${slug}`} className={aba("espaco")}>
          O seu espaço
        </Link>
        <Link href={`/gestao/anuncios/${slug}?tab=chegada`} className={aba("chegada")}>
          Guia de chegada
        </Link>
      </div>

      {tab === "espaco" ? (
        <div className="space-y-4">
          <section className="rounded-2xl bg-black/[0.04] p-5">
            <p className="flex items-center gap-2 font-semibold">
              <span className={`h-2.5 w-2.5 rounded-full ${publicado ? "bg-[#2e8b3e]" : "bg-cinza"}`} />
              {publicado ? "Publicado" : "Não publicado"}
            </p>
            <p className="mt-1 text-sm text-cinza">
              {publicado
                ? "Aparece no site, nos menus, na lista de alojamentos e no Google."
                : "Não aparece no site nem no Google. Só quem tiver o link vê a página."}
            </p>
            <form action={mudarOnline} className="mt-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="online" value={publicado ? "0" : "1"} />
              <input type="hidden" name="volta" value={`/gestao/anuncios/${slug}`} />
              <button className={botao}>{publicado ? "Deixar de publicar" : "Publicar no site"}</button>
            </form>
          </section>

          <Seccao titulo="Tour fotográfico" href={`/gestao/fotos#${slug}`}>
            <p>
              {[casa.quartos ? `${casa.quartos} quartos` : null, `${casa.fotos.length} fotos`].filter(Boolean).join(" · ")}
            </p>
            {casa.fotos.length > 0 && (
              <div className="mt-3 flex gap-2 overflow-hidden">
                {casa.fotos.slice(0, 4).map((f) => (
                  <div key={f.src} className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-pedra">
                    <Image src={f.src} alt={f.alt} fill sizes="112px" className="object-cover" />
                  </div>
                ))}
              </div>
            )}
          </Seccao>

          <Seccao titulo="Título">
            <p className="font-display text-2xl text-xisto">{casa.nome}</p>
          </Seccao>
          <Seccao titulo="Tipo de propriedade">{casa.tipo}</Seccao>
          <Seccao titulo="Quartos e camas">{casa.capacidade || "Por preencher"}</Seccao>
          <Seccao titulo="Preços" href="/gestao/precos">
            {p?.base != null ? (
              <p>
                {eur(p.base)} por noite
                {p.fim_semana != null && ` · fim de semana ${eur(p.fim_semana)}`}
                {p.limpeza != null && ` · limpeza ${eur(p.limpeza)}`}
              </p>
            ) : (
              <p>Por preencher</p>
            )}
            {periodos.length > 0 && <p className="text-sm">{periodos.length} época(s) com preço próprio</p>}
          </Seccao>
          <Seccao titulo="Disponibilidade" href="/gestao/disponibilidade">
            <p>Estadia mínima: {p?.noites_min ?? 2} noites</p>
            <p className="text-sm">Calendário, bloqueios e ligação ao Airbnb e Booking</p>
          </Seccao>
          <Seccao titulo="Número máximo de hóspedes">{guia?.hospedesMax ? `${guia.hospedesMax} pessoas` : /\d+/.exec(casa.capacidade)?.[0] ? `${/\d+/.exec(casa.capacidade)![0]} pessoas` : "Por preencher"}</Seccao>
          <Seccao titulo="Descrição">
            <p className="line-clamp-3">{casa.descricao.join(" ")}</p>
          </Seccao>
          <Seccao titulo="Comodidades">
            <ul className="space-y-1 text-xisto">
              {casa.comodidades.slice(0, 3).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            {casa.comodidades.length > 3 && <p className="mt-2">Mais {casa.comodidades.length - 3}</p>}
          </Seccao>
          <Seccao titulo="Localização">{casa.local}</Seccao>
          <Seccao titulo="Registo de Alojamento Local">{casa.rnal ? `RNAL ${casa.rnal}` : "Sem número no site"}</Seccao>
          <p className="text-xs text-cinza">
            Título, tipo, quartos, descrição e comodidades ainda se mudam no código do site (app/site.ts): diga-me o que
            quer mudar.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <Seccao titulo="Check-in e check-out">
            {guia ? `Entrada ${guia.checkIn.pt}${guia.checkOut ? ` · saída ${guia.checkOut.pt}` : ""}` : casa.checkOut ? `Saída até às ${casa.checkOut}` : "Por preencher"}
          </Seccao>
          <section id="cofre" className="rounded-2xl border border-black/5 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Código do cofre das chaves · {casa.nome}</h2>
            <p className="mt-1 text-sm text-cinza">
              Só segue para o hóspede quando enviar a mensagem do código (página de cada reserva). Não aparece sozinho em
              lado nenhum. Fica na base de dados, não no código público do site.
            </p>
            <form action={guardarCofreCasa} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="slug" value={slug} />
              <input
                name="cofre"
                defaultValue={cofre}
                autoComplete="off"
                maxLength={40}
                placeholder="Ex.: 1234"
                aria-label="Código do cofre"
                className="w-40 rounded-md border border-black/15 px-3 py-2 font-mono text-lg tracking-widest"
              />
              <button className={botao}>Guardar</button>
              {sp.cofre === "ok" && <span className="text-sm font-semibold text-[#1f5f2b]">✓ Guardado</span>}
            </form>
            {!cofre && <p className="mt-2 text-sm text-[#8a2b1f]">Ainda sem código: a mensagem do código não aparece nas reservas desta casa.</p>}
          </section>
          <Seccao titulo="Wi-Fi" href="/gestao/alojamentos">
            Rede e palavra-passe do Wi-Fi do guia.
          </Seccao>
          <Seccao titulo="Guia do hóspede" href={guia ? `/guia/${slug}` : undefined}>
            {guia ? "Abrir o guia da casa" : "Ainda não há guia para esta casa: envie-me as horas, as regras e as instruções de chegada."}
          </Seccao>
          <Seccao titulo="Check-in online e mensagens" href="/gestao/checkins">
            Página da estadia, check-in online e SIBA.
          </Seccao>
          <Seccao titulo="Textos da fatura" href="/gestao/alojamentos">
            O que aparece na descrição da fatura desta casa.
          </Seccao>
        </div>
      )}
    </div>
  );
}
