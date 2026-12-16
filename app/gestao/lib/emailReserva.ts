// Lê emails de reserva (enviados para just_ruby@outlook.pt) e tira deles os campos da reserva.
// Funciona com o HTML que vem do Outlook (Microsoft Graph) e com o texto copiado e colado no site.
// Sem acesso à base de dados: só conversão de texto.
//
// - Airbnb ("Reserva confirmada"): leitor próprio. Contas iguais ao CSV do Airbnb (importar.ts):
//   Total c/ IVA = "Você ganha" + taxa de serviço do anfitrião; Comissão = essa taxa; Limpeza.
// - Booking, VRBO e qualquer outra plataforma que venha a surgir: leitor por rótulos
//   ("Check-in", "Chegada", "Número da reserva", "Preço total", "Comissão"…, em PT/EN/ES/FR).
//   O que não se conseguir ler fica nos avisos, para preencher à mão.
// Os pedidos do site (JUSTRUBY) não precisam de email: já ficam na tabela "pedidos".

import type { NovaReserva } from "./reservas";

export type EmailReserva = {
  dados: NovaReserva;
  /** Mensagem que o hóspede escreveu ao reservar (vai para as notas). */
  mensagem: string | null;
  /** Texto dos viajantes tal como vem ("3 adultos, 2 crianças"). */
  viajantes: string | null;
  /** O que não se conseguiu ler e tem de ser visto à mão. */
  avisos: string[];
};

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€" };

function htmlParaTexto(html: string) {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h\d|tr|td|li|table|a)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m);
}

/** Linhas de texto limpas (sem vazias), a partir de HTML ou de texto colado. */
function linhasDe(conteudo: string) {
  const texto = /<\/?(div|p|table|td|h\d)\b/i.test(conteudo) ? htmlParaTexto(conteudo) : conteudo;
  return texto
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // ligações em markdown: [texto](url) → texto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** "1.234,56 €", "-41,63 €", "€ 1,234.50", "EUR 312.5" → número. */
export function valorEuros(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/(-?)(?:€|EUR)?(-?)(\d[\d.,]*)/i);
  if (!m) return null;
  let t = m[3].replace(/[.,]$/, "");
  const ultimo = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  if (ultimo >= 0) {
    const decimais = t.length - ultimo - 1;
    const temDois = t.includes(",") && t.includes(".");
    // separador decimal: o último, se houver os dois ou se tiver 1–2 casas depois
    if (temDois || decimais <= 2) t = t.slice(0, ultimo).replace(/[.,]/g, "") + "." + t.slice(ultimo + 1);
    else t = t.replace(/[.,]/g, "");
  }
  const n = Number(t);
  return Number.isFinite(n) ? (m[1] || m[2] ? -n : n) : null;
}

const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const MESES: [RegExp, number][] = [
  [/^(jan|ene|janv)/, 1], [/^(fev|feb|f[ée]v)/, 2], [/^(mar)/, 3], [/^(abr|apr|avr)/, 4], [/^(mai|may|may)/, 5],
  [/^(jun|juin)/, 6], [/^(jul|juil)/, 7], [/^(ago|aug|ao[uû])/, 8], [/^(set|sep)/, 9], [/^(out|oct)/, 10],
  [/^(nov)/, 11], [/^(dez|dec|dic|d[ée]c)/, 12],
];
const mesDe = (t: string) => MESES.find(([re]) => re.test(t.toLowerCase()))?.[1] ?? null;

/**
 * Data de um texto: "quarta, 9/12", "09/12/2026", "2026-12-09", "9 de dezembro de 2026",
 * "sex., 12 dez. 2026", "Dec 12, 2026". Sem ano, escolhe-o a partir da data de referência.
 */
