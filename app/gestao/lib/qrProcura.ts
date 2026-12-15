// Procura e interpreta o código QR da AT numa imagem já descodificada (RGBA). Só usa o jsQR,
// sem nada do Node: serve tanto o servidor (qrFatura.ts) como o navegador, que lê o QR da foto
// original antes de a reduzir para enviar (componentes/lerQrNoBrowser.ts). Sem IA.

import jsQR from "jsqr";

export type CamposQr = {
  data: string | null;
  documento: string | null;
  nif_fornecedor: string | null;
  total: number | null;
  /** Soma do IVA de todas as taxas (null se o QR não trouxer IVA). */
  iva: number | null;
  /** IVA por taxa, para ficar nas notas (ex.: "IVA 23%: base 100,00 / IVA 23,00"). */
  ivaPorTaxa: { taxa: string; base: number; iva: number }[];
  /** O texto do QR tal como foi lido (o navegador envia-o ao servidor junto com a foto). */
  textoOriginal: string;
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
    textoOriginal: texto,
  };
}

export type Imagem = { data: Uint8ClampedArray; width: number; height: number };

/** Procura um QR da AT numa imagem RGBA. Primeiro na imagem inteira; se não der (fotos e
 * digitalizações de talões: o QR é uma parte pequena de uma imagem comprida, com luz desigual),
 * procura em janelas quadradas que percorrem a imagem de baixo para cima (o QR costuma estar no
 * fim do talão), com o contraste esticado em cada janela e, se preciso, ampliadas. */
export function qrDaImagem(imagem: Imagem, procurarJanelas = true, limite = Date.now() + 15000): CamposQr | null {
  const ler = (d: Uint8ClampedArray, w: number, h: number) => {
    const c = jsQR(d, w, h, { inversionAttempts: "dontInvert" });
    return c?.data ? camposDoQrAT(c.data) : null;
  };
  const inteira = ler(imagem.data, imagem.width, imagem.height);
  if (inteira || !procurarJanelas || Date.now() > limite) return inteira;
  // Digitalizações enormes (ex.: 11000×7000) reduzem-se primeiro: o QR continua legível e a
  // procura fica dezenas de vezes mais rápida.
  const reducao = Math.min(1, 4000 / Math.max(imagem.width, imagem.height));
  const { cinza, largura, altura } = paraCinza(imagem, reducao);
  const menor = Math.min(largura, altura);
  for (const fracao of [1, 0.6, 0.4]) {
    const lado = Math.round(menor * fracao);
    if (lado < 60) continue;
    const passo = Math.max(20, Math.round(lado / 3));
    const xs = posicoes(largura, lado, passo);
    const ys = posicoes(altura, lado, passo).reverse();
    for (const y of ys) {
      for (const x of xs) {
        if (Date.now() > limite) return null; // nunca prender o carregamento
        // Janelas grandes reduzem-se (até ~1000 px de lado), as pequenas ampliam-se para o
        // jsQR ver bem os módulos.
        for (const escala of lado < 350 ? [2, 1] : [Math.min(1, 1000 / lado)]) {
          const j = janelaQr(cinza, largura, x, y, lado, escala);
          const qr = ler(j.data, j.width, j.height);
          if (qr) return qr;
        }
      }
    }
  }
  return null;
}

function posicoes(total: number, lado: number, passo: number): number[] {
  const r: number[] = [];
  for (let p = 0; p + lado <= total; p += passo) r.push(p);
  if (!r.length || r[r.length - 1] + lado < total) r.push(Math.max(0, total - lado));
  return r;
}

function paraCinza(imagem: Imagem, reducao = 1): { cinza: Uint8ClampedArray; largura: number; altura: number } {
  const largura = Math.max(1, Math.round(imagem.width * reducao));
  const altura = Math.max(1, Math.round(imagem.height * reducao));
  const cinza = new Uint8ClampedArray(largura * altura);
  for (let y = 0; y < altura; y++) {
    const sy = Math.min(imagem.height - 1, (y / reducao) | 0);
    for (let x = 0; x < largura; x++) {
      const o = (sy * imagem.width + Math.min(imagem.width - 1, (x / reducao) | 0)) * 4;
      cinza[y * largura + x] = (imagem.data[o] + imagem.data[o + 1] + imagem.data[o + 2]) / 3;
    }
  }
  return { cinza, largura, altura };
}

/** Recorta um quadrado da imagem em cinzento, estica o contraste (do 2.º ao 98.º percentil) e
 * amplia-o, com margem branca — o jsQR precisa da "zona de silêncio" à volta do QR. */
function janelaQr(cinza: Uint8ClampedArray, larguraOrig: number, x0: number, y0: number, lado: number, escala: number): Imagem {
  const hist = new Uint32Array(256);
  for (let y = 0; y < lado; y += 2) for (let x = 0; x < lado; x += 2) hist[cinza[(y0 + y) * larguraOrig + x0 + x]]++;
  const totalH = hist.reduce((a, b) => a + b, 0);
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc <= totalH * 0.02) lo = v; if (acc < totalH * 0.98) hi = v; }
  const amp = Math.max(1, hi - lo);
  const margem = Math.max(8, Math.round(8 * escala));
  const ladoOut = Math.round(lado * escala);
  const w = ladoOut + 2 * margem;
  const data = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let y = 0; y < ladoOut; y++) {
    const sy = y0 + ((y / escala) | 0);
    for (let x = 0; x < ladoOut; x++) {
      const v0 = cinza[sy * larguraOrig + x0 + ((x / escala) | 0)];
      const v = Math.max(0, Math.min(255, ((v0 - lo) * 255) / amp));
      const o = ((y + margem) * w + x + margem) * 4;
      data[o] = data[o + 1] = data[o + 2] = v;
    }
  }
  return { data, width: w, height: w };
}
