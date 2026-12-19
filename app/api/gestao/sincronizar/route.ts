import { temBaseDados } from "@/app/gestao/lib/db";
import { sincronizar } from "@/app/gestao/lib/sincronizar";
import { conferirSozinho } from "@/app/gestao/lib/contas";
import { ligarFaturasIlegiveis } from "@/app/gestao/lib/ligarFaturas";
import { lerEmailsOutlook } from "@/app/gestao/lib/emailsReservas";
import { sincronizarAgendaOutlook } from "@/app/gestao/lib/agendaOutlook";
import { avisarIndexNow } from "@/app/lib/indexnow";

// Chamado pela Vercel Cron (vercel.json).
// Em produção, a sincronização automática exige sempre um segredo forte.
// O User-Agent "vercel-cron" não é um mecanismo de autenticação: pode ser falsificado.
export const maxDuration = 60;

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;

  if (!segredo || segredo.length < 32) {
    console.error("[cron] CRON_SECRET ausente ou demasiado curto; sincronização recusada.");
    return Response.json(
      { ok: false, motivo: "sincronização automática não configurada" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // O aviso ao Bing nunca impede a sincronização dos calendários.
  const indexnow = await avisarIndexNow().catch((e) => ({ enviado: false, motivo: String(e) }));

  if (!temBaseDados()) {
    return Response.json(
      { ok: false, motivo: "sem base de dados", indexnow },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const r = await sincronizar();
  // Emails de reserva do Airbnb no Outlook (se estiver ligado); nunca impede o resto.
  const email = await lerEmailsOutlook().catch(() => null);
  // Entradas e limpezas na agenda do Outlook, com aviso 1 dia antes (nunca impede o resto).
  const agenda = await sincronizarAgendaOutlook().catch(() => null);
  // Faturas carregadas e ilegíveis: liga-as à mesma fatura vinda do e-Fatura (nunca impede o resto).
  const faturasLigadas = await ligarFaturasIlegiveis(1).catch(() => 0);
  // Conferência das contas (banco ↔ faturas ↔ reposições aos sócios ↔ reservas), sem interação.
  const contas = await conferirSozinho();
  return Response.json(
    { ok: true, ...(r ?? { recente: true }), email, agenda, contas: contas?.linhas ?? null, faturasLigadas, indexnow },
    { headers: { "Cache-Control": "no-store" } }
  );
}
