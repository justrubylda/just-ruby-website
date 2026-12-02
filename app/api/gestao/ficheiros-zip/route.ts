import { get } from "@vercel/blob";
import JSZip from "jszip";
import { temSessao } from "@/app/gestao/lib/acesso";

export const maxDuration = 60;

// Descarrega num só ZIP os ficheiros indicados (um ou mais ?caminho=faturas-despesas/...),
// tal como a página "Ficheiros das faturas" os agrupa — pelo mês da despesa, não pelo mês
// em que o ficheiro foi carregado (podem ser diferentes). O "mes" é só para o nome do ZIP.
export async function GET(request: Request) {
  if (!(await temSessao())) return new Response("Não autorizado", { status: 401 });

  const params = new URL(request.url).searchParams;
  const mes = params.get("mes") || "faturas";
  const caminhos = params.getAll("caminho").filter((c) => c.startsWith("faturas-despesas/"));
  if (caminhos.length === 0) return new Response("Não há ficheiros para descarregar.", { status: 404 });

  const zip = new JSZip();
  const nomesUsados = new Set<string>();
  for (const caminho of caminhos) {
    const ficheiro = await get(caminho, { access: "private" });
    if (!ficheiro || ficheiro.statusCode !== 200) continue;
    const bytes = await new Response(ficheiro.stream).arrayBuffer();
    let nome = caminho.split("/").pop() || caminho;
    while (nomesUsados.has(nome)) nome = `_${nome}`;
    nomesUsados.add(nome);
    zip.file(nome, bytes);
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
