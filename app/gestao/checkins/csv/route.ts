import { temSessao } from "../../lib/acesso";
import { hojeLisboa, listarEstadias, paisPT, precisaSiba } from "../../lib/estadia";

export const dynamic = "force-dynamic";

const celula = (v: unknown) => {
  const s = String(v ?? "");
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const dataPT = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

/** Hóspedes dos check-ins (últimos 12 meses), um por linha, na ordem dos campos do boletim SIBA. */
export async function GET() {
  if (!(await temSessao())) return new Response("Sem sessão", { status: 401 });
  const d = new Date(`${hojeLisboa()}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  const linhas = await listarEstadias(d.toISOString().slice(0, 10));
  const cab = [
    "Alojamento", "Entrada", "Saída", "Apelido", "Nome", "Data de nascimento", "Nacionalidade", "País de residência",
    "Local de residência", "Tipo de documento", "N.º do documento", "País emissor", "Boletim SIBA", "SIBA comunicado em", "Reserva",
  ];
  const out = [cab.join(";")];
  for (const r of linhas) {
    const c = r.checkin_dados;
    if (!c) continue;
    for (const h of c.hospedes) {
      out.push(
        [
          r.al, dataPT(r.checkin), dataPT(r.checkout), h.apelido, h.nome, dataPT(h.nascimento), paisPT(h.nacionalidade),
          paisPT(h.residencia), h.localResidencia, h.tipoDoc, h.numDoc, paisPT(h.paisDoc),
          precisaSiba(h) ? "Sim" : "Não (PT)", dataPT(c.siba_comunicado_em), r.cod_reserva ?? r.id,
        ].map(celula).join(";"),
      );
    }
  }
  return new Response("﻿" + out.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hospedes-${hojeLisboa()}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
