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
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(["por", "eng"], undefined, { cachePath: "/tmp" });
      try {
        const { data } = await worker.recognize(Buffer.from(bytes));
        return data.text || "";
      } finally {
        await worker.terminate();
      }
    }
  } catch {
    // PDF sem camada de texto (só imagem), foto ilegível, ou falha a obter o modelo de OCR —
    // fica sem texto, os campos ficam em branco e o Bruno preenche à mão.
  }
  return "";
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
  // AAAA-MM-DD
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return dataValida(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  // dd/mm/aaaa ou dd-mm-aaaa (formato português)
  const dmy = t.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/);
  if (dmy) return dataValida(anoCompleto(Number(dmy[3])), Number(dmy[2]), Number(dmy[1]));
  return null;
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

function totalDaFatura(texto: string): number | null {
  const valor = /[€$]\s?\d[\d.,]*|\d[\d.,]*\s?(?:€|EUR|USD)/.source;
  const linhas = texto.split(/\n+/);
  const chaves = [/amount due/i, /total a pagar/i, /valor a pagar/i, /^total\b/i, /\btotal\b/i];
  for (const chave of chaves) {
    for (const linha of linhas) {
      if (chave.test(linha) && !/subtotal/i.test(linha)) {
        const m = linha.match(new RegExp(valor));
        if (m) return numeroDe(m[0]);
      }
    }
  }
  return null;
}

// ---------- documento ----------

function documentoDaFatura(texto: string): string | null {
  const padroes = [
    /invoice\s*(?:number|no\.?|#)\s*[:\-]?\s*([^\n]{3,30}?)(?=\s{2,}|\n|$)/i,
    /fatura\s*n[ºo.]*\s*[:\-]?\s*([^\n]{2,20}?)(?=\s{2,}|\n|$)/i,
    /documento\s*n[ºo.]*\s*[:\-]?\s*([^\n]{2,20}?)(?=\s{2,}|\n|$)/i,
    /\b(F[TRS]\s?[\w./-]{2,15})\b/,
  ];
  for (const re of padroes) {
    const m = texto.match(re);
    if (m) return m[1].trim().replace(/\s+/g, " ");
  }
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
  [/\bNOS\b/i, "NOS"],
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
  if (primeira && /[A-Za-zÀ-ÿ]{3,}/.test(primeira) && !/^(invoice|fatura|recibo|receipt|nota|documento)\b/i.test(primeira)) {
    return primeira;
  }
  return null;
}

function nifFornecedorDaFatura(texto: string): string | null {
  const candidatos = [...texto.matchAll(/\b\d{9}\b/g)].map((m) => m[0]);
  for (const c of candidatos) if (c !== NIF_EMPRESA && nifValido(c)) return c;
  return null;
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

