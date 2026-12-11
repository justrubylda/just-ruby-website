import { get } from "@vercel/blob";
import { temSessao } from "@/app/gestao/lib/acesso";

// Serve um ficheiro guardado no Vercel Blob (loja privada: precisa de autenticação para
// ler). Só quem tem sessão aberta na gestão é que consegue ver o ficheiro — o link
// "📎 Ver fatura" nas despesas e o "Ver fatura/recibo" nas reservas passam sempre por
// aqui, nunca pela URL direta do Blob.
// Com ?download=1 força o descarregamento (Content-Disposition: attachment) em vez de
// abrir no browser.
const PREFIXOS_PERMITIDOS = ["faturas-despesas/", "faturas-cg/", "importacoes-faturas/"];

export async function GET(request: Request) {
  if (!(await temSessao())) return new Response("Não autorizado", { status: 401 });

  const params = new URL(request.url).searchParams;
  const caminho = params.get("caminho");
  if (!caminho || !PREFIXOS_PERMITIDOS.some((p) => caminho.startsWith(p))) return new Response("Pedido inválido", { status: 400 });

  const ficheiro = await get(caminho, { access: "private" });
  if (!ficheiro || ficheiro.statusCode !== 200) return new Response("Não encontrado", { status: 404 });

  const nomeFicheiro = caminho.split("/").pop() || "fatura";
  const disposicao = params.get("download")
    ? `attachment; filename="${nomeFicheiro}"`
    : ficheiro.blob.contentDisposition || "inline";

  return new Response(ficheiro.stream, {
    headers: {
      "Content-Type": ficheiro.blob.contentType || "application/octet-stream",
      "Content-Disposition": disposicao,
      "Cache-Control": "private, no-store",
    },
  });
}
