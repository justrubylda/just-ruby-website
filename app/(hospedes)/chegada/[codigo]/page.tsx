import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import Copiar from "@/app/components/guia/Copiar";
import { LinguaProvider, SeletorLingua } from "@/app/components/guia/Lingua";
import T, { l } from "@/app/components/guia/T";
import { anfitrioes, getGuia, type L } from "@/app/guias";
import { slugDoAl, wifiDaCasa } from "@/app/gestao/lib/calendario";
import { cofreDaCasa, hojeLisboa, idDoCodigoChegada } from "@/app/gestao/lib/estadia";
import { obterReserva } from "@/app/gestao/lib/reservas";
import { acessoBloqueado, registarFalhaAcesso } from "@/app/gestao/lib/limite-acesso";
import { getCasa, site } from "@/app/site";

// Página da chegada: /chegada/<código>. É o link da mensagem do código do cofre, que só o
// Bruno envia, à ordem dele (nada é enviado sozinho). Só o essencial: o código, a localização,
// como entrar, o Wi-Fi e os contactos. Sem check-in online (isso é a página da estadia).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `Chegada · ${site.nome}` },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const LOCALES: Record<keyof L, string> = { pt: "pt-PT", en: "en-GB", es: "es-ES", fr: "fr-FR" };
const data = (iso: string): L => {
  const d = new Date(`${iso}T12:00:00Z`);
  const f = (k: keyof L) => d.toLocaleDateString(LOCALES[k], { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  return { pt: f("pt"), en: f("en"), es: f("es"), fr: f("fr") };
};

const S = {
  titulo: l("A sua chegada", "Your arrival", "Su llegada", "Votre arrivée"),
  cofre: l("Código do cofre das chaves", "Key safe code", "Código de la caja de llaves", "Code de la boîte à clés"),
  local: l("Localização", "Location", "Ubicación", "Emplacement"),
  mapa: l("Abrir no Google Maps", "Open in Google Maps", "Abrir en Google Maps", "Ouvrir dans Google Maps"),
  entrar: l("Como entrar", "Getting in", "Cómo entrar", "Comment entrer"),
  entrada: l("Entrada", "Arrival", "Entrada", "Arrivée"),
  saida: l("Saída", "Departure", "Salida", "Départ"),
  rede: l("Rede", "Network", "Red", "Réseau"),
  senha: l("Palavra-passe", "Password", "Contraseña", "Mot de passe"),
  saidaLista: l("Antes de sair", "Before you leave", "Antes de salir", "Avant de partir"),
  duvidas: l("Alguma dúvida? Fale connosco.", "Any questions? Get in touch.", "¿Alguna duda? Hable con nosotros.", "Une question ? Contactez-nous."),
  ligar: l("Ligar", "Call", "Llamar", "Appeler"),
  emergencia: l("Emergência", "Emergency", "Emergencias", "Urgences"),
  avisar: l("Avisar que já entrámos", "Let us know you’re in", "Avisar de que ya entramos", "Prévenir que nous sommes entrés"),
  terminada: l(
    "Esta estadia já terminou. Obrigado pela visita e esperamos voltar a recebê-los!",
    "This stay has ended. Thank you for visiting, we hope to welcome you again!",
    "Esta estancia ya ha terminado. ¡Gracias por la visita, esperamos volver a recibirles!",
    "Ce séjour est terminé. Merci de votre visite, au plaisir de vous accueillir à nouveau !",
  ),
};

const H2 = ({ t }: { t: L }) => (
  <h2 className="text-3xl md:text-4xl">
    <T t={t} />
  </h2>
);

export default async function ChegadaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  // Limite de tentativas (o mesmo da página da estadia) contra quem tenta adivinhar códigos.
  if (await acessoBloqueado("estadia")) notFound();
  const id = idDoCodigoChegada(codigo);
  const r = id ? await obterReserva(id) : null;
  if (!r || r.cancelada || !r.checkin || !r.checkout) {
    await registarFalhaAcesso("estadia");
    notFound();
  }
  const slug = r.al ? slugDoAl(r.al) : null;
  const guia = slug ? getGuia(slug) : undefined;
  const casa = slug ? getCasa(slug) : undefined;
  if (!guia || !casa) notFound();

  const terminou = hojeLisboa() > r.checkout;
  const [cofre, wifi] = terminou ? ["", null] : await Promise.all([cofreDaCasa(r.al!), wifiDaCasa(guia.slug)]);
  const wa = (texto: string) => `https://wa.me/${anfitrioes.telefone}?text=${encodeURIComponent(texto)}`;

  return (
    <LinguaProvider>
      <header className="sticky top-0 z-40 border-b border-ouro/40 bg-preto text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-3">
          <Image src="/logo-just-ruby.png" alt={site.nome} width={748} height={294} loading="eager" className="h-9 w-auto" />
          <SeletorLingua />
        </div>
      </header>

      <main className="flex-1">
        <section className="bg-preto text-white">
          <div className="mx-auto max-w-3xl px-5 pb-10 pt-8">
            <p className="text-ouro-claro">
              <T t={S.titulo} /> · <T t={guia.local} />
            </p>
            <h1 className="mt-1 text-5xl md:text-6xl">{casa.nome}</h1>
            <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
              <div className="border border-white/15 p-4">
                <dt className="text-nevoa">
                  <T t={S.entrada} />
                </dt>
                <dd className="mt-1 font-semibold first-letter:uppercase">
                  <T t={data(r.checkin)} />
                </dd>
                <dd className="text-nevoa">
                  <T t={guia.checkIn} />
                </dd>
              </div>
              <div className="border border-white/15 p-4">
                <dt className="text-nevoa">
                  <T t={S.saida} />
                </dt>
                <dd className="mt-1 font-semibold first-letter:uppercase">
                  <T t={data(r.checkout)} />
                </dd>
                {guia.checkOut && (
                  <dd className="text-nevoa">
                    <T t={guia.checkOut} />
                  </dd>
                )}
              </div>
            </dl>

            {!terminou && cofre && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-dashed border-ouro px-5 py-5">
                <div>
                  <p className="text-sm text-nevoa">
                    <T t={S.cofre} />
                  </p>
                  <p className="font-display text-5xl leading-tight tracking-[0.2em] text-ouro-claro tabular-nums">{cofre}</p>
                </div>
                <Copiar valor={cofre} escuro />
              </div>
            )}
            {!terminou && cofre && (
              <p className="mt-4">
                <T t={guia.cofreDepois} />
              </p>
            )}
          </div>
        </section>

        <div className="mx-auto grid max-w-3xl gap-14 px-5 py-12">
          {terminou ? (
            <p className="border-l-2 border-ouro bg-pedra p-5">
              <T t={S.terminada} />
            </p>
          ) : (
            <>
              <section>
                <H2 t={S.local} />
                {guia.avisoChegada && (
                  <p className="mt-4 border-l-2 border-ouro pl-4">
                    <T t={guia.avisoChegada} />
                  </p>
                )}
                <a
                  href={guia.mapa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 inline-flex items-center gap-2 rounded-sm bg-ouro px-6 py-3.5 font-semibold text-preto hover:bg-ouro-claro"
                >
                  <T t={S.mapa} />
                </a>
                <p className="mt-3 text-cinza">
                  <T t={guia.mapaNota} />
                </p>
              </section>

              <section>
                <H2 t={S.entrar} />
                <ol className="mt-6 grid gap-8">
                  {guia.passos.map((p, i) => (
                    <li key={i} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-4">
                      <span aria-hidden="true" className="font-display text-4xl leading-none text-ouro-escuro">
                        {i + 1}
                      </span>
                      <div>
                        <h3 className="text-xl font-semibold">
                          <T t={p.titulo} />
                        </h3>
                        {p.texto && (
                          <p className="mt-2">
                            <T t={p.texto} />
                          </p>
                        )}
                        {p.fotos && (
                          <div className="mt-4 flex gap-2 overflow-x-auto">
                            {p.fotos.map((f) => (
                              <Image key={f.src} src={f.src} alt={f.alt} width={320} height={320} sizes="(min-width: 640px) 220px, 45vw" className="h-44 w-auto shrink-0 rounded-sm object-cover sm:h-52" />
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
                <a
                  href={wa(`Olá! Já entrámos no ${casa.nome}. Correu tudo bem.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-8 inline-block rounded-sm bg-[#1f7a4a] px-5 py-3 font-semibold text-white hover:bg-[#186139]"
                >
                  <T t={S.avisar} />
                </a>
              </section>

              {wifi && (
                <section>
                  <h2 className="text-3xl md:text-4xl">Wi-Fi</h2>
                  <dl className="mt-6 grid gap-3">
                    <div className="bg-pedra p-5">
                      <dt className="text-sm text-cinza">
                        <T t={S.rede} />
                      </dt>
                      <dd className="text-xl font-semibold">{wifi.rede}</dd>
                    </div>
                    {wifi.senha && (
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-pedra p-5">
                        <div>
                          <dt className="text-sm text-cinza">
                            <T t={S.senha} />
                          </dt>
                          <dd className="font-mono text-xl font-semibold">{wifi.senha}</dd>
                        </div>
                        <Copiar valor={wifi.senha} />
                      </div>
                    )}
                  </dl>
                </section>
              )}

              <section>
                <H2 t={S.saidaLista} />
                <ul className="mt-6 divide-y divide-xisto/15 border-y border-xisto/15">
                  {guia.saida.map((x, i) => (
                    <li key={i} className="py-3.5">
                      <T t={x} />
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}

          <section className="bg-preto p-6 text-white">
            <p className="text-nevoa">
              <T t={S.duvidas} />
            </p>
            <p className="mt-2 font-display text-3xl tabular-nums text-ouro-claro">{anfitrioes.telefoneVisivel}</p>
            <p className="text-nevoa">{anfitrioes.nomes}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href={wa(`Olá! Estou no ${casa.nome} (${r.checkin}) e tenho uma questão: `)} target="_blank" rel="noopener noreferrer" className="rounded-sm bg-[#1f7a4a] px-5 py-3 font-semibold text-white hover:bg-[#186139]">
                WhatsApp
              </a>
              <a href={`tel:+${anfitrioes.telefone}`} className="rounded-sm px-5 py-3 font-semibold text-ouro-claro ring-1 ring-inset ring-ouro/60 hover:bg-ouro hover:text-preto">
                <T t={S.ligar} />
              </a>
              <a href="tel:112" className="rounded-sm px-5 py-3 font-semibold text-white ring-1 ring-inset ring-white/30">
                <T t={S.emergencia} />: 112
              </a>
            </div>
          </section>
        </div>
      </main>
    </LinguaProvider>
  );
}
