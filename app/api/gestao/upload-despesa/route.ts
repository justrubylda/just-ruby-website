import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { temSessao } from "@/app/gestao/lib/acesso";

// Gera o token de upload direto para o Vercel Blob (o ficheiro vai do telemóvel/navegador
// direto para o armazenamento, sem passar pelo limite de tamanho das Server Actions) e, no
// fim, confirma que o blob ficou mesmo guardado. Só quem tem sessão aberta na gestão é que
// pode pedir um token — sem isto, qualquer pessoa na internet conseguiria carregar ficheiros
// para a conta.
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json()) as HandleUploadBody;

  try {
    const resultado = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!(await temSessao())) throw new Error("Sem sessão: inicie sessão na gestão para carregar ficheiros.");
        if (!pathname.startsWith("faturas-despesas/")) throw new Error("Caminho de upload inválido.");
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"],
          addRandomSuffix: true,
          maximumSizeInBytes: 15 * 1024 * 1024,
        };
      },
      onUploadCompleted: async () => {
        // nada a fazer aqui: a despesa só é criada depois, pela ação criarDespesasUploadAcao,
        // com a lista de URLs devolvida pelo upload.
      },
    });
    return Response.json(resultado);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
