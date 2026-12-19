import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { temSessao } from "@/app/gestao/lib/acesso";
import { sincronizarAgendaOutlook } from "@/app/gestao/lib/agendaOutlook";
import { lerEmailsOutlook, ligarOutlook, outlookConfigurado, urlLigarOutlook } from "@/app/gestao/lib/emailsReservas";

// Ligar o site à caixa just_ruby@outlook.pt (Microsoft Graph, só leitura).
// 1.º pedido (sem "code"): vai para a página de entrada da Microsoft.
// 2.º pedido (a Microsoft volta com "code"): guarda o token e lê logo os emails.
// O endereço de retorno tem de estar registado na aplicação (Entra → Authentication):
// https://www.justruby.pt/api/gestao/outlook (e o da pré-visualização, se se quiser testar lá).

const COOKIE_ESTADO = "jr_outlook_estado";

function enderecoRetorno(request: Request) {
  if (process.env.MS_REDIRECT_URI) return process.env.MS_REDIRECT_URI;
  const u = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? u.host;
  const proto = request.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return `${proto}://${host}/api/gestao/outlook`;
}

const voltar = (request: Request, q: string) =>
  Response.redirect(new URL(`/gestao/reservas/nova?${q}`, enderecoRetorno(request)), 303);

export async function GET(request: Request) {
  if (!(await temSessao())) return Response.redirect(new URL("/gestao/entrar", request.url), 303);
  if (!outlookConfigurado()) return voltar(request, "outlook=sem-configuracao");
  const u = new URL(request.url);
  const c = await cookies();
  const redirectUri = enderecoRetorno(request);

  const erro = u.searchParams.get("error");
  if (erro) return voltar(request, `outlook=erro&motivo=${encodeURIComponent(u.searchParams.get("error_description") ?? erro)}`);

  const codigo = u.searchParams.get("code");
  if (!codigo) {
    const estado = randomBytes(24).toString("hex");
    c.set(COOKIE_ESTADO, estado, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/gestao/outlook", maxAge: 600 });
    return Response.redirect(urlLigarOutlook(estado, redirectUri), 303);
  }

  const esperado = c.get(COOKIE_ESTADO)?.value;
  c.delete(COOKIE_ESTADO);
  if (!esperado || esperado !== u.searchParams.get("state")) return voltar(request, "outlook=erro&motivo=pedido%20expirado");
  try {
    await ligarOutlook(codigo, redirectUri);
  } catch (e) {
    return voltar(request, `outlook=erro&motivo=${encodeURIComponent((e as Error).message)}`);
  }
  await lerEmailsOutlook();
  // Entradas e limpezas logo na agenda do Outlook (com aviso 1 dia antes). Nunca impede a ligação.
  const agenda = await sincronizarAgendaOutlook().catch(() => null);
  if (agenda && !("erro" in agenda))
    return Response.redirect(
      new URL(`/gestao/calendario?agendaOutlook=${agenda.criados}-${agenda.mudados}-${agenda.apagados}#agenda`, enderecoRetorno(request)),
      303,
    );
  return voltar(request, "outlook=ligado");
}
