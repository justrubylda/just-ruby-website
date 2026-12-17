import { agendaIcs, codigoAgendaCerto } from "@/app/gestao/lib/agenda";

// Agenda privada das estadias e das limpezas (todas as casas), para o Outlook subscrever.
// Só funciona com o código secreto (?t=...), que aparece em /gestao/calendario.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const t = new URL(request.url).searchParams.get("t");
  if (!(await codigoAgendaCerto(t))) return new Response("Não encontrado", { status: 404 });
  return new Response(await agendaIcs(), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="just-ruby-agenda.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
