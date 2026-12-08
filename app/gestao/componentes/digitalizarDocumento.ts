// Endireita automaticamente uma fotografia de um documento (fatura, recibo): deteta a folha
// mais clara da imagem, encontra os seus quatro cantos e faz uma correção de perspetiva, para
// que o resultado fique com o papel direito e recortado. Corre só no navegador, sem IA e sem
// bibliotecas extra. Se não encontrar uma folha clara e bem definida, devolve a foto original.

type Ponto = { x: number; y: number };
type Quadrilatero = [Ponto, Ponto, Ponto, Ponto]; // topo-esq, topo-dir, baixo-dir, baixo-esq

const LADO_DETECAO = 640; // lado maior usado só para encontrar os cantos
const LADO_ORIGEM = 2400; // lado maior da imagem usada para a correção
const LADO_SAIDA = 1800; // lado maior do resultado final

export async function digitalizarDocumento(ficheiro: File): Promise<File> {
  if (!ficheiro.type.startsWith("image/") || ficheiro.type === "image/svg+xml") return ficheiro;

  try {
    const bitmap = await createImageBitmap(ficheiro);
    const quad = detetarFolha(bitmap);
    if (!quad) {
      bitmap.close?.();
      return ficheiro;
    }
    const tela = endireitar(bitmap, quad);
    bitmap.close?.();
    if (!tela) return ficheiro;

    const blob: Blob | null = await new Promise((resolve) => tela.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return ficheiro;
    return new File([blob], ficheiro.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return ficheiro;
  }
}

function criarTela(largura: number, altura: number) {
  const tela = document.createElement("canvas");
  tela.width = largura;
  tela.height = altura;
  return tela;
}

/** Encontra os quatro cantos da folha clara, em coordenadas da imagem original, ou null. */
function detetarFolha(bitmap: ImageBitmap): Quadrilatero | null {
  const s = Math.min(1, LADO_DETECAO / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * s));
  const h = Math.max(1, Math.round(bitmap.height * s));
  const ctx = criarTela(w, h).getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, w, h);
  const dados = ctx.getImageData(0, 0, w, h).data;

  const n = w * h;
  const cinza = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    cinza[i] = (dados[4 * i] * 77 + dados[4 * i + 1] * 150 + dados[4 * i + 2] * 29) >> 8;
  }

  // Limiar de Otsu: separa o papel (claro) do fundo e do texto (escuro).
  const limiar = limiarOtsu(cinza);
  const mascara = new Uint8Array(n);
  let claros = 0;
  for (let i = 0; i < n; i++) {
    if (cinza[i] > limiar) {
      mascara[i] = 1;
      claros++;
    }
  }
  if (claros < n * 0.15 || claros > n * 0.95) return null;

  // Maior região clara ligada (o papel), com os seus extremos.
  const visto = new Uint8Array(n);
  const pilha = new Int32Array(n);
  let melhor: { tamanho: number; tl: Ponto; tr: Ponto; br: Ponto; bl: Ponto } | null = null;

  for (let inicio = 0; inicio < n; inicio++) {
    if (!mascara[inicio] || visto[inicio]) continue;
    let topo = 0;
    pilha[topo++] = inicio;
    visto[inicio] = 1;
    let tamanho = 0;
    let minSoma = Infinity, maxSoma = -Infinity, minDif = Infinity, maxDif = -Infinity;
    let tl: Ponto = { x: 0, y: 0 }, br: Ponto = { x: 0, y: 0 };
    let tr: Ponto = { x: 0, y: 0 }, bl: Ponto = { x: 0, y: 0 };

    while (topo > 0) {
      const p = pilha[--topo];
      const x = p % w;
      const y = (p - x) / w;
      tamanho++;
      const soma = x + y;
      const dif = x - y;
      if (soma < minSoma) { minSoma = soma; tl = { x, y }; }
      if (soma > maxSoma) { maxSoma = soma; br = { x, y }; }
      if (dif > maxDif) { maxDif = dif; tr = { x, y }; }
      if (dif < minDif) { minDif = dif; bl = { x, y }; }

      if (x > 0 && mascara[p - 1] && !visto[p - 1]) { visto[p - 1] = 1; pilha[topo++] = p - 1; }
      if (x < w - 1 && mascara[p + 1] && !visto[p + 1]) { visto[p + 1] = 1; pilha[topo++] = p + 1; }
      if (y > 0 && mascara[p - w] && !visto[p - w]) { visto[p - w] = 1; pilha[topo++] = p - w; }
      if (y < h - 1 && mascara[p + w] && !visto[p + w]) { visto[p + w] = 1; pilha[topo++] = p + w; }
    }

    if (!melhor || tamanho > melhor.tamanho) melhor = { tamanho, tl, tr, br, bl };
  }
  if (!melhor) return null;

  const quad: Quadrilatero = [melhor.tl, melhor.tr, melhor.br, melhor.bl];
  // A folha tem de ocupar uma parte razoável da imagem e formar um quadrilátero convexo.
  if (melhor.tamanho < n * 0.2) return null;
  if (!convexo(quad)) return null;
  const area = areaPoligono(quad);
  if (area < n * 0.2 || area > n * 0.98) return null;

  const k = 1 / s;
  return quad.map((p) => ({ x: p.x * k, y: p.y * k })) as Quadrilatero;
}

