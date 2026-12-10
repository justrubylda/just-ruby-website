import { timingSafeEqual } from "node:crypto";
import { garantirTabelas, lerConfig, sql, temBaseDados } from "@/app/gestao/lib/db";

// Emails de reserva já certificados (reserva gravada no site, sem duplicados), para a tarefa
// agendada do Claude pôr a categoria "Tratado - Claude - Reserva" no Outlook. Protegido pelo
// código da tabela config (chave emails_codigo), mostrado na gestão. Só leitura.

const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(request: Request) {
  if (!temBaseDados()) return new Response(null, { status: 404 });
  await garantirTabelas();
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const codigo = await lerConfig("emails_codigo");
  if (!codigo || !t || !igual(t, codigo)) return new Response(null, { status: 404 });
  const linhas = await sql()`
    select e.assunto, e.plataforma, e.cod_reserva, e.recebido_em, r.hospede, r.checkin::text as checkin
    from emails_reservas e left join reservas r on r.id = e.reserva_id
    where e.estado = 'usado' and e.criado_em > now() - interval '45 days'
    order by e.recebido_em desc nulls last limit 100`;
  return Response.json({ categoria: "Tratado - Claude - Reserva", certificados: linhas }, { headers: { "Cache-Control": "no-store" } });
}
