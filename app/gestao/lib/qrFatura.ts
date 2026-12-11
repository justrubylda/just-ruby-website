// Lê o código QR da fatura (obrigatório em Portugal) a partir de uma foto JPG/PNG ou de um PDF e
// interpreta os campos normalizados pela AT: A=NIF do emitente, D=tipo, F=data AAAA-MM-DD, G=nº
// do documento, I/J/K=bases e IVA por taxa (Continente/Açores/Madeira), N=total de impostos,
// O=total com impostos. Corre no próprio site, sem IA.
// Não importa "server-only" para poder ser testado isoladamente.

import jsQR from "jsqr";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

export type CamposQr = {
  data: string | null;
  documento: string | null;
  nif_fornecedor: string | null;
  total: number | null;
  /** Soma do IVA de todas as taxas (null se o QR não trouxer IVA). */
  iva: number | null;
  /** IVA por taxa, para ficar nas notas (ex.: "IVA 23%: base 100,00 / IVA 23,00"). */
  ivaPorTaxa: { taxa: string; base: number; iva: number }[];
};

// Campos do QR com base e IVA por taxa: [base, IVA] para reduzida, intermédia e normal, em cada
// espaço fiscal (I=Continente, J=Açores, K=Madeira). Os campos 2 são a base isenta.
const TAXAS: { prefixo: string; regiao: string }[] = [
  { prefixo: "I", regiao: "" },
  { prefixo: "J", regiao: " Açores" },
  { prefixo: "K", regiao: " Madeira" },
];
const ESCALOES = [
  { base: "3", iva: "4", nome: "reduzida" },
  { base: "5", iva: "6", nome: "intermédia" },
  { base: "7", iva: "8", nome: "normal" },
];

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Interpreta o texto do QR da AT ("A:501442600*B:...*F:20260317*G:FT 1/2*O:120.00*..."). */
export function camposDoQrAT(texto: string): CamposQr | null {
  const mapa: Record<string, string> = {};
  for (const par of texto.split("*")) {
    const i = par.indexOf(":");
    if (i > 0) mapa[par.slice(0, i).trim()] = par.slice(i + 1).trim();
  }
  const nif = mapa.A ?? "";
  const data = mapa.F ?? "";
  const documento = mapa.G ?? "";
  if (!/^\d{9}$/.test(nif)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) && !/^\d{8}$/.test(data)) return null;
  if (!documento) return null;
  const dataIso = data.includes("-") ? data : `${data.slice(0, 4)}-${data.slice(4, 6)}-${data.slice(6, 8)}`;
  const total = Number(mapa.O);
  const ivaPorTaxa: CamposQr["ivaPorTaxa"] = [];
  for (const { prefixo, regiao } of TAXAS) {
    for (const e of ESCALOES) {
      const iva = Number(mapa[prefixo + e.iva]);
      const base = Number(mapa[prefixo + e.base]);
      if (mapa[prefixo + e.iva] === undefined || !Number.isFinite(iva)) continue;
      ivaPorTaxa.push({ taxa: `taxa ${e.nome}${regiao}`, base: Number.isFinite(base) ? base : 0, iva });
    }
  }
  // Sem campos por taxa, usa o total de impostos (N), mas só se não houver Imposto do Selo (M),
  // que também entra no N e não é IVA.
  const n = Number(mapa.N);
  const iva = ivaPorTaxa.length
    ? r2(ivaPorTaxa.reduce((s, t) => s + t.iva, 0))
    : mapa.N !== undefined && Number.isFinite(n) && !Number(mapa.M)
      ? n
      : null;
  return {
    data: dataIso,
    documento,
    nif_fornecedor: nif,
    total: mapa.O !== undefined && Number.isFinite(total) ? total : null,
    iva,
    ivaPorTaxa,
  };
}

type Imagem = { data: Uint8ClampedArray; width: number; height: number };

/** Procura um QR da AT numa imagem RGBA. */
function qrDaImagem(imagem: Imagem): CamposQr | null {
  const codigo = jsQR(imagem.data, imagem.width, imagem.height);
  return codigo?.data ? camposDoQrAT(codigo.data) : null;
}

/** Prepara uma imagem tirada de dentro do PDF para o jsQR: pinta as zonas transparentes de branco
 * (as máscaras de imagem vêm transparentes fora do desenho), acrescenta uma margem branca e, se
 * for pequena (o QR guardado com 1 píxel por módulo, ampliado só na página), amplia-a. */
function prepararParaQr(src: { data: Uint8Array; width: number; height: number }): Imagem {
  const escala = Math.max(1, Math.min(8, Math.ceil(300 / Math.max(src.width, src.height))));
  const margem = 4 * escala;
  const width = src.width * escala + 2 * margem;
  const height = src.height * escala + 2 * margem;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const i = (y * src.width + x) * 4;
      const alfa = src.data[i + 3] / 255;
      const cinza = (src.data[i] + src.data[i + 1] + src.data[i + 2]) / 3;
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
    const paginas = Math.min(pdf.numPages, 3);
    for (let p = 1; p <= paginas; p++) {
      try {
        const imagens = await extractImages(pdf, p);
        for (const img of imagens) {
          if (img.width < 21 || img.height < 21) continue; // o QR mais pequeno tem 21×21 módulos
          const proporcao = img.width / img.height;
          if (proporcao < 0.8 || proporcao > 1.25) continue; // o QR é quadrado
          const qr = qrDaImagem(prepararParaQr(img));
          if (qr) return qr;
        }
      } catch {
        // imagem num formato que não se consegue ler — tenta desenhar a página
      }
    }
    for (let p = 1; p <= paginas; p++) {
      try {
        const png = await renderPageAsImage(pdf, p, { scale: 3, canvasImport: () => import("@napi-rs/canvas") });
        const qr = lerQrDeImagem(new Uint8Array(png), "image/png");
        if (qr) return qr;
      } catch {
        // sem canvas disponível ou página que não se desenha — fica sem QR
      }
    }
  } catch {
    // PDF ilegível
  }
  return null;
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
