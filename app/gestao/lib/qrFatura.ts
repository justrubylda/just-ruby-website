// Lê o código QR da fatura (obrigatório em Portugal) a partir de uma foto JPG/PNG ou de um PDF e
// interpreta os campos normalizados pela AT: A=NIF do emitente, D=tipo, F=data AAAA-MM-DD, G=nº
// do documento, I/J/K=bases e IVA por taxa (Continente/Açores/Madeira), N=total de impostos,
// O=total com impostos. Corre no próprio site, sem IA.
// Não importa "server-only" para poder ser testado isoladamente.

import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { qrDaImagem, type CamposQr, type Imagem } from "./qrProcura";

export { camposDoQrAT, type CamposQr } from "./qrProcura";

/** Prepara uma imagem tirada de dentro do PDF para o jsQR: pinta as zonas transparentes de branco
 * (as máscaras de imagem vêm transparentes fora do desenho), acrescenta uma margem branca e, se
 * for pequena (o QR guardado com 1 píxel por módulo, ampliado só na página), amplia-a. */
function prepararParaQr(src: { data: Uint8Array | Uint8ClampedArray; width: number; height: number }): Imagem {
  // As imagens do PDF podem vir em cinzento (1 canal), RGB (3) ou RGBA (4).
  const canais = Math.max(1, Math.round(src.data.length / (src.width * src.height)));
  const escala = Math.max(1, Math.min(8, Math.ceil(300 / Math.max(src.width, src.height))));
  const margem = 4 * escala;
  const width = src.width * escala + 2 * margem;
  const height = src.height * escala + 2 * margem;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const i = (y * src.width + x) * canais;
      const alfa = canais === 4 ? src.data[i + 3] / 255 : 1;
      const cinza = canais >= 3 ? (src.data[i] + src.data[i + 1] + src.data[i + 2]) / 3 : src.data[i];
      const v = Math.round(cinza * alfa + 255 * (1 - alfa));
      for (let dy = 0; dy < escala; dy++) {
        let o = ((margem + y * escala + dy) * width + margem + x * escala) * 4;
        for (let dx = 0; dx < escala; dx++, o += 4) {
          data[o] = data[o + 1] = data[o + 2] = v;
        }
      }
    }
  }
  return { data, width, height };
}

/** Procura o QR da AT num PDF. Primeiro nas imagens metidas na página (o caso mais comum, e o
 * mais rápido); se não houver, desenha a página como imagem (QR desenhado a vetores) e procura
 * aí. Vê só as primeiras páginas — o QR está sempre na fatura em si. Nunca atira erro. */
export async function lerQrDePdf(bytes: Uint8Array): Promise<CamposQr | null> {
  try {
    const { extractImages, getDocumentProxy, renderPageAsImage } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    // Tempo máximo para procurar o QR: a página de Despesas tem 60 s para criar a despesa.
    const limite = Date.now() + 25000;
    const paginas = Math.min(pdf.numPages, 3);
    // 1.º as imagens quadradas (o próprio QR metido no PDF) — é o caso mais comum e o mais
    // rápido. As imagens grandes (página ou talão digitalizado) ficam para o fim.
    const grandes: Imagem[] = [];
    for (let p = 1; p <= paginas; p++) {
      try {
        const imagens = await extractImages(pdf, p);
        for (const img of imagens) {
          if (img.width < 21 || img.height < 21) continue; // o QR mais pequeno tem 21×21 módulos
          const proporcao = img.width / img.height;
          const quadrada = proporcao >= 0.8 && proporcao <= 1.25 && Math.max(img.width, img.height) <= 1500;
          if (quadrada) {
            const qr = qrDaImagem(prepararParaQr(img), false);
            if (qr) return qr;
          }
          if (Math.min(img.width, img.height) >= 120) grandes.push(prepararParaQr(img));
        }
      } catch {
        // imagem num formato que não se consegue ler — tenta desenhar a página
      }
    }
    // 2.º a página desenhada (QR a vetores, como nas faturas da Endesa, NOS ou Águas).
    for (let p = 1; p <= paginas; p++) {
      try {
        const png = await renderPageAsImage(pdf, p, { scale: 3, canvasImport: () => import("@napi-rs/canvas") });
        const imagem = imagemDePng(new Uint8Array(png));
        const qr = imagem && qrDaImagem(imagem, false);
        if (qr) return qr;
        if (imagem) grandes.push(imagem);
      } catch {
        // sem canvas disponível ou página que não se desenha — fica sem QR
      }
    }
    // 3.º procura por janelas dentro das imagens grandes (talões fotografados ou digitalizados).
    for (const imagem of grandes) {
      if (Date.now() > limite) break;
      const qr = qrDaImagem(imagem, true, limite);
      if (qr) return qr;
    }
  } catch {
    // PDF ilegível
  }
  return null;
}

function imagemDePng(bytes: Uint8Array): Imagem | null {
  try {
    const png = PNG.sync.read(Buffer.from(bytes));
    return { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
  } catch {
    return null;
  }
}

/** Descodifica a imagem (PNG ou JPEG) e procura um QR. Devolve null se não houver nada. */
export function lerQrDeImagem(bytes: Uint8Array, contentType: string): CamposQr | null {
  try {
    let imagem: { data: Uint8ClampedArray; width: number; height: number } | null = null;
    if (contentType === "image/png") {
      const png = PNG.sync.read(Buffer.from(bytes));
      imagem = { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
    } else if (contentType === "image/jpeg" || contentType === "image/jpg") {
      const j = jpeg.decode(Buffer.from(bytes), { useTArray: true, maxMemoryUsageInMB: 256 });
      imagem = { data: new Uint8ClampedArray(j.data), width: j.width, height: j.height };
    }
    if (!imagem) return null;
    return qrDaImagem(imagem);
  } catch {
    return null;
  }
}
