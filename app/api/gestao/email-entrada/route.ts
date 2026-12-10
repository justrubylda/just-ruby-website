import { assinaturaValida, receberMensagem } from "@/app/gestao/lib/entradaEmail";
import { gravarConfig, temBaseDados } from "@/app/gestao/lib/db";

// Aviso do Mailtrap quando chega um email reencaminhado pela regra do Outlook
// (ver app/gestao/lib/entradaEmail.ts). Só aceita pedidos com a assinatura certa.

type Evento = { event?: string; inbox_id?: number | string; message_id?: number | string; from?: string };

export async function POST(request: Request) {
  if (!temBaseDados()) return new Response(null, { status: 204 });
  const corpo = await request.text();
  if (corpo.length > 200_000) return new Response(null, { status: 413 });
  if (!(await assinaturaValida(corpo, request.headers.get("mailtrap-signature")))) return new Response(null, { status: 401 });
  let eventos: Evento[] = [];
  try {
    const j = JSON.parse(corpo) as { events?: Evento[] } | Evento[];
    eventos = Array.isArray(j) ? j : (j.events ?? []);
  } catch {
    return new Response(null, { status: 400 });
  }
  const resultados: string[] = [];
  for (const e of eventos.slice(0, 20)) {
    if (e.event && e.event !== "inbound.message_received") continue;
    if (e.inbox_id == null || e.message_id == null) continue;
    try {
      resultados.push(await receberMensagem(String(e.inbox_id), String(e.message_id), e.from ?? ""));
    } catch (err) {
      console.error("[email-entrada]", err);
      await gravarConfig("mailtrap_erro", `${new Date().toISOString()} · ${(err as Error).message}`);
      // 500: o Mailtrap volta a tentar mais tarde
      return new Response(null, { status: 500 });
    }
  }
  return Response.json({ ok: true, resultados });
}
