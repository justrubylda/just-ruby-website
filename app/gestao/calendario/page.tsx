import { site } from "@/app/site";
import { apagarBloqueioAcao } from "../acoes";
import { exigirSessao } from "../lib/acesso";
import { dataPT, diasEntre, hojeISO } from "../lib/calculos";
import { linksDe } from "@/app/lib/disponibilidade";
import {
  AL_DO_SLUG,
  codigoCalendario,
  leiturasDoCalendario,
  linksExternos,
  importarBloqueiosDasPlataformas,
  listarBloqueios,
  ocupadoNoSite,
  periodosDasPlataformas,
  type Periodo,
} from "../lib/calendario";
import { temBaseDados } from "../lib/db";
import BotaoApagar from "../componentes/BotaoApagar";
import Copiar from "../componentes/Copiar";
import { SemBaseDados, Titulo, cartao } from "../componentes/ui";
import CalendarioCasa, { LEGENDA } from "./CalendarioCasa";
import FormBloqueio from "./FormBloqueio";
import FormCalendarioExterno from "./FormCalendarioExterno";
import { retirarCalendarioAcao, sincronizarAgendaAcao, trocarAgendaAcao } from "../acoes";
import { estadoAgendaOutlook } from "../lib/agendaOutlook";
import { codigoAgenda } from "../lib/agenda";

const quando = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
// As apps leem o calendário de tempos a tempos (o Airbnb e o Booking, várias vezes por dia).
const recente = (iso: string) => Date.now() - Date.parse(iso) < 2 * 86_400_000;

