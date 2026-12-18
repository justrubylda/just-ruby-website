import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import CheckinEstadia from "@/app/components/estadia/CheckinEstadia";
import PedirCofre from "@/app/components/estadia/PedirCofre";
import { paraNavegador } from "@/app/components/estadia/comum";
import Copiar from "@/app/components/guia/Copiar";
import { LinguaProvider, SeletorLingua } from "@/app/components/guia/Lingua";
import T, { l } from "@/app/components/guia/T";
import { anfitrioes, getGuia, type L } from "@/app/guias";
import { slugDoAl, wifiDaCasa } from "@/app/gestao/lib/calendario";
import { CODIGO_AIRBNB, COOKIE_COFRE, cofreDaCasa, cofrePeloAnfitriao, cofreLiberado, reservaDireta, hojeLisboa, obterCheckin, obterRascunho, reservaDoToken } from "@/app/gestao/lib/estadia";
import { acessoBloqueado, registarFalhaAcesso } from "@/app/gestao/lib/limite-acesso";
import { getCasa, site } from "@/app/site";

// Página da estadia de UMA reserva: /estadia/<código secreto>.
// Junta a chegada, o check-in online e o código do cofre — este só aparece no dia da
// chegada (até ao dia da saída), depois de feito o check-in e de escrito o n.º do documento
// de um dos hóspedes (PedirCofre). Nada disto está no código:
// vem tudo da base de dados.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `A sua estadia · ${site.nome}` },
  robots: { index: false, follow: false },
  // o link é secreto: não o passar a outros sites (Google Maps, WhatsApp…) ao clicar
  referrer: "no-referrer",
};

