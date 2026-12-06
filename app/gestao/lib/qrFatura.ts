// Lê o código QR da fatura (obrigatório em Portugal) a partir de uma foto JPG/PNG e interpreta
// os campos normalizados pela AT: A=NIF do emitente, D=tipo, F=data AAAA-MM-DD, G=nº do
// documento, O=total com impostos. Corre no próprio site, sem IA. PDFs não são lidos aqui.
// Não importa "server-only" para poder ser testado isoladamente.

import jsQR from "jsqr";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

export type CamposQr = {
  data: string | null;
  documento: string | null;
  nif_fornecedor: string | null;
  total: number | null;
};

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
  return {
    data: dataIso,
    documento,
    nif_fornecedor: nif,
    total: mapa.O !== undefined && Number.isFinite(total) ? total : null,
  };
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
    const codigo = jsQR(imagem.data, imagem.width, imagem.height);
    if (!codigo?.data) return null;
    return camposDoQrAT(codigo.data);
  } catch {
    return null;
  }
}