/** Corrige a perspetiva da folha e devolve a imagem já direita, ou null. */
function endireitar(bitmap: ImageBitmap, quad: Quadrilatero): HTMLCanvasElement | null {
  const sOrigem = Math.min(1, LADO_ORIGEM / Math.max(bitmap.width, bitmap.height));
  const bw = Math.round(bitmap.width * sOrigem);
  const bh = Math.round(bitmap.height * sOrigem);
  const origem = criarTela(bw, bh);
  const ctxOrigem = origem.getContext("2d");
  if (!ctxOrigem) return null;
  ctxOrigem.drawImage(bitmap, 0, 0, bw, bh);
  const pixels = ctxOrigem.getImageData(0, 0, bw, bh).data;

  const q = quad.map((p) => ({ x: p.x * sOrigem, y: p.y * sOrigem })) as Quadrilatero;
  const [tl, tr, br, bl] = q;
  const larguraReal = Math.round(Math.max(distancia(tl, tr), distancia(bl, br)));
  const alturaReal = Math.round(Math.max(distancia(tl, bl), distancia(tr, br)));
  if (larguraReal < 50 || alturaReal < 50) return null;
  const k = Math.min(1, LADO_SAIDA / Math.max(larguraReal, alturaReal));
  const L = Math.max(1, Math.round(larguraReal * k));
  const A = Math.max(1, Math.round(alturaReal * k));

  // Homografia: do retângulo de saída (L x A) para a folha na imagem.
  const h = homografia(
    [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: A }, { x: 0, y: A }],
    q,
  );
  if (!h) return null;

  const saida = criarTela(L, A);
  const ctxSaida = saida.getContext("2d");
  if (!ctxSaida) return null;
  const imagem = ctxSaida.createImageData(L, A);
  const out = imagem.data;

  for (let y = 0; y < A; y++) {
    for (let x = 0; x < L; x++) {
      const den = h[6] * x + h[7] * y + 1;
      const u = Math.round((h[0] * x + h[1] * y + h[2]) / den);
      const v = Math.round((h[3] * x + h[4] * y + h[5]) / den);
      const o = 4 * (y * L + x);
      if (u < 0 || v < 0 || u >= bw || v >= bh) {
        out[o] = out[o + 1] = out[o + 2] = 255;
        out[o + 3] = 255;
        continue;
      }
      const i = 4 * (v * bw + u);
      out[o] = pixels[i];
      out[o + 1] = pixels[i + 1];
      out[o + 2] = pixels[i + 2];
      out[o + 3] = 255;
    }
  }
  ctxSaida.putImageData(imagem, 0, 0);
  return saida;
}

function limiarOtsu(cinza: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < cinza.length; i++) hist[cinza[i]]++;
  const total = cinza.length;
  let soma = 0;
  for (let t = 0; t < 256; t++) soma += t * hist[t];
  let somaFundo = 0, pesoFundo = 0, melhorVar = -1, melhorT = 128;
  for (let t = 0; t < 256; t++) {
    pesoFundo += hist[t];
    if (pesoFundo === 0) continue;
    const pesoFrente = total - pesoFundo;
    if (pesoFrente === 0) break;
    somaFundo += t * hist[t];
    const mFundo = somaFundo / pesoFundo;
    const mFrente = (soma - somaFundo) / pesoFrente;
    const variancia = pesoFundo * pesoFrente * (mFundo - mFrente) ** 2;
    if (variancia > melhorVar) { melhorVar = variancia; melhorT = t; }
  }
  return melhorT;
}

function distancia(a: Ponto, b: Ponto) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function areaPoligono(pts: Ponto[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

function convexo(pts: Quadrilatero) {
  let sinal = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4];
    const cruz = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cruz) < 1e-6) return false;
    const s = Math.sign(cruz);
    if (sinal === 0) sinal = s;
    else if (s !== sinal) return false;
  }
  return true;
}

/** Homografia h (8 valores, h8 = 1) que leva cada ponto de `de` ao respetivo ponto de `para`. */
function homografia(de: Quadrilatero, para: Quadrilatero): number[] | null {
  const m: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = de[i];
    const { x: u, y: v } = para[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    m.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Eliminação de Gauss com pivô parcial.
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return Array.from({ length: 8 }, (_, i) => m[i][8] / m[i][i]);
}
