// Reduz uma foto (do telemóvel ou de uma câmara) antes de a enviar, para caber folgado no
// armazenamento gratuito: lado maior até 1800 px e qualidade 80% em JPEG. Fica sempre legível
// para uma fatura/recibo, mas passa de 2-5 MB para umas centenas de KB. PDFs e ficheiros que
// o navegador não consiga desenhar em canvas seguem tal como estão.
export async function comprimirImagem(ficheiro: File, LADO_MAX = 1800, qualidade = 0.8): Promise<File> {
  if (!ficheiro.type.startsWith("image/") || ficheiro.type === "image/svg+xml") return ficheiro;

  try {
    const bitmap = await createImageBitmap(ficheiro);
    const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
    const largura = Math.round(bitmap.width * escala);
    const altura = Math.round(bitmap.height * escala);

    const tela = document.createElement("canvas");
    tela.width = largura;
    tela.height = altura;
    const ctx = tela.getContext("2d");
    if (!ctx) return ficheiro;
    ctx.drawImage(bitmap, 0, 0, largura, altura);
    bitmap.close?.();

    const blob: Blob | null = await new Promise((resolve) => tela.toBlob(resolve, "image/jpeg", qualidade));
    if (!blob || blob.size >= ficheiro.size) return ficheiro;

    const nome = ficheiro.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nome, { type: "image/jpeg" });
  } catch {
    // navegador sem suporte para createImageBitmap/canvas, ou foto corrompida: envia original
    return ficheiro;
  }
}
