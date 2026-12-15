// Junta todas as leituras de uma fatura carregada (foto ou PDF), da mais fiável para a menos
// fiável, e completa só o que ainda faltar em cada passo — o site faz todas as tentativas antes
// de deixar um campo para preencher à mão. Tudo no próprio site, sem IA:
//   1. QR da AT (lido no navegador na foto original, ou aqui no ficheiro): data, nº, NIF, total, IVA;
//   2. texto do PDF / OCR da foto (extrairFatura.ts);
//   3. se ainda faltar algo num PDF digitalizado: OCR próprio das imagens do PDF (só a data, e o
//      total quando confirmado pelo texto do PDF — ver abaixo);
//   4. com o NIF: nome, categoria e cidade que esse fornecedor já tem noutras despesas.
// Um valor do texto só entra se for plausível (data não futura, total positivo, NIF válido).

import { camposDaFatura, dataPlausivel, textoDoFicheiro, textoOcrDoPdf, type CamposFatura } from "./extrairFatura";
import { camposDoQrAT, lerQrDeImagem, lerQrDePdf } from "./qrFatura";

export type FaturaLida = CamposFatura & {
  iva: number | null;
  notasIva: string | null;
  /** Todo o texto lido (do PDF e do OCR), para procurar a fatura entre as despesas já registadas. */
  textoLido: string;
};
export type DadosFornecedor = { fornecedor: string | null; categoria: string | null; cidade: string | null };

const falta = (c: CamposFatura) => !c.data || c.total == null || !c.nif_fornecedor || !c.documento;

/** Preenche em `alvo` os campos vazios com os de `fonte` (sem nunca apagar o que já lá está). */
function completar(alvo: CamposFatura, fonte: CamposFatura) {
  if (!alvo.data && fonte.data && dataPlausivel(fonte.data)) alvo.data = fonte.data;
  if (alvo.total == null && fonte.total != null && fonte.total > 0) alvo.total = fonte.total;
  if (!alvo.nif_fornecedor && fonte.nif_fornecedor) alvo.nif_fornecedor = fonte.nif_fornecedor;
  if (!alvo.documento && fonte.documento) alvo.documento = fonte.documento;
  if (!alvo.fornecedor && fonte.fornecedor) alvo.fornecedor = fonte.fornecedor;
  if (!alvo.categoria && fonte.categoria) alvo.categoria = fonte.categoria;
  if (!alvo.cidade && fonte.cidade) alvo.cidade = fonte.cidade;
}

export async function lerFatura(
  bytes: Uint8Array,
  tipo: string,
  qrDoNavegador: string | null,
  dadosDoFornecedor?: (nif: string) => Promise<DadosFornecedor | null>,
): Promise<FaturaLida> {
  const pdf = tipo === "application/pdf";
  const textoBruto = await textoDoFicheiro(bytes, tipo);
  let textoLido = textoBruto;
  const texto = camposDaFatura(textoBruto);
  const qr = (qrDoNavegador ? camposDoQrAT(qrDoNavegador) : null) ?? (pdf ? await lerQrDePdf(bytes) : lerQrDeImagem(bytes, tipo));

  const r: CamposFatura = {
    data: qr?.data ?? null,
    total: qr?.total ?? null,
    nif_fornecedor: qr?.nif_fornecedor ?? null,
    documento: qr?.documento ?? null,
    fornecedor: null,
    categoria: null,
    cidade: null,
  };
  completar(r, texto);
  // Numa foto, o "texto" já é OCR: um NIF lido assim só se aceita se for de um fornecedor
  // conhecido (ver abaixo), porque o OCR às vezes troca um dígito e o NIF continua "válido".
  const nifSoDeOcr = !pdf && !qr?.nif_fornecedor && !!r.nif_fornecedor;
  // Uma data do texto que não seja plausível não serve; mas o resto do texto (fornecedor, etc.) sim.
  // OCR próprio: testado com 53 faturas comparadas com o QR, as datas nunca falharam, mas o
  // NIF e o total trocaram dígitos (ex.: 65,20 em vez de 55,20). Por isso, daqui só entra a
  // data; o total só se o mesmo valor também estiver no texto do PDF; o NIF nunca.
  if (pdf && falta(r)) {
    const textoOcr = await textoOcrDoPdf(bytes);
    textoLido += "\n" + textoOcr;
    const ocr = camposDaFatura(textoOcr);
    const textoPdf = textoBruto;
    const totalNoPdf =
      ocr.total != null && (textoPdf.includes(ocr.total.toFixed(2)) || textoPdf.includes(ocr.total.toFixed(2).replace(".", ",")));
    completar(r, {
      ...ocr,
      nif_fornecedor: null,
      documento: null,
      total: totalNoPdf ? ocr.total : null,
    });
  }

  // O fornecedor já conhecido (pelo NIF) é mais fiável do que um nome lido por OCR.
  if (r.nif_fornecedor && dadosDoFornecedor) {
    try {
      const h = await dadosDoFornecedor(r.nif_fornecedor);
      if (!h && nifSoDeOcr) r.nif_fornecedor = null;
      if (h?.fornecedor) r.fornecedor = h.fornecedor;
      if (h?.categoria) r.categoria = h.categoria;
      if (!r.cidade && h?.cidade) r.cidade = h.cidade;
    } catch {
      // sem base de dados — fica com o que se leu
    }
  } else if (nifSoDeOcr) {
    r.nif_fornecedor = null;
  }
  return {
    ...r,
    textoLido,
    iva: qr?.iva ?? null,
    notasIva: qr?.ivaPorTaxa.length
      ? "IVA do QR: " + qr.ivaPorTaxa.map((t) => `${t.taxa} base ${t.base.toFixed(2)} / IVA ${t.iva.toFixed(2)}`).join("; ")
      : null,
  };
}