export function dataDe(s: string | undefined, referencia: string): string | null {
  if (!s) return null;
  let d: number | null = null;
  let mes: number | null = null;
  let ano: number | null = null;
  const isoM = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  const num = s.match(/(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/);
  const txtDM = s.match(/(\d{1,2})(?:º|\.)?\s*(?:de\s+)?([A-Za-zÀ-ÿ]{3,})\.?,?(?:\s+(?:de\s+)?(\d{4}))?/);
  const txtMD = s.match(/([A-Za-zÀ-ÿ]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?/);
  if (isoM) [ano, mes, d] = [Number(isoM[1]), Number(isoM[2]), Number(isoM[3])];
  else if (num) {
    [d, mes] = [Number(num[1]), Number(num[2])];
    if (num[3]) ano = num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3]);
  } else if (txtDM && mesDe(txtDM[2])) {
    [d, mes] = [Number(txtDM[1]), mesDe(txtDM[2])];
    if (txtDM[3]) ano = Number(txtDM[3]);
  } else if (txtMD && mesDe(txtMD[1])) {
    [d, mes] = [Number(txtMD[2]), mesDe(txtMD[1])];
    if (txtMD[3]) ano = Number(txtMD[3]);
  }
  if (!d || !mes || mes > 12 || d > 31) return null;
  if (ano) return iso(ano, mes, d);
  // Sem ano: a primeira data a partir de 30 dias antes da referência (reserva de última hora ou futura).
  const ref = new Date(`${referencia}T12:00:00Z`);
  ref.setUTCDate(ref.getUTCDate() - 30);
  const limite = ref.toISOString().slice(0, 10);
  const a0 = Number(referencia.slice(0, 4));
  for (const a of [a0 - 1, a0, a0 + 1, a0 + 2]) {
    const c = iso(a, mes, d);
    if (c >= limite) return c;
  }
  return null;
}

const depois = (ls: string[], i: number, n = 1) => (i >= 0 ? ls[i + n] : undefined);
const indice = (ls: string[], re: RegExp, desde = 0) => {
  for (let i = desde; i < ls.length; i++) if (re.test(ls[i])) return i;
  return -1;
};

export type Plataforma = "Airbnb" | "Booking" | "VRBO" | "Outro";

const ASSUNTO_RESERVA =
  /(reserva (confirmada|nova)|nova reserva|new (booking|reservation)|(booking|reservation) confirm|confirma[çc][ãa]o (da|de) reserva|instant booking|r[ée]servation confirm[ée]e|nouvelle r[ée]servation|nueva reserva|reserva confirmada)/i;
const ASSUNTO_NAO =
  /(cancel|anula|altera[çc]|modif|pedido de reserva|request|pr[ée]-?aprova|inquiry|consulta|avalia|review|payout|pagamento|lembrete|reminder|newsletter|promo)/i;

/**
 * De que plataforma é este email de reserva nova? null = não é um email de reserva nova
 * (cancelamentos, alterações, pedidos por aprovar e publicidade ficam de fora).
 */
export function detetarPlataforma(assunto: string, remetente: string, conteudo = ""): Plataforma | null {
  const a = assunto ?? "";
  const de = (remetente ?? "").toLowerCase();
  if (ASSUNTO_NAO.test(a)) return null;
  // emails enviados pela própria JUST RUBY (ex.: confirmação a um hóspede) não são reservas novas
  if (de.includes("just_ruby@") || de.includes("@justruby.pt")) return null;
  const inicio = conteudo.slice(0, 3000);
  if (/airbnb/.test(de)) return /reserva confirmada|reservation confirmed/i.test(`${a} ${inicio}`) ? "Airbnb" : null;
  if (!ASSUNTO_RESERVA.test(a)) return null;
  if (/booking\.com/.test(de)) return "Booking";
  if (/vrbo|homeaway|abritel|fewo-direkt|expedia/.test(de)) return "VRBO";
  // outra plataforma qualquer: precisa de pelo menos uma data de entrada no texto
  return /check-?in|chegada|arrival|entrada|llegada|arriv[ée]e/i.test(inicio + conteudo.slice(3000, 20000)) ? "Outro" : null;
}

/**
 * Email reencaminhado (regra do Outlook "Reencaminhar" ou à mão): tira "FW:/Enc:/TR:" do assunto e,
 * se o remetente for a própria JUST RUBY, vai buscar o remetente original ao cabeçalho do
 * reencaminhamento ("De: Airbnb <automated@airbnb.com>"). Com "Redirecionar" nada muda.
 */