export default async function Calendario({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  // Primeiro, o que foi bloqueado no Airbnb/Booking passa sozinho para o site.
  let passaram = 0;
  try {
    passaram = (await importarBloqueiosDasPlataformas(linksDe)).novos;
  } catch (e) {
    console.error("[calendario] passagem automática falhou", e);
  }
  const [bloqueios, codigo, leituras, codigoDaAgenda, agendaOutlook] = await Promise.all([
    listarBloqueios(),
    codigoCalendario(),
    leiturasDoCalendario().catch(() => []),
    codigoAgenda(),
    estadoAgendaOutlook(),
  ]);
  const linkAgenda = `${site.url}/api/agenda?t=${codigoDaAgenda}`;
  const casas = Object.entries(AL_DO_SLUG);
  const hoje = hojeISO();
  const porCasa = await Promise.all(
    casas.map(async ([slug, al]) => {
      const [plat, site] = await Promise.all([periodosDasPlataformas(await linksExternos(slug)), ocupadoNoSite(al)]);
      const periodos: Periodo[] = [
        ...site.map((o) => ({ inicio: o.inicio, fim: o.fim, origem: "site" as const, nota: o.resumo })),
        ...plat.periodos,
      ];
      return { slug, al, periodos, erros: plat.erros, estados: plat.estados };
    }),
  );

  return (
    <div className="space-y-6">
      <Titulo sub="Bloqueie aqui as datas em que a casa está ocupada por fora (contrato, uso próprio…). O Airbnb e o Booking fecham-nas sozinhos.">
        Bloqueios e calendários
      </Titulo>

      {sp.ok && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Datas bloqueadas.</p>}
      {passaram > 0 && (
        <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">
          {passaram} bloqueio(s) feito(s) no Airbnb ou no Booking passaram agora para o site.
        </p>
      )}
      {sp.ligado && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Calendário junto: o site já o lê.</p>}
      {sp.desligado && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Calendário retirado: o site deixou de o ler.</p>}
      {sp.apagado && <p className="rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Bloqueio apagado: as datas voltam a ficar livres.</p>}

      <section className={cartao}>
        <h2 className="font-display text-xl">Tudo o que está ocupado</h2>
        <p className="mt-1 text-sm text-cinza">
          Site, Airbnb e Booking juntos, lidos agora. O que for bloqueado no Airbnb ou no Booking passa sozinho para o
          site (ao abrir esta página e todas as manhãs). Cada cor diz de onde vem a data.
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {LEGENDA.map((l) => (
            <li key={l.origem} className="flex items-center gap-1.5">
              <span
                className={`inline-block h-3 w-3 rounded-sm ${
                  { site: "bg-ouro", "airbnb-reserva": "bg-[#e0565b]", "airbnb-bloqueio": "bg-[#f3c3c5]", booking: "bg-[#1f4e79]", outra: "bg-[#6b4fa0]" }[l.origem]
                }`}
              />
              {l.texto}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-[#f6f4f0] ring-1 ring-black/10" />
            Livre
          </li>
        </ul>
        <div className="mt-5 space-y-8">
          {porCasa.map((c) => (
            <div key={c.slug}>
              <h3 className="mb-3 font-display text-lg">{c.al}</h3>
              <CalendarioCasa hoje={hoje} periodos={c.periodos} erros={c.erros} />
            </div>
          ))}
        </div>
      </section>

      <section className={cartao}>
        <h2 className="mb-4 font-display text-xl">Bloquear datas</h2>
        <FormBloqueio casas={casas.map(([, al]) => al)} hoje={hoje} />
        <p className="mt-4 text-xs text-cinza">
          O Airbnb e o Booking vão buscar este calendário de tempos a tempos: um bloqueio novo pode demorar algumas horas a
          aparecer lá. Para hoje ou amanhã, bloqueie também na app.
        </p>
      </section>

      <section className={cartao}>
        <h2 className="mb-3 font-display text-xl">Datas bloqueadas no site</h2>
        {bloqueios.length === 0 ? (
          <p className="text-cinza">Não há bloqueios a partir de hoje.</p>
        ) : (
          <ul className="divide-y divide-black/5">
            {bloqueios.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">
                    {b.al} · {dataPT(b.inicio)} → {dataPT(b.fim)}{" "}
                    <span className="font-normal text-cinza">({diasEntre(b.inicio, b.fim)} noites)</span>
                  </p>
                  {b.motivo && <p className="text-sm text-cinza">{b.motivo}</p>}
                  {b.origem && b.origem !== "site" && (
                    <p className="text-xs text-cinza">
                      Ao desbloquear aqui, desbloqueie também no {b.origem === "booking" ? "Booking" : "Airbnb"}.
                    </p>
                  )}
                </div>
                <form action={apagarBloqueioAcao}>
                  <input type="hidden" name="id" value={b.id} />
                  <BotaoApagar texto="Desbloquear" />
                </form>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-cinza">
          As reservas que não são do Airbnb nem do Booking (diretas, do site, contratos…) também fecham as datas nas
          plataformas. Ficam em Reservas.
        </p>
      </section>

      <section id="agenda" className={cartao}>
        <h2 className="font-display text-xl">Agenda do Outlook: entradas e limpezas</h2>
        <p className="mt-1 text-sm text-cinza">
          O site põe cada entrada (17:00) e cada limpeza (dia da saída, 11:00–16:00, com aviso quando entra alguém no
          mesmo dia) numa agenda do Outlook just_ruby@outlook.pt para cada casa (“Kingdom of Stone · Entradas e limpezas”…, cada uma com a sua cor), com{" "}
          <b>aviso no telemóvel 1 dia antes</b>. Atualiza-se todos os dias, ao abrir Reservas e com o botão abaixo; reservas
          mudadas ou canceladas também mudam ou saem da agenda. Leva só o primeiro nome do hóspede, quantos são e a
          plataforma.
        </p>
        {sp.agendaOutlook === "erro" && (
          <p className="mt-2 text-sm text-[#8a2b1f]">Não consegui pôr na agenda: {agendaOutlook.erro}</p>
        )}
        {sp.agendaOutlook && sp.agendaOutlook !== "erro" && (
          <p className="mt-2 text-sm text-[#1f5f2b]">
            {(() => {
              const [c, m, a] = sp.agendaOutlook.split("-");
              return `Agenda atualizada: ${c} novos, ${m} mudados, ${a} apagados.`;
            })()}
          </p>
        )}
        <p className="mt-2 text-sm">
          {agendaOutlook.erro ? (
            <span className="text-[#8a2b1f]">✗ {agendaOutlook.erro}</span>
          ) : agendaOutlook.ultima ? (
            <span className="text-[#1f5f2b]">✓ Agenda atualizada pela última vez a {quando(agendaOutlook.ultima)}</span>
          ) : (
            <span className="text-cinza">Ainda não foi posta na agenda.</span>
          )}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {(agendaOutlook.erro || !agendaOutlook.ultima) && (
            <a href="/api/gestao/outlook" className="rounded-md bg-[#8a2b1f] px-3 py-1.5 text-sm font-semibold text-white">
              Autorizar a agenda no Outlook
            </a>
          )}
          <form action={sincronizarAgendaAcao}>
            <button className="rounded-md bg-[#1d1d1b] px-3 py-1.5 text-sm font-semibold text-white">Pôr já na agenda do Outlook</button>
          </form>
        </div>
        <p className="mt-2 text-xs text-cinza">
          Para os avisos chegarem ao telemóvel: app Outlook com a conta just_ruby@outlook.pt e notificações de calendário
          ligadas. Se aparecer “não tem acesso à agenda”, carregue em “Autorizar a agenda no Outlook”, entre com
          just_ruby@outlook.pt e aceite: volta aqui com a agenda já posta.
        </p>

        <h3 className="mt-6 font-semibold">Alternativa: link para subscrever (sem avisos)</h3>
        <p className="mt-1 text-sm text-cinza">
          Estadias (dia inteiro) e limpezas de todas as casas, para outra agenda (Google, iPhone…). O Outlook não dá avisos
          de calendários subscritos; se usar a agenda acima, não subscreva este link no mesmo Outlook (ficava em duplicado).
          Link privado: não o partilhe.
        </p>
        {sp.agenda === "nova" && (
          <p className="mt-2 text-sm text-[#1f5f2b]">Link novo criado. O antigo deixou de funcionar: subscreva de novo no Outlook.</p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded bg-[#f6f4f0] px-2 py-1.5 text-xs">{linkAgenda}</code>
          <Copiar texto={linkAgenda} />
        </div>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          <li>Copiar o link acima.</li>
          <li>
            Em outlook.live.com (entrar com a conta da empresa): Calendário → Adicionar calendário → Subscrever a partir da
            Web.
          </li>
          <li>Colar o link, nome “JUST RUBY · Estadias e limpezas”, escolher uma cor e Importar.</li>
        </ol>
        <form action={trocarAgendaAcao} className="mt-3">
          <BotaoApagar texto="Trocar o link" confirmacao="Criar um link novo? O antigo deixa de funcionar e é preciso subscrever de novo no Outlook." />
        </form>
      </section>

      <section id="sincronizacao" className={cartao}>
        <h2 className="font-display text-xl">Sincronização com o Airbnb, o Booking e outras apps</h2>
        <p className="mt-1 text-sm text-cinza">
          Funciona nos dois sentidos, por calendários iCal: o site lê o calendário de cada app e cada app lê o calendário
          do site. As apps vão buscá-lo de tempos a tempos (algumas horas), não é instantâneo. Links privados: não os
          partilhe.
        </p>
        <div className="mt-5 space-y-8">
          {porCasa.map((c) => {
            const link = `${site.url}/api/calendario/${c.slug}.ics?t=${codigo}`;
            const lidas = leituras.filter((l) => l.slug === c.slug);
            return (
              <div key={c.slug}>
                <h3 className="font-display text-lg">{c.al}</h3>

                <p className="mt-3 text-sm font-semibold">1. Das apps para o site (o site lê)</p>
                {c.estados.length === 0 ? (
                  <p className="mt-1 text-sm text-[#8a2b1f]">Nenhum calendário ligado: o site não sabe o que se reserva nas apps.</p>
                ) : (
                  <ul className="mt-1 divide-y divide-black/5 text-sm">
                    {c.estados.map((e) => (
                      <li key={`${e.id ?? "v"}-${e.nome}-${e.host}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          <span className={e.ok ? "text-[#1f5f2b]" : "text-[#8a2b1f]"}>{e.ok ? "✓" : "✗"}</span>{" "}
                          <b>{e.nome}</b> <span className="text-cinza">({e.host})</span> ·{" "}
                          {e.ok ? `lido agora, ${e.eventos} ocupação(ões) a partir de hoje` : `não consegui ler: ${e.erro}`}
                          {e.id == null && <span className="text-xs text-cinza"> · definido na Vercel</span>}
                        </span>
                        {e.id != null && (
                          <form action={retirarCalendarioAcao}>
                            <input type="hidden" name="id" value={e.id} />
                            <BotaoApagar texto="Retirar" />
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <FormCalendarioExterno slug={c.slug} />
                <p className="mt-1 text-xs text-cinza">
                  Cada reserva de outra app (Vrbo…) entra no site e fecha também essas datas no Airbnb e no Booking. No
                  Booking: Tarifas e disponibilidade → Sincronizar calendários → Exportar. No Airbnb: Calendário →
                  Disponibilidade → Associar calendários → Exportar calendário.
                </p>

                <p className="mt-5 text-sm font-semibold">2. Do site para as apps (as apps leem)</p>
                <div className="mt-1 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded bg-[#f6f4f0] px-2 py-1.5 text-xs">{link}</code>
                  <Copiar texto={link} />
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {["Airbnb", "Booking"].map((app) => {
                    const l = lidas.find((x) => x.quem === app);
                    return (
                      <li key={app}>
                        {l ? (
                          <span className={recente(l.em) ? "text-[#1f5f2b]" : "text-[#7a4b00]"}>
                            {recente(l.em) ? "✓" : "!"} <b>{app}</b> leu o calendário do site pela última vez a {quando(l.em)}
                          </span>
                        ) : (
                          <span className="text-[#8a2b1f]">
                            ✗ <b>{app}</b> ainda não leu o calendário do site (desde 15/12/2026, quando se começou a registar)
                          </span>
                        )}
                      </li>
                    );
                  })}
                  {lidas
                    .filter((l) => l.quem !== "Airbnb" && l.quem !== "Booking")
                    .map((l) => (
                      <li key={l.quem} className="text-cinza">
                        {l.quem} leu a {quando(l.em)} <span className="text-xs">({l.ua || "sem identificação"})</span>
                      </li>
                    ))}
                </ul>
              </div>
            );
          })}
        </div>
        <ul className="mt-6 list-disc space-y-1 pl-5 text-sm">
          <li>
            <b>Airbnb</b>: Calendário → Disponibilidade → Associar calendários → Associar a outro site → colar o link do
            site em “Ligação do outro site”, nome “JUST RUBY”.
          </li>
          <li>
            <b>Booking</b>: Tarifas e disponibilidade → Sincronizar calendários → Adicionar ligação → colar o link do site,
            nome “JUST RUBY”.
          </li>
          <li>
            <b>Outra app</b> (Vrbo, Google…): importar calendário por link (iCal) e colar o link do site.
          </li>
        </ul>
      </section>
    </div>
  );
}
