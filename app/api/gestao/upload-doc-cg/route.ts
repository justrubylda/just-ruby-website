import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { temSessao } from "@/app/gestao/lib/acesso";

// Gera o token de upload direto para o Vercel Blob das faturas/recibos emitidos no
// CentralGest Cloud (guardados junto da reserva, campos fatura_ficheiro/recibo_ficheiro).
// Mesmo mecanismo do upload de despesas: o ficheiro vai direto do navegador para o
// armazenamento, e só quem tem sessão aberta na gestão é que pode pedir um token.
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json()) as HandleUploadBody;

  try {
    const resultado = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!(await temSessao())) throw new Error("Sem sessão: inicie sessão na gestão para carregar ficheiros.");
        if (!pathname.startsWith("faturas-cg/")) throw new Error("Caminho de upload inválido.");
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"],
          addRandomSuffix: true,
          maximumSizeInBytes: 15 * 1024 * 1024,
        };
      },
      onUploadCompleted: async () => {
        // nada a fazer aqui: o caminho só é gravado na reserva depois, pela ação
        // anexarFicheiroCGAcao, com o blob já carregado.
      },
    });
    return Response.json(resultado);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
