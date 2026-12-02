import { get } from "@vercel/blob";
import { temSessao } from "@/app/gestao/lib/acesso";

// Serve uma fatura guardada no Vercel Blob (loja privada: precisa de autenticação para
// ler). Só quem tem sessão aberta na gestão é que consegue ver o ficheiro — o link
// "📎 Ver fatura" nas despesas passa sempre por aqui, nunca pela URL direta do Blob.
// Com ?download=1 força o descarregamento (Content-Disposition: attachment) em vez de
// abrir no browser.
export async function GET(request: Request) {
  if (!(await temSessao())) return new Response("Não autorizado", { status: 401 });

  const params = new URL(request.url).searchParams;
  const caminho = params.get("caminho");
  if (!caminho || !caminho.startsWith("faturas-despesas/")) return new Response("Pedido inválido", { status: 400 });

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
