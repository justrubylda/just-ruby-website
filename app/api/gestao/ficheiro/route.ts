import { get } from "@vercel/blob";
import { temSessao } from "@/app/gestao/lib/acesso";

// Serve uma fatura guardada no Vercel Blob (loja privada: precisa de autenticação para
// ler). Só quem tem sessão aberta na gestão é que consegue ver o ficheiro — o link
// "📎 Ver fatura" nas despesas passa sempre por aqui, nunca pela URL direta do Blob.
export async function GET(request: Request) {
  if (!(await temSessao())) return new Response("Não autorizado", { status: 401 });

  const caminho = new URL(request.url).searchParams.get("caminho");
  if (!caminho || !caminho.startsWith("faturas-despesas/")) return new Response("Pedido inválido", { status: 400 });

  const ficheiro = await get(caminho, { access: "private" });
  if (!ficheiro || ficheiro.statusCode !== 200) return new Response("Não encontrado", { status: 404 });

  return new Response(ficheiro.stream, {
    headers: {
      "Content-Type": ficheiro.blob.contentType || "application/octet-stream",
      "Content-Disposition": ficheiro.blob.contentDisposition || "inline",
      "Cache-Control": "private, no-store",
    },
  });
}
