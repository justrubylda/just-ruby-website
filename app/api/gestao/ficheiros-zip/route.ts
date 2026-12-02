import { get, list } from "@vercel/blob";
import JSZip from "jszip";
import { temSessao } from "@/app/gestao/lib/acesso";

export const maxDuration = 60;

// Descarrega num só ZIP todas as faturas enviadas pelo site num dado mês (pasta
// faturas-despesas/AAAA-MM/ na Blob Store). Serve para dar um lote ao contabilista ou
// fazer uma cópia local, sem ter de descarregar ficheiro a ficheiro.
export async function GET(request: Request) {
  if (!(await temSessao())) return new Response("Não autorizado", { status: 401 });

  const mes = new URL(request.url).searchParams.get("mes");
  if (!mes || !/^\d{4}-\d{2}$/.test(mes)) return new Response("Mês inválido (use AAAA-MM).", { status: 400 });

  const prefixo = `faturas-despesas/${mes}/`;
  const { blobs } = await list({ prefix: prefixo, limit: 1000 });
  if (blobs.length === 0) return new Response("Não há ficheiros desse mês.", { status: 404 });

  const zip = new JSZip();
  for (const b of blobs) {
    const ficheiro = await get(b.pathname, { access: "private" });
    if (!ficheiro || ficheiro.statusCode !== 200) continue;
    const bytes = await new Response(ficheiro.stream).arrayBuffer();
    zip.file(b.pathname.slice(prefixo.length), bytes);
  }
  const conteudo = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

  return new Response(new Uint8Array(conteudo), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="faturas-${mes}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
