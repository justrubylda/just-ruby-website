import { get } from "@vercel/blob";

// Serve ao público as fotos carregadas na gestão (página Fotos). A loja do Blob é privada,
// por isso as fotos passam por aqui; só o prefixo "fotos-site/" é servido.
export async function GET(_: Request, { params }: { params: Promise<{ caminho: string[] }> }) {
  const { caminho } = await params;
  const nome = caminho.join("/");
  if (!/^[a-z0-9-]+\/[\w.\-]+$/.test(nome)) return new Response("Pedido inválido", { status: 400 });
  const ficheiro = await get(`fotos-site/${nome}`, { access: "private" });
  if (!ficheiro || ficheiro.statusCode !== 200) return new Response("Não encontrado", { status: 404 });
  return new Response(ficheiro.stream, {
    headers: {
      "Content-Type": ficheiro.blob.contentType || "image/jpeg",
      // o nome tem sufixo aleatório: o ficheiro nunca muda
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
