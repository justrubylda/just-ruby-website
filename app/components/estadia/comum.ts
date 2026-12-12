// Partes do check-in online usadas no navegador e no servidor (sem acesso à base de dados).

import { CODIGOS_PAISES } from "../../paises";

export const TIPOS_DOC = ["Passaporte", "Bilhete de identidade / ID nacional", "Autorização de residência", "Outro"] as const;
export type TipoDoc = (typeof TIPOS_DOC)[number];

export type HospedeCheckin = {
  nome: string; // nome(s) próprio(s)
  apelido: string;
  nascimento: string; // AAAA-MM-DD
  nacionalidade: string; // código ISO (PT, ES, GB…)
  residencia: string; // código ISO
  localResidencia: string; // cidade (opcional)
  tipoDoc: TipoDoc;
  numDoc: string;
  paisDoc: string; // código ISO
};

export type DadosCheckin = {
  horaChegada: string;
  telefone: string;
  email: string;
  notas: string;
  lingua: string;
  regras: boolean;
  hospedes: HospedeCheckin[];
};

/**
 * O n.º do documento nunca volta ao navegador depois de gravado (RGPD: o link pode ser
 * reencaminhado). Mostra-se só o fim; deixar o campo em branco mantém o número guardado.
 */
export const mascararDoc = (n: string) => (n.length > 3 ? `•••• ${n.slice(-3)}` : "••••");

/** Hóspede como volta à página da estadia: sem o n.º do documento, com a posição na lista gravada. */
export type HospedeGuardado = HospedeCheckin & { ref: number; docMascara: string };

export function paraNavegador(hs: HospedeCheckin[]): HospedeGuardado[] {
  return hs.map((h, ref) => ({ ...h, numDoc: "", ref, docMascara: mascararDoc(h.numDoc) }));
}

/**
 * Na correção, um n.º de documento em branco quer dizer "manter o que estava" — só se for o
 * mesmo hóspede da lista gravada (ref) com o mesmo tipo e país do documento.
 */
export function reporDocumentos(entrada: unknown, gravados: HospedeCheckin[]) {
  const e = (entrada ?? {}) as Record<string, unknown>;
  if (!Array.isArray(e.hospedes)) return entrada;
  const hospedes = e.hospedes.map((h0) => {
    const h = (h0 ?? {}) as Record<string, unknown>;
    const ref = typeof h.ref === "number" ? h.ref : -1;
    const g = gravados[ref];
    const vazio = typeof h.numDoc !== "string" || !h.numDoc.trim();
    if (vazio && g && g.tipoDoc === h.tipoDoc && g.paisDoc === h.paisDoc) return { ...h, numDoc: g.numDoc };
    return h;
  });
  return { ...e, hospedes };
}

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const pais = (v: unknown) => {
  const c = texto(v, 2).toUpperCase();
  return (CODIGOS_PAISES as readonly string[]).includes(c) ? c : "";
};

function dataValida(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "1900-01-01" && d.getTime() <= Date.now();
}

/** Limpa e valida o que chega do formulário. Devolve os dados ou a lista de campos em falta. */
export function validarCheckin(entrada: unknown, maxHospedes: number): { dados: DadosCheckin } | { faltam: string[] } {
  const e = (entrada ?? {}) as Record<string, unknown>;
  const faltam: string[] = [];
  const dados: DadosCheckin = {
    horaChegada: texto(e.horaChegada, 5),
    telefone: texto(e.telefone, 30),
    email: texto(e.email, 120),
    notas: texto(e.notas, 1000),
    lingua: texto(e.lingua, 2),
    regras: e.regras === true,
    hospedes: [],
  };
  if (!/^\d{2}:\d{2}$/.test(dados.horaChegada)) faltam.push("horaChegada");
  if (dados.telefone.replace(/\D/g, "").length < 6) faltam.push("telefone");
  if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) faltam.push("email");
  if (!dados.regras) faltam.push("regras");
  const lista = Array.isArray(e.hospedes) ? e.hospedes.slice(0, Math.max(1, maxHospedes)) : [];
  if (!lista.length) faltam.push("hospedes");
  lista.forEach((h0, i) => {
    const h = (h0 ?? {}) as Record<string, unknown>;
    const tipo = texto(h.tipoDoc, 60);
    const p: HospedeCheckin = {
      nome: texto(h.nome, 80),
      apelido: texto(h.apelido, 80),
      nascimento: texto(h.nascimento, 10),
      nacionalidade: pais(h.nacionalidade),
      residencia: pais(h.residencia),
      localResidencia: texto(h.localResidencia, 80),
      tipoDoc: (TIPOS_DOC as readonly string[]).includes(tipo) ? (tipo as TipoDoc) : "Outro",
      numDoc: texto(h.numDoc, 40).toUpperCase(),
      paisDoc: pais(h.paisDoc),
    };
    for (const k of ["nome", "apelido", "nacionalidade", "residencia", "numDoc", "paisDoc"] as const) {
      if (!p[k]) faltam.push(`${k}${i}`);
    }
    if (!dataValida(p.nascimento)) faltam.push(`nascimento${i}`);
    dados.hospedes.push(p);
  });
  return faltam.length ? { faltam } : { dados };
}
