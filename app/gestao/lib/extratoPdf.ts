import "server-only";
import type { Folha } from "./ficheiros";

// Extrato do Millennium em PDF (Contas → Movimentos → exportar em PDF).
// O PDF tem uma linha de texto por movimento:
//   15/12/2026 15/12/2026 PINGO DOCE SANTAREM PRT -103,94 14.230,04 EUR Não
// Transforma-se numa folha com o mesmo cabeçalho do Excel, para seguir o caminho normal
// da importação (regras, conferência e sem duplicar o que já veio pelo Excel).

const LINHA = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s+(-?\d{1,3}(?:\.\d{3})*,\d{2})\s+(-?\d{1,3}(?:\.\d{3})*,\d{2})(?:\s+[A-Z]{3})?(?:\s+(.*))?$/;

export function ePdf(buf: Buffer) {
  return buf.length > 4 && buf.subarray(0, 5).toString("latin1") === "%PDF-";
}

export async function lerExtratoPdf(buf: Buffer): Promise<Folha[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  const linhas: Folha["linhas"] = [
    ["Data Lançamento", "Data Valor", "Descrição", "Montante", "Saldo Contabilístico", "Notas"].map((v) => ({ v, f: false })),
  ];
  for (const pagina of text) {
    const ls = pagina.split(/\r?\n/).map((l) => l.trim());
    for (let i = 0; i < ls.length; i++) {
      let l = ls[i];
      let m = LINHA.exec(l);
      // descrição comprida: o PDF parte-a em duas ou três linhas (o valor vem na segunda)
      for (let j = 1; !m && /^\d{2}\/\d{2}\/\d{4}\s+\d{2}\/\d{2}\/\d{4}\s/.test(l) && j <= 2 && i + j < ls.length; j++) {
        if (/^\d{2}\/\d{2}\/\d{4}/.test(ls[i + j])) break;
        l = `${l} ${ls[i + j]}`;
        m = LINHA.exec(l);
        if (m) i += j;
      }
      if (!m) continue;
      // a coluna "Tratado" (Sim/Não) não interessa; o resto do fim da linha são notas
      const notas = (m[6] ?? "").replace(/\s*\b(Sim|Não|Nao)\s*$/i, "").trim();
      linhas.push([m[1], m[2], m[3], m[4], m[5], notas].map((v) => ({ v, f: false })));
    }
  }
  if (linhas.length < 2)
    throw new Error("Não encontrei movimentos neste PDF. Use o extrato do Millennium (Contas → Movimentos) em PDF ou em Excel.");
  return [{ nome: "Extrato PDF", linhas }];
}
