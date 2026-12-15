import "server-only";
import { categoriaDeTexto } from "./contas";
import { cidadeDeTexto, NIF_EMPRESA, normalizar } from "./contas-comum";

// Lê o texto de uma fatura (PDF ou foto) e tira dela, por palavras-chave e padrões
// conhecidos, os campos que der para reconhecer com confiança (data, fornecedor, NIF, nº do
// documento, total, categoria). Nunca adivinha — um campo que não se reconheça fica em
// branco, para o Bruno preencher à mão como já fazia. Tudo corre no próprio site (leitura do
// texto do PDF, ou OCR local da foto), sem nenhuma chamada a IA.

export type CamposFatura = {
  data: string | null; // AAAA-MM-DD
  fornecedor: string | null;
  nif_fornecedor: string | null;
  documento: string | null;
  total: number | null;
  categoria: string | null;
  cidade: string | null;
};

const VAZIO: CamposFatura = { data: null, fornecedor: null, nif_fornecedor: null, documento: null, total: null, categoria: null, cidade: null };

// ---------- texto do ficheiro ----------

/** OCR (Tesseract, sem IA) de uma ou mais imagens, com um tempo máximo. Nunca atira erro e nunca
 * fica pendurado: devolve o texto das imagens que conseguiu ler (as outras ficam "").
 *
 * Cuidados com o tesseract.js: sem `errorHandler`, um erro dentro do OCR (motor que não carrega,
 * modelo de língua que não se descarrega) é atirado fora de qualquer try/catch e deita abaixo o
 * servidor inteiro — e com ele a criação da despesa. Com `errorHandler`, o mesmo erro deixa o
 * `createWorker` pendurado para sempre; por isso o erro e o tempo máximo cortam a espera aqui. */
async function ocr(imagens: Buffer[], limiteMs: number): Promise<string[]> {
  const textos: string[] = imagens.map(() => "");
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
  const aCriar = createWorker(["por", "eng"], undefined, { cachePath: "/tmp", errorHandler: (e: unknown) => falhar(e) });
  try {
    const worker = await Promise.race([aCriar, erro, tempo]);
    try {
      for (let i = 0; i < imagens.length; i++) {
        const { data } = await Promise.race([worker.recognize(imagens[i]), erro, tempo]);
        textos[i] = data.text || "";
      }
    } finally {
      void worker.terminate().catch(() => {});
    }
  } catch {
    // OCR indisponível ou lento — fica com o que já leu
    aCriar.then((w) => w.terminate()).catch(() => {});
  } finally {
    clearTimeout(relogio);
  }
  return textos;
}

/** Extrai o texto de um PDF (camada de texto) ou faz OCR a uma foto. Nunca atira erro: na
 * dúvida devolve "" e os campos ficam todos em branco, como antes desta funcionalidade. */
export async function textoDoFicheiro(bytes: Uint8Array, contentType: string): Promise<string> {
  try {
    if (contentType === "application/pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      // Passa uma cópia: o pdf.js fica com o buffer que recebe (deixa-o vazio), e os mesmos
      // bytes ainda vão ser usados a seguir para procurar o QR. Sem a cópia, o QR dos PDFs
      // nunca era encontrado no carregamento.
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await extractText(pdf, { mergePages: true });
      return text || "";
    }
    if (contentType.startsWith("image/") && contentType !== "image/svg+xml") {
      return (await ocr([Buffer.from(bytes)], 40000))[0];
    }
  } catch {
    // PDF sem camada de texto (só imagem), foto ilegível, ou falha a obter o modelo de OCR —
    // fica sem texto, os campos ficam em branco e o Bruno preenche à mão.
  }
  return "";
}

/** OCR feito pelo próprio site às imagens de um PDF digitalizado (talão fotografado ou passado
 * no scanner). O texto que o scanner/telemóvel mete no PDF é muitas vezes fraco; este é uma
 * segunda leitura, usada só para completar o que faltar. Lê a maior imagem de cada página (até 2
 * páginas) com o Tesseract, sem IA. Nunca atira erro: devolve "" se não conseguir. */
