import { createHash } from "node:crypto";
import { garantirTabelas, sql, temBaseDados } from "@/app/gestao/lib/db";

// Regista uma página vista no site público (ver app/components/ContadorVisitas.tsx).
// Anónimo: não usa cookies e não guarda o IP. Para contar pessoas diferentes em cada dia,
// guarda só um resumo (hash) do IP + navegador + dia, que muda todos os dias e não permite
// saber quem é. Só conta em produção (a pré-visualização não mistura dados de teste).

const ROBO = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|monitor|curl|wget|python|vercel/i;

function origemDe(referrer: string): string {
  if (!referrer) return "Direto";
  let host = "";
  try {
    host = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "Direto";
  }
  if (!host || host.endsWith("justruby.pt") || host.endsWith("vercel.app")) return "Direto";
  const regras: [RegExp, string][] = [
    [/(^|\.)google\./, "Google"],
    [/(^|\.)bing\.com$/, "Bing"],
    [/airbnb\./, "Airbnb"],
    [/booking\.com$/, "Booking"],
    [/(facebook\.com|fb\.com|fb\.me)$/, "Facebook"],
    [/instagram\.com$/, "Instagram"],
    [/(whatsapp\.com|wa\.me)$/, "WhatsApp"],
    [/(duckduckgo\.com|yahoo\.|ecosia\.org|qwant\.com|yandex\.|baidu\.com)/, "Outros motores de pesquisa"],
    [/(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)/, "Assistentes de IA"],
    [/(outlook\.|live\.com|mail\.)/, "Email"],
  ];
  for (const [r, nome] of regras) if (r.test(host)) return nome;
  return host.slice(0, 80);
}

function aparelhoDe(ua: string) {
  if (/ipad|tablet/i.test(ua)) return "Tablet";
  if (/mobi|android|iphone/i.test(ua)) return "Telemóvel";
  return "Computador";
}

function linguaDe(caminho: string) {
  const m = caminho.match(/^\/(en|es|fr)(\/|$)/);
  return m ? m[1] : "pt";
}

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "production" || !temBaseDados()) return new Response(null, { status: 204 });
  const ua = request.headers.get("user-agent") || "";
  if (!ua || ROBO.test(ua)) return new Response(null, { status: 204 });
  let d: { caminho?: unknown; origem?: unknown };
  try {
    const t = await request.text();
    if (t.length > 2000) return new Response(null, { status: 413 });
    d = JSON.parse(t);
  } catch {
    return new Response(null, { status: 400 });
  }
  const caminho = typeof d.caminho === "string" ? d.caminho.split(/[?#]/)[0].slice(0, 200) : "";
  if (!caminho.startsWith("/") || /^\/(gestao|guia|estadia|api)(\/|$)/.test(caminho))
    return new Response(null, { status: 204 });
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const dia = new Date().toISOString().slice(0, 10);
  const sal = process.env.CRON_SECRET || "justruby";
  const visitante = createHash("sha256").update(`${sal}|${dia}|${ip}|${ua}`).digest("hex").slice(0, 16);
  const pais = (request.headers.get("x-vercel-ip-country") || "").slice(0, 2).toUpperCase() || null;
  try {
    await garantirTabelas();
    await sql()`insert into visitas (caminho, lingua, origem, aparelho, pais, visitante)
      values (${caminho}, ${linguaDe(caminho)}, ${origemDe(typeof d.origem === "string" ? d.origem : "")},
        ${aparelhoDe(ua)}, ${pais}, ${visitante})`;
  } catch (e) {
    console.error("[visita] não consegui guardar", e);
  }
  return new Response(null, { status: 204 });
}
