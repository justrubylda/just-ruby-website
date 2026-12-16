import "server-only";

import { lerMrz, type LeituraMrz } from "@/app/components/estadia/mrz";

// "Digitalizar documento" do check-in online: lê a zona de leitura ótica (MRZ) de uma foto do
// passaporte ou do cartão de identidade, com OCR local (Tesseract, sem IA e sem serviços de
// fora). A foto é lida só em memória e não fica guardada em lado nenhum.

const LETRAS_MRZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";

/** Prepara a foto: cinzento, contraste e tamanho bom para o OCR; devolve também o terço de baixo
 * (onde costuma estar a MRZ) ampliado, para uma segunda tentativa. */
async function preparar(bytes: Uint8Array): Promise<Buffer[]> {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const img = await loadImage(Buffer.from(bytes));
  const escala = Math.min(1, 2000 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * escala));
  const desenhar = (sy: number, sh: number, largura: number) => {
    const f = largura / img.width;
    const c = createCanvas(largura, Math.max(1, Math.round(sh * f)));
    const ctx = c.getContext("2d");
    ctx.filter = "grayscale(1) contrast(1.4)";
    ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, c.width, c.height);
    return c.toBuffer("image/png");
  };
  return [desenhar(0, img.height, w), desenhar(Math.round(img.height * 0.55), Math.round(img.height * 0.45), Math.min(2400, Math.round(w * 1.4)))];
}

/** Lê o documento. Nunca atira erro: devolve null se não conseguir ler a MRZ com confiança. */
export async function lerDocumento(bytes: Uint8Array, opcoes: { limiteMs?: number; langPath?: string } = {}): Promise<LeituraMrz | null> {
  const limiteMs = opcoes.limiteMs ?? 30000;
  let imagens: Buffer[];
  try {
    imagens = await preparar(bytes);
  } catch {
    return null; // não é uma imagem que se consiga abrir
  }
  // Os mesmos cuidados do OCR das faturas (extrairFatura.ts): com errorHandler e tempo máximo,
  // um OCR que não arranca nunca deita abaixo o servidor nem fica pendurado.
  let falhar: (e: unknown) => void = () => {};
  const erro = new Promise<never>((_, rej) => {
    falhar = rej;
  });
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const tempo = new Promise<never>((_, rej) => {
    relogio = setTimeout(() => rej(new Error("OCR demorou demasiado")), limiteMs);
  });
  erro.catch(() => {});
  tempo.catch(() => {});
  const { createWorker } = await import("tesseract.js");
  const aCriar = createWorker("eng", undefined, {
    cachePath: "/tmp",
    errorHandler: (e: unknown) => falhar(e),
    ...(opcoes.langPath ? { langPath: opcoes.langPath } : {}),
  });
  try {
    const worker = await Promise.race([aCriar, erro, tempo]);
    try {
      await Promise.race([worker.setParameters({ tessedit_char_whitelist: LETRAS_MRZ }), erro, tempo]);
      for (const img of imagens) {
        const { data } = await Promise.race([worker.recognize(img), erro, tempo]);
        const r = lerMrz(data.text || "");
        if (r) return r;
      }
    } finally {
      void worker.terminate().catch(() => {});
    }
  } catch {
    aCriar.then((w) => w.terminate()).catch(() => {});
  } finally {
    clearTimeout(relogio);
  }
  return null;
}