export function desembrulhar(assunto: string, remetente: string, conteudo: string) {
  const a = (assunto ?? "").replace(/^\s*((fw|fwd|enc|tr|rv|re)\s*:\s*)+/i, "").trim();
  let de = remetente ?? "";
  if (!de || /just_ruby@|@justruby\.pt/i.test(de)) {
    const texto = linhasDe(conteudo).slice(0, 80).join("\n");
    const original = texto.match(/^(?:de|from|von|da)\s*:\s*[^\n]*?([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/im)?.[1];
    if (original) de = original;
  }
  return { assunto: a, remetente: de };
}

/** Nome da plataforma "Outro" para as notas (pelo domínio do remetente). */
const origemDe = (remetente: string) => remetente.split("@")[1]?.replace(/^(mail|email|e|noreply|no-reply)\./, "") ?? "";

export function lerEmailReserva(
  conteudo: string,
  opcoes: { assunto?: string; recebidoEm?: string; remetente?: string } = {}
): EmailReserva {
  const remetente = opcoes.remetente ?? "";
  // Os sinais do próprio email mandam (texto colado não tem remetente): Airbnb pelo código/links;
  // Booking e VRBO pelo remetente (ou pelo nome no texto colado); por fim, "Outro".
  const deAirbnb = /airbnb/i.test(remetente) || (/airbnb/i.test(conteudo) && /c[óo]digo de confirma|reservations\/details/i.test(conteudo));
  const p: Plataforma = deAirbnb
    ? "Airbnb"
    : /booking\.com/i.test(remetente) || (!remetente && /booking\.com/i.test(conteudo))
      ? "Booking"
      : /vrbo|homeaway|abritel|fewo-direkt|expedia/i.test(remetente) || (!remetente && /vrbo|homeaway/i.test(conteudo))
        ? "VRBO"
        : "Outro";
  return p === "Airbnb" ? lerAirbnb(conteudo, opcoes) : lerPorRotulos(conteudo, p, { ...opcoes, remetente });
}

function lerAirbnb(conteudo: string, opcoes: { assunto?: string; recebidoEm?: string } = {}): EmailReserva {
  const avisos: string[] = [];
  const recebido = (opcoes.recebidoEm ?? new Date().toISOString()).slice(0, 10);
  const assunto = opcoes.assunto ?? "";
  const ls = linhasDe(conteudo);

  // Código da reserva: no link "details/HM…" ou na linha a seguir a "Código de confirmação".
  const codigo =
    conteudo.match(/reservations\/details\/([A-Z0-9]{8,12})/)?.[1] ??
    depois(ls, indice(ls, /^c[óo]digo de confirma[çc][ãa]o$|^confirmation code$/i))?.match(/^[A-Z0-9]{8,12}$/)?.[0] ??
    null;
  if (!codigo) avisos.push("Não encontrei o código da reserva.");

  // Alojamento: pelo nome do anúncio (os nºs dos anúncios não ficam no código: repositório público).
  const al = alojamentoDe(ls);
  if (!al) avisos.push("Não consegui saber o alojamento: escolha-o no formulário.");

  // Hóspede: linha a seguir a "Envie uma mensagem para confirmar…"; senão, o assunto.
  const iMsg = indice(ls, /^(envie uma mensagem para confirmar|send a message to confirm)/i);
  let hospede = depois(ls, iMsg) ?? null;
  if (!hospede || hospede.length > 80) {
    hospede = assunto.match(/(?:confirmada|confirmed)\s*[-–]\s*(.+?)\s+(?:chega|arrives)/i)?.[1] ?? null;
  }
  if (!hospede) avisos.push("Não encontrei o nome do hóspede.");

  // Mensagem do hóspede: entre o perfil (nome, identidade, localização) e o botão "Envie uma Mensagem para…".
  let mensagem: string | null = null;
  const iBotao = indice(ls, /^(envie uma mensagem para|send a message to)\s/i, iMsg + 1);
  if (iMsg >= 0 && iBotao > iMsg + 2) {
    const perfil = ls
      .slice(iMsg + 2, iBotao)
      .filter((l) => !/identidade verificada|identity verified|avalia[çc]|reviews?\b|na airbnb desde|on airbnb since/i.test(l));
    // a localização do perfil é curta e do tipo "Cidade, País"; o resto é a mensagem
    const texto = perfil.filter((l, i) => !(i === 0 && /^[^,.!?]{1,40}, [^,.!?]{1,30}$/.test(l)));
    if (texto.length) mensagem = texto.join(" ");
  }

  // Datas
  const checkin = dataDe(depois(ls, indice(ls, /^check-?in$/i)), recebido);
  // o check-out procura-se a partir do check-in (passagem de ano: 28/12 → 2/1 do ano seguinte)
  const checkout = dataDe(depois(ls, indice(ls, /^check-?out$/i)), checkin ?? recebido);
  if (!checkin) avisos.push("Não encontrei a data de check-in.");
  if (!checkout) avisos.push("Não encontrei a data de check-out.");

  // Viajantes: "3 adultos, 2 crianças, 1 bebé" → hóspedes = adultos + crianças (bebés à parte).
  const viajantes = depois(ls, indice(ls, /^(viajantes|guests|h[óo]spedes)$/i)) ?? null;
  let hospedes: number | null = null;
  if (viajantes) {
    const n = (re: RegExp) => Number(viajantes.match(re)?.[1] ?? 0);
    const soma = n(/(\d+)\s*adult/i) + n(/(\d+)\s*(?:crian|child)/i);
    hospedes = soma || n(/(\d+)\s*(?:h[óo]spede|guest|viajante)/i) || null;
  }

  // Valores: secção "Pagamento ao anfitrião".
  const iPag = indice(ls, /^pagamento ao anfitri|^host payout/i);
  const sec = iPag >= 0 ? ls.slice(iPag) : ls;
  const valorApos = (re: RegExp) => {
    const i = indice(sec, re);
    if (i < 0) return null;
    // o valor pode vir na mesma linha ou na seguinte
    return valorEuros(sec[i].match(/-?\d[\d.,]*\s*€|€\s*-?\d[\d.,]*/)?.[0]) ?? valorEuros(sec[i + 1]);
  };
  const ganho = valorApos(/^(voc[êe] ganha|you earn)/i);
  const taxa = valorApos(/^(taxa de servi[çc]o do anfitri|host service fee)/i);
  const limpeza = valorApos(/^(taxa de limpeza|cleaning fee)/i);
  const totalViajante = (() => {
    const i = indice(ls, /^total \(eur\)$/i);
    return i >= 0 ? valorEuros(ls[i + 1]) : null;
  })();
  const comissao = taxa != null ? Math.abs(taxa) : null;
  const total = ganho != null ? Math.round((ganho + (comissao ?? 0)) * 100) / 100 : totalViajante;
  if (total == null) avisos.push("Não encontrei os valores: preencha o total e a comissão.");

  const notas = [
    `Do email do Airbnb (${recebido.split("-").reverse().join("/")})`,
    viajantes ? `Viajantes: ${viajantes}` : null,
    mensagem ? `Mensagem do hóspede: ${mensagem}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  return {
    dados: {
      checkin,
      checkout,
      al,
      plataforma: "Airbnb",
      hospede,
      cod_reserva: codigo,
      hospedes,
      total,
      comissao,
      limpeza,
      taxa_iva: 0.06,
      notas,
    },
    mensagem,
    viajantes,
    avisos,
  };
}

/** Casa pelo nome que aparece no email (os nºs dos anúncios não ficam no código: repositório público). */
function alojamentoDe(ls: string[]) {
  const t = ls.join(" ").toLowerCase();
  if (t.includes("nosso cantinho")) return "Nosso Cantinho";
  if (t.includes("kingdom of stone")) return "Kingdom of Stone";
  return t.includes("torras") ? "Torras" : null;
}

// ---------------- Booking, VRBO e outras: leitura por rótulos ----------------

const ROTULOS = {
  codigo:
    /^(n[úu]mero da reserva|n\.?[ºo°] (da )?reserva|reserva n\.?[ºo°]|c[óo]digo (da reserva|de confirma[çc][ãa]o|de reserva)|booking (number|id|reference)|reservation (number|id|code)|confirmation (number|code)|n[úu]mero de (reserva|confirmaci[óo]n)|num[ée]ro de (r[ée]servation|confirmation)|refer[êe]ncia)\b/i,
  hospede:
    /^(nome do h[óo]spede|nome do cliente|h[óo]spede principal|h[óo]spede|cliente|reservado por|guest name|guest|booked by|lead guest|nombre del hu[ée]sped|hu[ée]sped|nom du client|client)\b/i,
  checkin: /^(check-?in|chegada|data de chegada|entrada|arrival|llegada|arriv[ée]e)\b/i,
  checkout: /^(check-?out|sa[íi]da|partida|data de partida|departure|salida|d[ée]part)\b/i,
  hospedes: /^(h[óo]spedes|n[úu]mero de h[óo]spedes|pessoas|viajantes|guests|number of guests|people|hu[ée]spedes|personas|voyageurs|personnes)\b/i,
  total:
    /^(pre[çc]o total|valor total|total da reserva|montante total|total \(eur\)|total price|total amount|total|importe total|precio total|prix total|montant total)\b/i,
  comissao: /^(comiss[ãa]o|commission|comisi[óo]n|taxa de servi[çc]o do anfitri)/i,
  limpeza: /^(taxa de limpeza|limpeza|cleaning fee|gastos de limpieza|frais de m[ée]nage)\b/i,
  propriedade: /^(propriedade|alojamento|nome da propriedade|property|property name|listing|alojamiento|propriedad|h[ée]bergement|logement)\b/i,
  nif: /^(nif|contribuinte|vat( number)?|nipc|n\.?º contribuinte)\b/i,
  telefone: /^(telefone|telem[óo]vel|phone|tel[ée]fono|t[ée]l[ée]phone)\b/i,
  email: /^(e-?mail)\b/i,
};

/** Valor de um rótulo: o que vem depois de ":" na mesma linha, ou a linha seguinte. */
function valorDe(ls: string[], re: RegExp): string | null {
  for (let i = 0; i < ls.length; i++) {
    if (!re.test(ls[i])) continue;
    const resto = ls[i].replace(re, "").replace(/^[\s:–-]+/, "").trim();
    if (resto) return resto;
    const prox = ls[i + 1];
    if (prox && !Object.values(ROTULOS).some((r) => r.test(prox))) return prox;
  }
  return null;
}

function lerPorRotulos(
  conteudo: string,
  plataforma: Exclude<Plataforma, "Airbnb">,
  opcoes: { assunto?: string; recebidoEm?: string; remetente?: string }
): EmailReserva {
  const avisos: string[] = [];
  const recebido = (opcoes.recebidoEm ?? new Date().toISOString()).slice(0, 10);
  const assunto = opcoes.assunto ?? "";
  const ls = linhasDe(conteudo);

  const codigoTxt = valorDe(ls, ROTULOS.codigo) ?? assunto.match(/(?:n\.?[ºo°]|#|reserva|booking|reservation)\s*:?\s*([A-Z0-9-]{6,20})\b/i)?.[1];
  const codigo = codigoTxt?.match(/[A-Z0-9][A-Z0-9-]{4,24}/i)?.[0] ?? null;
  const hospede = valorDe(ls, ROTULOS.hospede)?.replace(/\s*\(.*?\)\s*$/, "").slice(0, 80) ?? null;
  const checkin = dataDe(valorDe(ls, ROTULOS.checkin) ?? undefined, recebido);
  const checkout = dataDe(valorDe(ls, ROTULOS.checkout) ?? undefined, checkin ?? recebido);
  const viajantes = valorDe(ls, ROTULOS.hospedes);
  let hospedes: number | null = null;
  if (viajantes) {
    const n = (re: RegExp) => Number(viajantes.match(re)?.[1] ?? 0);
    hospedes = n(/(\d+)\s*(?:adult|adulto)/i) + n(/(\d+)\s*(?:crian|child|niñ|enfant)/i) || Number(viajantes.match(/\d+/)?.[0] ?? 0) || null;
  }
  const total = valorEuros(valorDe(ls, ROTULOS.total));
  const comissaoBruta = valorEuros(valorDe(ls, ROTULOS.comissao));
  const comissao = comissaoBruta != null ? Math.abs(comissaoBruta) : null;
  const limpeza = valorEuros(valorDe(ls, ROTULOS.limpeza));
  const nif = valorDe(ls, ROTULOS.nif)?.match(/\d{9}/)?.[0] ?? null;
  const telefone = valorDe(ls, ROTULOS.telefone);
  const email = valorDe(ls, ROTULOS.email);
  const contacto = [telefone, email].filter(Boolean).join(" · ") || null;
  const al = alojamentoDe([valorDe(ls, ROTULOS.propriedade) ?? "", assunto, ...ls]);

  if (!codigo) avisos.push("Não encontrei o número da reserva.");
  if (!hospede) avisos.push("Não encontrei o nome do hóspede.");
  if (!checkin) avisos.push("Não encontrei a data de check-in.");
  if (!checkout) avisos.push("Não encontrei a data de check-out.");
  if (!al) avisos.push("Não consegui saber o alojamento: escolha-o no formulário.");
  if (total == null) avisos.push("Não encontrei o total: preencha-o (estadia + limpeza).");
  if (total != null && comissao == null && plataforma !== "Outro") avisos.push("Sem comissão no email: confira-a na plataforma.");

  const origem = plataforma === "Outro" ? origemDe(opcoes.remetente ?? "") || "outra plataforma" : plataforma;
  const notas = [
    `Do email ${plataforma === "Outro" ? `de ${origem}` : `do ${plataforma}`} (${recebido.split("-").reverse().join("/")})`,
    viajantes ? `Hóspedes: ${viajantes}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  return {
    dados: {
      checkin,
      checkout,
      al,
      plataforma,
      hospede,
      nif,
      morada: contacto,
      telefone,
      email,
      cod_reserva: codigo,
      hospedes,
      total,
      comissao,
      limpeza,
      taxa_iva: 0.06,
      notas,
    },
    mensagem: null,
    viajantes,
    avisos,
  };
}
