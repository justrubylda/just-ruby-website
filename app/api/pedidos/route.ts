import { site, todasAsCasas } from "@/app/site";
import { MAX_ADULTOS, MAX_CRIANCAS } from "@/app/lib/lotacao";
import { garantirTabelas, sql, temBaseDados } from "@/app/gestao/lib/db";
import { acessoBloqueado, registarFalhaAcesso } from "@/app/gestao/lib/limite-acesso";
import { tabelasPrecos } from "@/app/gestao/lib/precos";
import { orcamento } from "@/app/lib/orcamento";
import { enviarPedidoParaOutlook } from "@/app/gestao/lib/emailsReservas";

// Guarda os pedidos de disponibilidade feitos no formulário do site, para aparecerem
// na área de gestão. Botão "Enviar pedido" (via "site", 17/12/2026): o próprio site faz chegar o
// pedido ao Outlook (just_ruby@outlook.pt), com o email do hóspede para responder. Os outros
// botões continuam a abrir o email (Outlook primeiro) ou o WhatsApp do hóspede.

const dataOk = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const corta = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const emailOk = (s: string) => /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(s) && s.length <= 200;
const VIAS: Record<string, string> = { whatsapp: "WhatsApp", email: "email", site: "site" };
const dataPT = (iso: string) => iso.split("-").reverse().join("/");

export async function POST(request: Request) {
  let d: Record<string, unknown>;
  try {
    const t = await request.text();
    if (t.length > 5000) return new Response(null, { status: 413 });
    d = JSON.parse(t);
  } catch {
    return new Response(null, { status: 400 });
  }
  const direto = d.via === "site";
  // campo escondido preenchido = robô (responde como se tivesse corrido bem)
  if (d.site) return direto ? Response.json({ ok: true }) : new Response(null, { status: 204 });
  // Sem base de dados não há onde guardar nem ligação ao Outlook (o token está na base de dados).
  if (!temBaseDados()) return new Response(null, { status: direto ? 502 : 204 });
  // No máximo 8 pedidos em 15 minutos por visitante (só um hash, nunca o IP), contra robôs.
  if (await acessoBloqueado("pedidos")) return new Response(null, { status: 429 });
  await registarFalhaAcesso("pedidos");
  const casa = todasAsCasas.find((c) => c.slug === d.casa)?.slug;
  if (!casa || !dataOk(d.chegada) || !dataOk(d.partida) || String(d.partida) <= String(d.chegada))
    return new Response(null, { status: 400 });
  const adultos = Math.min(MAX_ADULTOS, Math.max(1, Math.round(Number(d.hospedes) || 1)));
  const criancas = Math.min(MAX_CRIANCAS, Math.max(0, Math.round(Number(d.criancas) || 0)));
  const hospedes = adultos + criancas;
  const nome = corta(d.nome, 120);
  const email = corta(d.email, 200).toLowerCase();
  const telefone = corta(d.telefone, 40).replace(/[^\d+ ()-]/g, "");
  const mensagem = corta(d.mensagem, 1500);
  if (direto && (!nome || !emailOk(email))) return new Response(null, { status: 400 });
  let preco: number | null = null;
  let guardado = false;
  try {
    await garantirTabelas();
    // Preço que o site mostrou ao hóspede (calculado aqui, não se confia no navegador).
    preco = orcamento((await tabelasPrecos())[casa], String(d.chegada), String(d.partida))?.total ?? null;
    const [{ n }] = await sql()`select count(*)::int as n from pedidos where criado_em > now() - interval '1 hour'`;
    if (n > 30) return new Response(null, { status: 429 });
    // O mesmo pedido enviado outra vez (mesma casa, datas, hóspedes e nome, ainda por tratar):
    // atualiza-se o que já existe em vez de criar uma cópia (pedido do Bruno, 18/12/2026:
    // apareciam 4 pedidos iguais na gestão por cada vez que se carregava num botão).
    const [repetido] = await sql()`update pedidos set criado_em = now(),
        via = ${VIAS[String(d.via)] ?? "email"}, preco = ${preco},
        mensagem = coalesce(${mensagem || null}, mensagem),
        email = coalesce(${email || null}, email), telefone = coalesce(${telefone || null}, telefone)
      where id = (select id from pedidos where estado = 'novo' and casa = ${casa}
        and chegada = ${String(d.chegada)} and partida = ${String(d.partida)} and hospedes = ${hospedes}
        and lower(trim(coalesce(nome, ''))) = ${nome.toLowerCase()}
        order by criado_em desc limit 1)
      returning id`;
    if (!repetido)
      await sql()`insert into pedidos (casa, chegada, partida, hospedes, nome, mensagem, via, preco, email, telefone)
        values (${casa}, ${String(d.chegada)}, ${String(d.partida)}, ${hospedes}, ${nome || null},
          ${mensagem || null}, ${VIAS[String(d.via)] ?? "email"}, ${preco}, ${email || null}, ${telefone || null})`;
    guardado = true;
  } catch (e) {
    console.error("[pedidos] não consegui guardar", e);
    if (!direto) return new Response(null, { status: 500 });
  }
  if (!direto) return new Response(null, { status: 204 });

  // Envio direto: o pedido vai para o Outlook. Basta um dos dois (Outlook ou gestão) para o
  // pedido não se perder; se falharem ambos, o hóspede é avisado para usar o botão do email.
  const nomeCasa = todasAsCasas.find((c) => c.slug === casa)?.nome ?? casa;
  const linhas = [
    "Pedido de disponibilidade feito no site justruby.pt",
    "",
    `Alojamento: ${nomeCasa}`,
    `Chegada: ${dataPT(String(d.chegada))}`,
    `Partida: ${dataPT(String(d.partida))}`,
    `Adultos: ${adultos}`,
    `Crianças até 4 anos: ${criancas}`,
    ...(preco != null ? [`Preço mostrado no site: ${preco.toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}`] : []),
    "",
    `Nome: ${nome}`,
    `Email: ${email}`,
    ...(telefone ? [`Telefone: ${telefone}`] : []),
    ...(d.lingua ? [`Língua do site: ${corta(d.lingua, 5)}`] : []),
    ...(mensagem ? ["", "Mensagem:", mensagem] : []),
    "",
    "Para responder ao hóspede, basta carregar em Responder.",
    ...(guardado ? ["O pedido também está em justruby.pt/gestao/pedidos."] : []),
  ];
  const enviado = await enviarPedidoParaOutlook({
    para: site.email,
    assunto: `Pedido do site: ${nomeCasa}, ${dataPT(String(d.chegada))} a ${dataPT(String(d.partida))} (${nome})`,
    texto: linhas.join("\n"),
    responderA: email,
    nome,
  }).catch(() => false);
  if (!enviado && !guardado) return new Response(null, { status: 502 });
  return Response.json({ ok: true });
}