export async function textoOcrDoPdf(bytes: Uint8Array, limiteMs = 40000): Promise<string> {
  const fim = Date.now() + limiteMs;
  try {
    const { extractImages, getDocumentProxy } = await import("unpdf");
    const { PNG } = await import("pngjs");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const imagens: Buffer[] = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 2); p++) {
      const lista = await extractImages(pdf, p);
      const maior = lista.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (!maior || Math.min(maior.width, maior.height) < 200) continue;
      const canais = Math.max(1, Math.round(maior.data.length / (maior.width * maior.height)));
      const png = new PNG({ width: maior.width, height: maior.height });
      for (let i = 0, o = 0; i < maior.width * maior.height; i++, o += 4) {
        const k = i * canais;
        png.data[o] = maior.data[k];
        png.data[o + 1] = canais >= 3 ? maior.data[k + 1] : maior.data[k];
        png.data[o + 2] = canais >= 3 ? maior.data[k + 2] : maior.data[k];
        png.data[o + 3] = 255;
      }
      imagens.push(PNG.sync.write(png));
    }
    if (!imagens.length) return "";
    return (await ocr(imagens, Math.max(1000, fim - Date.now()))).join("\n");
  } catch {
    return "";
  }
}

// ---------- NIF português (dígito de controlo, módulo 11) ----------

function nifValido(nif: string): boolean {
  if (!/^\d{9}$/.test(nif)) return false;
  // primeiro dígito de um NIF português válido (3 = pessoas singulares com NIF recente, ex.: a Mariza)
  if (!/^[1235689]|^45/.test(nif)) return false;
  const soma = [9, 8, 7, 6, 5, 4, 3, 2].reduce((s, peso, i) => s + peso * Number(nif[i]), 0);
  const resto = soma % 11;
  const controlo = resto < 2 ? 0 : 11 - resto;
  return controlo === Number(nif[8]);
}

// ---------- datas ----------

const MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function mesPorNome(nome: string): number {
  const n = normalizar(nome);
  // Pelo menos 3 letras: uma letra solta ("N 1, 2005-020" numa morada) não é um mês.
  if (n.length < 3) return -1;
  let i = MESES_PT.findIndex((m) => normalizar(m) === n || normalizar(m).startsWith(n.slice(0, 3)));
  // (normalizar() passa a maiúsculas, por isso compara-se também em maiúsculas — antes, os meses
  // em inglês, como "October", nunca eram reconhecidos)
  if (i < 0) i = MESES_EN.findIndex((m) => normalizar(m) === n || normalizar(m).startsWith(n.slice(0, 3)));
  return i; // -1 se não reconhecer
}

function anoCompleto(a: number) {
  return a < 100 ? (a < 70 ? 2000 + a : 1900 + a) : a;
}