const LOCALES: Record<keyof L, string> = { pt: "pt-PT", en: "en-GB", es: "es-ES", fr: "fr-FR" };
const data = (iso: string): L => {
  const d = new Date(`${iso}T12:00:00Z`);
  const f = (k: keyof L) =>
    d.toLocaleDateString(LOCALES[k], { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  return { pt: f("pt"), en: f("en"), es: f("es"), fr: f("fr") };
};

const S = {
  titulo: l("A sua estadia", "Your stay", "Su estancia", "Votre séjour"),
  ola: l("Olá", "Hello", "Hola", "Bonjour"),
  entrada: l("Entrada", "Arrival", "Entrada", "Arrivée"),
  saida: l("Saída", "Departure", "Salida", "Départ"),
  noites: l("noites", "nights", "noches", "nuits"),
  noite: l("noite", "night", "noche", "nuit"),
  pessoas: l("hóspedes", "guests", "huéspedes", "voyageurs"),
  checkin: l("Check-in online", "Online check-in", "Check-in online", "Enregistrement en ligne"),
  checkinTexto: l(
    "Por lei, temos de comunicar às autoridades os dados dos hóspedes estrangeiros (também da União Europeia e crianças). Para hóspedes portugueses basta o nome. Preencha antes de chegar: demora cerca de 3 minutos. O código do cofre é-lhe enviado por mensagem no dia da chegada, depois de feito o check-in.",
    "By Portuguese law we must report the details of foreign guests (including EU citizens and children) to the authorities. For Portuguese guests the name is enough. Please fill it in before you arrive: it takes about 3 minutes. The key safe code will be sent to you by message on arrival day, once check-in is done.",
    "Por ley portuguesa debemos comunicar a las autoridades los datos de los huéspedes extranjeros (también de la Unión Europea y niños). Para huéspedes portugueses basta el nombre. Rellénelo antes de llegar: lleva unos 3 minutos. El código de la caja se le enviará por mensaje el día de llegada, una vez hecho el check-in.",
    "La loi portugaise nous oblige à communiquer aux autorités les informations des voyageurs étrangers (y compris de l’Union européenne et les enfants). Pour les voyageurs portugais, le nom suffit. Remplissez-le avant d’arriver : cela prend environ 3 minutes. Le code de la boîte à clés vous sera envoyé par message le jour de l’arrivée, une fois l’enregistrement fait.",
  ),
  checkinTextoDireta: l(
    "Por lei, temos de comunicar às autoridades os dados dos hóspedes estrangeiros (também da União Europeia e crianças). Para hóspedes portugueses basta o nome. Preencha antes de chegar: demora cerca de 3 minutos. O código do cofre é-lhe enviado no dia da chegada, depois do check-in e do restante do pagamento.",
    "By Portuguese law we must report the details of foreign guests (including EU citizens and children) to the authorities. For Portuguese guests the name is enough. Please fill it in before you arrive: it takes about 3 minutes. The key safe code will be sent to you on arrival day, after check-in and the remaining payment.",
    "Por ley portuguesa debemos comunicar a las autoridades los datos de los huéspedes extranjeros (también de la Unión Europea y niños). Para huéspedes portugueses basta el nombre. Rellénelo antes de llegar: lleva unos 3 minutos. El código de la caja se le enviará el día de llegada, después del check-in y del resto del pago.",
    "La loi portugaise nous oblige à communiquer aux autorités les informations des voyageurs étrangers (y compris de l’Union européenne et les enfants). Pour les voyageurs portugais, le nom suffit. Remplissez-le avant d’arriver : cela prend environ 3 minutes. Le code de la boîte à clés vous sera envoyé le jour de l’arrivée, après l’enregistrement et le reste du paiement.",
  ),
  feito: l("Check-in concluído. Obrigado!", "Check-in complete. Thank you!", "Check-in completado. ¡Gracias!", "Enregistrement terminé. Merci !"),
  concluido: l("Concluído", "Done", "Completado", "Terminé"),
  feitoObrigado: l(
    "Obrigado por fazer o check-in online. Está tudo pronto para a vossa chegada.",
    "Thank you for completing the online check-in. Everything is ready for your arrival.",
    "Gracias por hacer el check-in online. Todo está listo para su llegada.",
    "Merci d’avoir fait l’enregistrement en ligne. Tout est prêt pour votre arrivée.",
  ),
  rever: l("Rever ou corrigir os dados", "Review or correct the details", "Revisar o corregir los datos", "Revoir ou corriger les informations"),
  feitoTexto: l(
    "Se precisar de corrigir alguma coisa, altere e carregue em Guardar (no passo Assinar).",
    "If anything needs correcting, change it and press Save (in the Sign step).",
    "Si necesita corregir algo, cámbielo y pulse Guardar (en el paso Firmar).",
    "Pour corriger quoi que ce soit, modifiez et appuyez sur Enregistrer (à l’étape Signer).",
  ),
  chegada: l("Chegada", "Arrival", "Llegada", "Arrivée"),
  mapa: l("Abrir no Google Maps", "Open in Google Maps", "Abrir en Google Maps", "Ouvrir dans Google Maps"),
  entrar: l("Como entrar", "Getting in", "Cómo entrar", "Comment entrer"),
  cofre: l("Código do cofre", "Key safe code", "Código de la caja", "Code de la boîte à clés"),
  cofreAntes: l(
    "O código do cofre aparece aqui no dia da chegada",
    "The key safe code will appear here on arrival day",
    "El código de la caja aparecerá aquí el día de llegada",
    "Le code de la boîte à clés apparaîtra ici le jour de l’arrivée",
  ),
  cofreCheckin: l(
    "Conclua o check-in online (acima) para ver o código do cofre.",
    "Complete the online check-in (above) to see the key safe code.",
    "Complete el check-in online (arriba) para ver el código de la caja.",
    "Terminez l’enregistrement en ligne (ci-dessus) pour voir le code de la boîte à clés.",
  ),
  cofreAnfitriao: l(
    "Enviamos-lhe o código do cofre no dia da chegada, depois de feito o check-in online e o restante do pagamento.",
    "We will send you the key safe code on arrival day, once the online check-in and the remaining payment are done.",
    "Le enviaremos el código de la caja el día de llegada, una vez hecho el check-in online y el resto del pago.",
    "Nous vous enverrons le code de la boîte à clés le jour de l’arrivée, une fois l’enregistrement en ligne et le reste du paiement effectués.",
  ),
  cofreMensagem: l(
    "Enviamos-lhe o código do cofre por mensagem no dia da chegada, depois de feito o check-in online.",
    "We will send you the key safe code by message on arrival day, once the online check-in is done.",
    "Le enviaremos el código de la caja por mensaje el día de llegada, una vez hecho el check-in online.",
    "Nous vous enverrons le code de la boîte à clés par message le jour de l’arrivée, une fois l’enregistrement en ligne effectué.",
  ),
  cofreFalta: l(
    "Enviamos-lhe o código do cofre antes da chegada.",
    "We will send you the key safe code before you arrive.",
    "Le enviaremos el código de la caja antes de la llegada.",
    "Nous vous enverrons le code de la boîte à clés avant votre arrivée.",
  ),
  terminada: l(
    "Esta estadia já terminou. Obrigado pela visita e esperamos voltar a recebê-los!",
    "This stay has ended. Thank you for visiting, we hope to welcome you again!",
    "Esta estancia ya ha terminado. ¡Gracias por la visita, esperamos volver a recibirles!",
    "Ce séjour est terminé. Merci de votre visite, au plaisir de vous accueillir à nouveau !",
  ),
  avisar: l("Avisar que já entrámos", "Let us know you’re in", "Avisar de que ya entramos", "Prévenir que nous sommes entrés"),
  rede: l("Rede", "Network", "Red", "Réseau"),
  senha: l("Palavra-passe", "Password", "Contraseña", "Mot de passe"),
  regras: l("Regras da casa", "House rules", "Normas de la casa", "Règlement"),
  guia: l(
    "Guia completo da casa: equipamento, antes de sair e o que há na zona",
    "Full house guide: amenities, before you leave and what’s nearby",
    "Guía completa de la casa: equipamiento, antes de salir y alrededores",
    "Guide complet de la maison : équipements, avant de partir et à proximité",
  ),
  duvidas: l("Alguma dúvida? Fale connosco.", "Any questions? Get in touch.", "¿Alguna duda? Hable con nosotros.", "Une question ? Contactez-nous."),
  ligar: l("Ligar", "Call", "Llamar", "Appeler"),
  emergencia: l("Emergência", "Emergency", "Emergencias", "Urgences"),
};

const H2 = ({ id, t }: { id: string; t: L }) => (
  <h2 id={`t-${id}`} className="text-3xl md:text-4xl">
    <T t={t} />
  </h2>
);

// Link do Airbnb com o código de uma reserva que ainda não chegou ao site (a sincronização
// do calendário corre de manhã): em vez de "página não encontrada", pede para voltar mais tarde.
function AindaNao() {
  const t = l(
    "Estamos a preparar a página da sua reserva. Volte a abrir este link daqui a algumas horas. Se precisar de alguma coisa entretanto, fale connosco.",
    "We are preparing the page for your booking. Please open this link again in a few hours. If you need anything in the meantime, get in touch.",
    "Estamos preparando la página de su reserva. Vuelva a abrir este enlace dentro de unas horas. Si necesita algo mientras tanto, hable con nosotros.",
    "Nous préparons la page de votre réservation. Rouvrez ce lien dans quelques heures. Pour toute question d’ici là, contactez-nous.",
  );
  return (
    <LinguaProvider>
      <header className="border-b border-ouro/40 bg-preto text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-3">
          <Image src="/logo-just-ruby.png" alt={site.nome} width={748} height={294} loading="eager" className="h-9 w-auto" />
          <SeletorLingua />
        </div>
      </header>
      <main className="mx-auto max-w-3xl flex-1 px-5 py-16">
        <h1 className="text-4xl">
          <T t={S.titulo} />
        </h1>
        <p className="mt-6 text-lg">
          <T t={t} />
        </p>
        <p className="mt-6 font-display text-2xl tabular-nums">{anfitrioes.telefoneVisivel}</p>
        <a
          href={`https://wa.me/${anfitrioes.telefone}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-block rounded-sm bg-[#1f7a4a] px-5 py-3 font-semibold text-white hover:bg-[#186139]"
        >
          WhatsApp
        </a>
      </main>
    </LinguaProvider>
  );
}

export default async function EstadiaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Limite de tentativas (8 em 15 min por visitante) contra quem tenta adivinhar códigos.
  if (await acessoBloqueado("estadia")) notFound();
  const r = await reservaDoToken(token);
  if (!r) await registarFalhaAcesso("estadia");
  const slug = r?.al ? slugDoAl(r.al) : null;
  const guia = slug ? getGuia(slug) : undefined;
  const casa = slug ? getCasa(slug) : undefined;
  if ((!r || !r.checkin || !r.checkout || !guia || !casa) && CODIGO_AIRBNB.test(token)) return <AindaNao />;
  if (!r || !r.checkin || !r.checkout || !guia || !casa) notFound();

  const peloAnfitriao = cofrePeloAnfitriao(r);
  const direta = reservaDireta(r);
  const [checkin, wifi, cofreGuardado, rascunho] = await Promise.all([obterCheckin(r.id), wifiDaCasa(guia.slug), cofreDaCasa(r.al!), obterRascunho(r.id)]);
  // O código nunca sai do servidor: o Bruno envia-o à ordem dele (mensagem do código na gestão).
  const cofre = peloAnfitriao ? "" : cofreGuardado;
  const hoje = hojeLisboa();
  const terminou = hoje > r.checkout;
  const diaDoCofre = hoje >= r.checkin && hoje <= r.checkout;
  const cofreVisivel = cofreLiberado((await cookies()).get(COOKIE_COFRE)?.value, r.id);
  const noites = Math.round((Date.parse(r.checkout) - Date.parse(r.checkin)) / 86400000);
  const primeiroNome = (r.hospede ?? "").trim().split(/\s+/)[0];
  const generico = /^h[óo]spede\b/i.test(primeiroNome);
  const horaSugerida = (() => {
    const m = /(\d{1,2})h(\d{2})?/.exec(guia.checkIn.pt);
    return m ? `${m[1].padStart(2, "0")}:${m[2] ?? "00"}` : "";
  })();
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
          <div className="relative mx-auto max-w-3xl">
            <div className="relative aspect-[16/9] w-full overflow-hidden">
              <Image src={guia.capa.src} alt={guia.capa.alt} fill sizes="(min-width: 768px) 768px, 100vw" loading="eager" fetchPriority="high" className="object-cover" />
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-preto via-preto/40 to-transparent" />
            </div>
            <div className="relative -mt-24 px-5 pb-10">
              <p className="text-ouro-claro">
                <T t={S.titulo} /> · <T t={guia.local} />
              </p>
              <h1 className="mt-1 text-5xl md:text-6xl">{casa.nome}</h1>
              {primeiroNome && !generico && (
                <p className="mt-4 text-xl">
                  <T t={S.ola} />, {primeiroNome}!
                </p>
              )}
              <dl className="mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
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
                <div className="col-span-2 border border-white/15 p-4 sm:col-span-1">
                  <dd className="font-semibold">
                    {noites} <T t={noites === 1 ? S.noite : S.noites} />
                    {r.hospedes ? (
                      <>
                        {" · "}
                        {r.hospedes} <T t={S.pessoas} />
                      </>
                    ) : null}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <div className="mx-auto grid max-w-3xl gap-16 px-5 py-12 md:py-16 [&>section]:scroll-mt-24">
          {terminou && (
            <p className="border-l-2 border-ouro bg-pedra p-5">
              <T t={S.terminada} />
            </p>
          )}

          {/* Check-in online */}
          {!terminou && (
            <section id="checkin" aria-labelledby="t-checkin">
              <H2 id="checkin" t={S.checkin} />
              {checkin ? (
                <>
                  <div className="mt-6 rounded-sm border border-[#1f7a4a]/30 bg-[#e8f3ec] px-5 py-8 text-center">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1f5f3b]">
                      <T t={S.concluido} />
                    </p>
                    <p className="mt-2 font-display text-4xl text-[#1f5f3b]">
                      ✓ <T t={S.feito} />
                    </p>
                    <p className="mx-auto mt-3 max-w-md">
                      <T t={S.feitoObrigado} />
                    </p>
                    <p className="mt-6 text-sm text-cinza">
                      <T t={S.duvidas} />
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-3">
                      <a href={`https://wa.me/${anfitrioes.telefone}`} target="_blank" rel="noopener noreferrer" className="rounded-sm bg-[#1f7a4a] px-5 py-3 font-semibold text-white hover:bg-[#186139]">
                        WhatsApp
                      </a>
                      <a href={`tel:+${anfitrioes.telefone}`} className="rounded-sm border border-xisto/30 bg-white px-5 py-3 font-semibold tabular-nums hover:border-xisto">
                        {anfitrioes.telefoneVisivel}
                      </a>
                      <a href={guia.mapa} target="_blank" rel="noopener noreferrer" className="rounded-sm border border-xisto/30 bg-white px-5 py-3 font-semibold hover:border-xisto">
                        <T t={S.mapa} />
                      </a>
                    </div>
                  </div>
                  <details className="group mt-6 rounded-sm border border-xisto/15 bg-white">
                    <summary className="cursor-pointer list-none p-4 font-semibold marker:hidden">
                      <span className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>
                      <T t={S.rever} />
                    </summary>
                    <p className="px-4 text-sm text-cinza">
                      <T t={S.feitoTexto} />
                    </p>
                    <div className="p-4 pt-6">
                      <CheckinEstadia
                        token={token}
                        hospedesIniciais={r.hospedes ?? 2}
                        maxHospedes={guia.hospedesMax}
                        horaSugerida={horaSugerida}
                        temAssinatura={!!checkin.assinatura}
                        guardado={{
                          horaChegada: checkin.hora_chegada ?? horaSugerida,
                          telefone: checkin.telefone ?? "",
                          email: checkin.email ?? "",
                          notas: checkin.notas ?? "",
                          hospedes: paraNavegador(checkin.hospedes ?? []),
                        }}
                      />
                    </div>
                  </details>
                </>
              ) : (
                <>
                  <p className="mt-4 text-cinza">
                    <T t={direta ? S.checkinTextoDireta : S.checkinTexto} />
                  </p>
                  <div className="mt-6">
                    <CheckinEstadia
                      token={token}
                      hospedesIniciais={r.hospedes ?? 2}
                      maxHospedes={guia.hospedesMax}
                      horaSugerida={horaSugerida}
                      rascunho={
                        rascunho
                          ? {
                              horaChegada: rascunho.horaChegada,
                              telefone: rascunho.telefone,
                              email: rascunho.email,
                              notas: rascunho.notas,
                              hospedes: paraNavegador(rascunho.hospedes ?? []),
                            }
                          : null
                      }
                    />
                  </div>
                </>
              )}
            </section>
          )}

          {/* Chegada e entrada */}
          {!terminou && (
            <section id="chegada" aria-labelledby="t-chegada">
              <H2 id="chegada" t={S.chegada} />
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

              <h3 className="mt-10 text-2xl">
                <T t={S.entrar} />
              </h3>
              <ol className="mt-6 grid gap-8">
                {guia.passos.map((p, i) => (
                  <li key={i} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-4">
                    <span aria-hidden="true" className="font-display text-4xl leading-none text-ouro-escuro">
                      {i + 1}
                    </span>
                    <div>
                      <h4 className="text-xl font-semibold">
                        <T t={p.titulo} />
                      </h4>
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

              <div className="mt-10">
                {peloAnfitriao ? (
                  <p className="border border-dashed border-ouro/70 bg-pedra p-5">
                    <T t={direta ? S.cofreAnfitriao : S.cofreMensagem} />
                  </p>
                ) : !cofre ? (
                  <p className="border border-dashed border-ouro/70 bg-pedra p-5">
                    <T t={S.cofreFalta} />
                  </p>
                ) : !diaDoCofre ? (
                  <p className="border border-dashed border-ouro/70 bg-pedra p-5">
                    <T t={S.cofreAntes} />: <span className="first-letter:uppercase"><T t={data(r.checkin)} /></span>.
                  </p>
                ) : !checkin ? (
                  <p className="border border-dashed border-[#9a2b1f]/60 bg-pedra p-5 font-semibold">
                    <a href="#checkin" className="underline underline-offset-4">
                      <T t={S.cofreCheckin} />
                    </a>
                  </p>
                ) : !cofreVisivel ? (
                  <PedirCofre token={token} />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-4 border border-dashed border-ouro bg-preto px-5 py-5 text-white">
                      <div>
                        <p className="text-sm text-nevoa">
                          <T t={S.cofre} />
                        </p>
                        <p className="font-display text-5xl leading-tight tracking-[0.2em] text-ouro-claro tabular-nums">{cofre}</p>
                      </div>
                      <Copiar valor={cofre} escuro />
                    </div>
                    <p className="mt-4">
                      <T t={guia.cofreDepois} />
                    </p>
                    <a
                      href={wa(`Olá! Já entrámos no ${casa.nome}. Correu tudo bem.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-block rounded-sm bg-[#1f7a4a] px-5 py-3 font-semibold text-white hover:bg-[#186139]"
                    >
                      <T t={S.avisar} />
                    </a>
                  </>
                )}
              </div>
            </section>
          )}

          {/* Wi-Fi */}
          {wifi && !terminou && (
            <section id="wifi" aria-labelledby="t-wifi">
              <h2 id="t-wifi" className="text-3xl md:text-4xl">
                Wi-Fi
              </h2>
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

          {/* Regras */}
          <section id="regras" aria-labelledby="t-regras">
            <H2 id="regras" t={S.regras} />
            <ul className="mt-6 divide-y divide-xisto/15 border-y border-xisto/15">
              {guia.regras.map((x, i) => (
                <li key={i} className="py-3.5">
                  <T t={x} />
                </li>
              ))}
            </ul>
            <Link href={`/guia/${guia.slug}`} className="mt-6 inline-block border-b border-ouro pb-1 font-semibold hover:text-ouro-escuro">
              <T t={S.guia} /> →
            </Link>
          </section>

          {/* Contactos */}
          <section id="contactos" aria-labelledby="t-contactos" className="bg-preto p-6 text-white">
            <p className="text-nevoa">
              <T t={S.duvidas} />
            </p>
            <p className="mt-2 font-display text-3xl tabular-nums text-ouro-claro">{anfitrioes.telefoneVisivel}</p>
            <p className="text-nevoa">{anfitrioes.nomes}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={wa(`Olá! Tenho uma reserva no ${casa.nome} (${r.checkin}) e tenho uma questão: `)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-sm bg-[#1f7a4a] px-5 py-3 font-semibold text-white hover:bg-[#186139]"
              >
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
