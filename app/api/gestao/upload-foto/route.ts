import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { temSessao } from "@/app/gestao/lib/acesso";

// Token de upload direto para o Vercel Blob das fotos do site (página Fotos da gestão).
// Só com sessão aberta na gestão. A foto só aparece no site depois de registada pela ação
// registarFotosAcao.
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const resultado = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!(await temSessao())) throw new Error("Sem sessão: inicie sessão na gestão para carregar fotos.");
        if (!/^fotos-site\/[a-z0-9-]+\/[\w.\-]+$/.test(pathname)) throw new Error("Caminho de upload inválido.");
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp"],
          addRandomSuffix: true,
          maximumSizeInBytes: 15 * 1024 * 1024,
        };
      },
      onUploadCompleted: async () => {},
    });
    return Response.json(resultado);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