function dataValida(ano: number, mes: number, dia: number): string | null {
  if (ano < 2000 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Procura uma data de emissão/fatura no texto. Tenta primeiro perto de uma palavra-chave
 * ("data de emissão", "date of issue"), para não confundir com outras datas do documento
 * (ex.: data de vencimento, período de uma subscrição). */
function dataDaFatura(texto: string): string | null {
  const t = texto;

  // "Date of issue November 17, 2026" / "Data de emissão: 17/11/2026"
  const comChave =
    t.match(/date of issue[:\s]+([A-Za-zç]+)\s+(\d{1,2}),?\s+(\d{4})/i) ??
    t.match(/data\s*(?:de)?\s*emiss[ãa]o[:\s]+(\d{1,2})\s*(?:de)?\s*([A-Za-zç]+)\s*(?:de)?\s*(\d{4})/i) ??
    t.match(/data\s*(?:de)?\s*emiss[ãa]o[:\s]+(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/i) ??
    // Faturas-recibo do Portal das Finanças: "emitida em 14/12/2026"
    t.match(/\bemitid[ao]\s+em[:\s]+(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/i);
  if (comChave) {
    const nums = comChave.slice(1).filter((g) => /^\d+$/.test(g));
    const nomes = comChave.slice(1).filter((g) => !/^\d+$/.test(g));
    if (nomes.length === 1 && nums.length === 2) {
      // "Date of issue November 17, 2026" → [mês-nome, dia, ano]
      const mes = mesPorNome(nomes[0]) + 1;
      if (mes > 0) return dataValida(Number(nums[1]), mes, Number(nums[0]));
    } else if (nomes.length === 1 && nums.length === 1) {
      // "17 de novembro de 2026" (capturado em 3 grupos: dia, mês-nome, ano) — já tratado acima
    } else if (nums.length === 3) {
      // dd/mm/aaaa
      return dataValida(anoCompleto(Number(nums[2])), Number(nums[1]), Number(nums[0]));
    }
  }
  // "17 de novembro de 2026"
  const porExtensoPt = t.match(/\b(\d{1,2})\s*de\s*([A-Za-zç]+)\s*de\s*(\d{4})\b/i);
  if (porExtensoPt) {
    const mes = mesPorNome(porExtensoPt[2]) + 1;
    if (mes > 0) return dataValida(Number(porExtensoPt[3]), mes, Number(porExtensoPt[1]));
  }
  // "November 17, 2026"
  // (o ano não pode continuar com "-" ou dígitos: "2005-020" é um código postal)
  const porExtensoEn = t.match(/\b([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})(?![-\d])/);
  if (porExtensoEn) {
    const mes = mesPorNome(porExtensoEn[1]) + 1;
    if (mes > 0) return dataValida(Number(porExtensoEn[3]), mes, Number(porExtensoEn[2]));
  }
  // Sem palavra-chave: junta todas as datas soltas (AAAA-MM-DD, dd/mm/aaaa e "18 out 2026"),
  // pela ordem em que aparecem, e fica com a primeira plausível para uma fatura: nem no futuro
  // nem com mais de 3 anos, e sem ser de vencimento, débito, validade ou leitura de contador.
  const candidatas: { pos: number; data: string }[] = [];
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const d = dataValida(Number(m[1]), Number(m[2]), Number(m[3]));
    if (d) candidatas.push({ pos: m.index ?? 0, data: d });
  }
  for (const m of t.matchAll(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/g)) {
    const d = dataValida(anoCompleto(Number(m[3])), Number(m[2]), Number(m[1]));
    if (d) candidatas.push({ pos: m.index ?? 0, data: d });
  }
  for (const m of t.matchAll(/\b(\d{1,2})[\s.\-]+([A-Za-zçÇ]{3,9})\.?[\s.\-]+(\d{4})(?![-\d])/g)) {
    const mes = mesPorNome(m[2]) + 1;
    const d = mes > 0 ? dataValida(Number(m[3]), mes, Number(m[1])) : null;
    if (d) candidatas.push({ pos: m.index ?? 0, data: d });
  }
  const NAO_E_EMISSAO = /venc|pr[oó]ximo|d[eé]bito|validade|v[aá]lid|limite|at[eé]\b|leitura|per[ií]odo|in[ií]cio|fim\b|pagar at|due|until/i;
  const boas = candidatas
    .sort((a, b) => a.pos - b.pos)
    .filter((c) => {
      const antes = t.slice(Math.max(0, c.pos - 40), c.pos);
      const linhaAntes = antes.slice(antes.lastIndexOf("\n") + 1);
      return dataPlausivel(c.data) && !NAO_E_EMISSAO.test(linhaAntes);
    });
  return boas[0]?.data ?? null;
}

/** Uma data de fatura não está no futuro (com 1 dia de folga) nem tem mais de 3 anos. */
export function dataPlausivel(d: string): boolean {
  const t = Date.parse(d);
  const agora = Date.now();
  return Number.isFinite(t) && t <= agora + 86400000 && t >= agora - 3 * 365 * 86400000;
}

// ---------- total ----------

function numeroDe(s: string): number | null {
  let t = s.replace(/[€$]|EUR|USD/gi, "").trim();
  const temVirgula = t.includes(",");
  const temPonto = t.includes(".");
  if (temVirgula && temPonto) {
    // o último separador é o decimal; o outro é separador de milhares
    t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (temVirgula) {
    t = t.replace(",", ".");
  }
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Corrige os erros típicos do OCR num valor ou rótulo: "T0TAL" → "TOTAL", "26, 40" → "26,40",
 * "45.L2" → "45.12", "€e.172" → "€0.172". */
function limparOcr(linha: string): string {
  return linha
    .replace(/\bT[0O]TA[L1I]?\b/gi, "TOTAL")
    .replace(/(\d)\s*([.,])\s+(\d{2})(?!\d)/g, "$1$2$3")
    .replace(/(\d[.,]?)[lLI|](?=\d|\b)/g, "$11")
    .replace(/(\d[.,])[oO](\d)/g, "$10$2")
    .replace(/(\d)[oO](?=[.,]\d)/g, "$10");
}

// Linhas que têm "total" mas não são o total a pagar.
const NAO_E_TOTAL = /sub\s*-?total|poupan|desconto|iva|incid|base|s\/\s*iva|il[ií]quido|artigos|itens|quantidade|pontos|moedas|saldo|troco/i;

/** O total da fatura. Junta candidatos de várias linhas e só aceita um valor com confiança:
 * linhas de total fortes ("Total a pagar", "Amount due", "Total do documento", "Total (EUR)")
 * e linhas do pagamento ("COMPRA 12,98€", "CARTAO 40.97 EUR", "Multibanco 26,40") valem 3
 * pontos; um "Total" genérico vale 1. Ganha o valor com mais pontos, e precisa de pelo menos 2
 * (um sinal forte, ou o mesmo valor em duas linhas de total). Sem confiança, fica em branco — um campo
 * em branco preenche-se à mão, um valor errado passa despercebido. */
function totalDaFatura(texto: string): number | null {
  const linhas = texto.split(/\n+/).map(limparOcr);
  // Valores com 2 casas decimais; os entre parênteses são descontos/poupanças, não contam.
  const reValor = /(?<![\d.,(])(\d{1,3}(?:[ .]\d{3})*[.,]\d{2}|\d+[.,]\d{2})(?![\d%)])/g;
  const valoresDe = (linha: string) =>
    [...linha.matchAll(reValor)].map((m) => numeroDe(m[1].replace(/ /g, ""))).filter((v): v is number => v != null && v > 0);
  const valorDaLinha = (i: number): number | null => {
    const v = valoresDe(linhas[i]);
    if (v.length) return v[v.length - 1]; // "TOTAL A PAGAR 26,40": o último valor da linha
    // só o rótulo na linha ("Valor entregue:\n64,06"): o valor vem na linha seguinte, sozinho
    const seguinte = (linhas[i + 1] ?? "").trim();
    const s2 = seguinte.match(/^€?\s*(\d{1,3}(?:[ .]\d{3})*[.,]\d{2})\s*(?:€|EUR)?$/i);
    return s2 ? numeroDe(s2[1].replace(/ /g, "")) : null;
  };
  const fortes = [
    /amount due/i,
    /total\s+a\s+pagar/i,
    /valor\s+a\s+pagar/i,
    /total\s+(?:do\s+)?documento/i,
    /total\s+pago/i,
    /total\s+da\s+fatura/i,
    /total\s+recebido/i,
    /total\s+de\s+fatura[çc][ãa]o/i,
    /total\s*\(\s*(?:eur|€)\s*\)/i,
    /^\s*total\s*(?:eur|€)?\s*:/i,
  ];
  const pagamento = /compra\b|forma de pagamento|\btender\b|multibanco|\bvisa\b|mastercard|maestro|cart[aãd]o|numer[aá]rio|dinheiro|valor entregue|mb way/i;
  const pontos = new Map<number, number>();
  const somar = (v: number | null, p: number) => {
    if (v != null && v > 0) pontos.set(v, (pontos.get(v) ?? 0) + p);
  };
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    const ehTotal = /\btotal\b|amount due|valor a pagar/i.test(linha);
    if (ehTotal && NAO_E_TOTAL.test(linha)) continue;
    if (fortes.some((re) => re.test(linha))) somar(valorDaLinha(i), 3);
    else if (pagamento.test(linha) && !/iva|taxa|tva/i.test(linha)) somar(valorDaLinha(i), 3);
    else if (ehTotal) somar(valorDaLinha(i), 1);
  }
  let melhor: number | null = null;
  let melhorPontos = 0;
  for (const [v, p] of pontos) {
    if (p > melhorPontos || (p === melhorPontos && melhor != null && v > melhor)) {
      melhor = v;
      melhorPontos = p;
    }
  }
  // 3 pontos = um sinal forte; 2 = o mesmo valor em duas linhas de "Total" diferentes.
  return melhorPontos >= 2 ? melhor : null;
}

// ---------- documento ----------

function documentoDaFatura(texto: string): string | null {
  // Formato da AT: tipo + série + "/" + número ("FT 80/0000122604", "FS 70460112026001/055791",
  // "FR E028101.1/166731", "FAC 0280312026/0077462626", "RG 2026/1713"). É o único formato que
  // se aceita nas faturas portuguesas: antes, "Fatura nº …" apanhava palavras soltas ("FRUTA",
  // "OS", "DOC%"). O número pode vir na linha seguinte à série (talões digitalizados).
  const at = texto.match(
    /\b(FT|FS|FR|NC|ND|RG|RC|FAC|VD)(\s?\.?\s?)([A-Z0-9][A-Z0-9.\-]{0,24})\s?\/\s*(\d{1,12})(?!\d)/,
  );
  if (at) {
    // OCR: "O" no meio de séries de dígitos é um zero ("FREO28101.1" → "FRE028101.1")
    const serie = at[3].replace(/(?<=[A-Z0-9])O(?=\d)/g, "0");
    // "FT.26.007/151132" (Águas de Santarém) mantém o ponto, como no QR
    return `${at[1]}${at[2].includes(".") ? "." : " "}${serie}/${at[4]}`;
  }
  // Faturas estrangeiras (Anthropic, Stripe…): "Invoice number 9BF0758D 9247330".
  const inv = texto.match(/invoice\s*(?:number|no\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9 \-]{2,28}?)(?=\s{2,}|\n|$)/i);
  if (inv && /\d/.test(inv[1])) return inv[1].trim().replace(/\s+/g, " ");
  return null;
}

// ---------- fornecedor + NIF ----------

// Nomes reconhecidos por palavra-chave (a mesma lista de PALAVRAS_CATEGORIA, mas aqui só
// interessa achar QUE fornecedor é, não a categoria — essa vem depois de categoriaDeTexto).
const FORNECEDORES_CONHECIDOS: [RegExp, string][] = [
  [/ANTHROPIC/i, "Anthropic"],
  [/OPENAI/i, "OpenAI"],
  [/\bVERCEL\b/i, "Vercel"],
  [/\bENDESA\b/i, "Endesa Energia"],
  [/\bEDP\b/i, "EDP"],
  [/\bGOLDENERGY\b/i, "Goldenergy"],
  // Só "NOS" em maiúsculas e como empresa: "nos" é uma palavra portuguesa ("visite-nos") e
  // aparecia em talões de outras lojas.
  [/\bNOS\s+(?:Comunica|COMUNICA|SGPS|Lusomundo)|\bnos\.pt\b/, "NOS"],
  [/\bMEO\b/i, "MEO"],
  [/VODAFONE/i, "Vodafone"],
  [/PINGO DOCE/i, "Pingo Doce"],
  [/CONTINENTE/i, "Continente"],
  [/MERCADONA/i, "Mercadona"],
  [/\bLIDL\b/i, "Lidl"],
  [/LEROY MERLIN/i, "Leroy Merlin"],
  [/TRANQUILIDADE/i, "Tranquilidade"],
  [/FIDELIDADE/i, "Fidelidade"],
  [/FRENETIKFIELDS/i, "Frenetikfields"],
  [/CONGRAU/i, "Congrau"],
  [/ESPA[ÇC]O VISUAL/i, "Espaço Visual"],
  [/\bSUMUP\b/i, "SumUp"],
];

function fornecedorDaFatura(texto: string): string | null {
  for (const [re, nome] of FORNECEDORES_CONHECIDOS) if (re.test(texto)) return nome;

  // Faturas-recibo emitidas no Portal das Finanças (prestadores a recibo verde, como a Mariza):
  // "DADOS DO TRANSMITENTE ..." seguido de "NOME <NOME DO PRESTADOR>".
  const at = texto.match(/DADOS DO TRANSMITENTE[^\n]*\n\s*NOME\s+([^\n]{3,})/i);
  if (at) {
    return emMaiusculasPequenas(at[1].trim());
  }

  // Faturas no estilo Stripe (Anthropic, OpenAI e muitas subscrições de software): o nome da
  // empresa aparece numa linha a seguir a "Date due"/"Date of issue", antes da morada e de
  // "Bill to".
  const linhas = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const iDateDue = linhas.findIndex((l) => /^date (due|of issue)/i.test(l));
  const iBillTo = linhas.findIndex((l) => /^bill to/i.test(l));
  if (iDateDue >= 0 && iBillTo > iDateDue) {
    for (let i = iDateDue + 1; i < iBillTo; i++) {
      const l = linhas[i];
      if (l.length >= 3 && /[A-Za-zÀ-ÿ]{3,}/.test(l) && !/^(invoice|date|€|\$|\d)/i.test(l)) return l;
    }
  }

  // Última tentativa: a primeira linha do documento, se parecer um nome e não um rótulo.
  const primeira = linhas[0];
  if (primeira && pareceNome(primeira) && !/^(invoice|fatura|recibo|receipt|nota|documento)\b/i.test(primeira)) {
    return primeira;
  }
  return null;
}

/** Uma linha lida por OCR só serve de nome de fornecedor se parecer mesmo um nome: num talão
 * fotografado, a 1.ª linha é muitas vezes lixo (texto do verso visto ao contrário, carimbos).
 * Regra do Bruno: um campo em branco é melhor do que um valor errado. Recusa sinais estranhos,
 * palavras que misturam letras e algarismos, maiúsculas a meio da palavra ("zoinamoM") e linhas
 * quase sem letras. */
export function pareceNome(linha: string): boolean {
  const l = linha.trim();
  if (l.length < 3 || /[?|\\/<>{}\[\]~^_=+*#@$%!;]/.test(l)) return false;
  const semEspacos = l.replace(/\s/g, "");
  const letras = (semEspacos.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
  if (letras < 3 || letras / semEspacos.length < 0.75) return false;
  const palavras = l.split(/\s+/).map((p) => p.replace(/^[("'«]+|[)"'».,:-]+$/g, "")).filter(Boolean);
  for (const p of palavras) {
    if (/\d/.test(p) && /[A-Za-zÀ-ÿ]/.test(p)) return false;
    const soLetras = p.replace(/[^A-Za-zÀ-ÿ]/g, "");
    if (soLetras.length >= 3 && soLetras !== soLetras.toUpperCase() && /[a-zà-ÿ][A-ZÀ-Þ]/.test(soLetras)) return false;
  }
  return palavras.some((p) => p.replace(/[^A-Za-zÀ-ÿ]/g, "").length >= 4);
}

function nifFornecedorDaFatura(texto: string): string | null {
  // 1.º um NIF com rótulo à frente ("NIF:", "Contribuinte", "NIPC", "N.I.F. PT", "VAT") que não
  // seja o da empresa. 2.º, sem rótulo, só se houver um único número de 9 dígitos válido — com
  // vários (nº de cliente, de contrato, de contador…) não se arrisca.
  // (aceita o NIF com espaços, "PT502 604 751", como a NOS o escreve)
  const rotulado = /(?:N\.?\s?I\.?\s?F\.?|NIPC|contribuinte|contrib\.?|VAT)[^\d\n]{0,15}(?:PT\s?)?(\d{3}\s?\d{3}\s?\d{3})(?!\d)/gi;
  for (const m of texto.matchAll(rotulado)) {
    const nif = m[1].replace(/\s/g, "");
    if (nif !== NIF_EMPRESA && nifValido(nif)) return nif;
  }
  const soltos = new Set([...texto.matchAll(/\b\d{9}\b/g)].map((m) => m[0]).filter((c) => c !== NIF_EMPRESA && nifValido(c)));
  return soltos.size === 1 ? [...soltos][0] : null;
}

// ---------- tudo junto ----------

export function camposDaFatura(textoOriginal: string): CamposFatura {
  // Alguns PDFs (ex.: faturas geradas pelo Stripe) trazem bytes de controlo (NUL, etc.) no
  // meio de palavras — troca-os por um espaço para não partir os padrões a meio.
  const texto = textoOriginal.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
  if (!texto.trim()) return VAZIO;
  const renda = reciboDeRenda(texto);
  if (renda) return renda;
  const fornecedor = fornecedorDaFatura(texto);
  // Para a cidade, só interessa a morada de quem emite a fatura — a morada "Bill to"/"Fatura
  // a"/"Adquirente" é sempre a da JUST RUBY (ou do sócio), nunca a da compra.
  const iFaturaA = texto.search(/\bbill to\b|\bfatura a\b|\badquirente\b/i);
  const textoVendedor = iFaturaA > 0 ? texto.slice(0, iFaturaA) : texto;
  return {
    data: dataDaFatura(texto),
    fornecedor,
    nif_fornecedor: nifFornecedorDaFatura(texto),
    documento: documentoDaFatura(texto),
    total: totalDaFatura(texto),
    categoria: categoriaDeTexto(`${fornecedor ?? ""} ${texto}`),
    cidade: cidadeDeTexto(textoVendedor),
  };
}

// ---------- recibos de renda eletrónicos (Portal das Finanças) ----------

/** Os recibos de renda do Portal das Finanças não têm QR nem "Total": o nº e a data vêm colados
 * no início ("2026-11-206797004/1RECIBO DE RENDA N.º"), o senhorio a seguir a "(SENHORIO)"
 * ("227695526BRUNO DA SILVA JUSTINO") e o valor em "IMPORTÂNCIA RECEBIDA A TÍTULO DE: 750,00". */
function reciboDeRenda(texto: string): CamposFatura | null {
  if (!/RECIBO DE RENDA/i.test(texto)) return null;
  const cabeca = texto.match(/(\d{4})-(\d{2})-(\d{2})\s*(\d{4,}\/\d+)\s*RECIBO DE RENDA/i);
  const senhorio = texto.match(/\(SENHORIO\)[^\n]*\n\s*(\d{9})\s*([^\n\d]{3,})/i);
  const valor = texto.match(/IMPORT[ÂA]NCIA RECEBIDA A T[ÍI]TULO DE:?\s*([\d.]+,\d{2})/i);
  const nif = senhorio && nifValido(senhorio[1]) ? senhorio[1] : null;
  const nome = senhorio ? emMaiusculasPequenas(senhorio[2].trim()) : null;
  return {
    data: cabeca ? dataValida(Number(cabeca[1]), Number(cabeca[2]), Number(cabeca[3])) : null,
    fornecedor: nome ? `${nome} (renda)` : null,
    nif_fornecedor: nif,
    documento: cabeca ? cabeca[4] : null,
    total: valor ? numeroDe(valor[1]) : null,
    categoria: "Rendas",
    cidade: null,
  };
}

/** "MARIZA DIAS DOS SANTOS" → "Mariza Dias dos Santos". */
function emMaiusculasPequenas(nome: string): string {
  return nome
    .toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_, e, l) => e + l.toUpperCase())
    .replace(/\b(Da|De|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase());
}

