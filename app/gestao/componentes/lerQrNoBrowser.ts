// Lê o código QR da AT na foto ORIGINAL, no próprio telemóvel/computador, antes de a foto ser
// endireitada e reduzida para enviar. Na foto reduzida (1800 px) os quadradinhos do QR de um
// talão ficam muitas vezes pequenos demais para se lerem no servidor; aqui ainda estão nítidos.
// Usa o leitor de códigos do próprio navegador (BarcodeDetector, no Chrome/Android) quando
// existe, e senão a mesma procura por janelas do servidor (jsQR). Sem IA. Nunca atira erro.

import { camposDoQrAT, qrDaImagem } from "../lib/qrProcura";

type Detetor = { detect(fonte: ImageBitmap): Promise<{ rawValue: string }[]> };
type ConstrutorDetetor = new (o: { formats: string[] }) => Detetor;

const LADO_MAX = 3000; // chega para ler o QR e não pesa demasiado no telemóvel

/** Devolve o texto do QR da AT ("A:5...*B:...*F:...*G:...") ou null se não houver. */
export async function lerQrNoBrowser(ficheiro: File): Promise<string | null> {
  if (!ficheiro.type.startsWith("image/") || ficheiro.type === "image/svg+xml") return null;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(ficheiro);
    const Nativo = (globalThis as { BarcodeDetector?: ConstrutorDetetor }).BarcodeDetector;
    if (Nativo) {
      try {
        const codigos = await new Nativo({ formats: ["qr_code"] }).detect(bitmap);
        for (const c of codigos) if (c.rawValue && camposDoQrAT(c.rawValue)) return c.rawValue;
      } catch {
        // detetor sem suporte para QR neste aparelho — segue para o jsQR
      }
    }
    const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
    const largura = Math.max(1, Math.round(bitmap.width * escala));
    const altura = Math.max(1, Math.round(bitmap.height * escala));
    const tela = document.createElement("canvas");
    tela.width = largura;
    tela.height = altura;
    const ctx = tela.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, largura, altura);
    const { data } = ctx.getImageData(0, 0, largura, altura);
    const qr = qrDaImagem({ data, width: largura, height: altura }, true, Date.now() + 5000);
    return qr?.textoOriginal ?? null;
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}
