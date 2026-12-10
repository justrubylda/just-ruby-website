// Lê o email "Reserva confirmada" do Airbnb (enviado para just_ruby@outlook.pt) e tira dele os
// campos da reserva. Funciona com o HTML que vem do Outlook (Microsoft Graph) e com o texto
// copiado do email e colado no site. Sem acesso à base de dados: só conversão de texto.
//
// Contas (iguais ao CSV do Airbnb, ver importar.ts): Total c/ IVA = "Você ganha" + taxa de
// serviço do anfitrião; Comissão = taxa de serviço do anfitrião; Limpeza = taxa de limpeza.

import type { NovaReserva } from "./reservas";

/** Anúncios do Airbnb (ver claude/site-estado.md): nº do anúncio → alojamento na gestão. */
const ANUNCIOS: Record<string, string> = { "16760512": "Nosso Cantinho", "51944903": "Kingdom of Stone" };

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

/** "1.234,56 €" / "-41,63 €" → número. */
export function valorEuros(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/(-?)€?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)€?/);
  if (!m) return null;
  let t = m[2];
  t = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const n = Number(t);
  return Number.isFinite(n) ? (m[1] ? -n : n) : null;
}

const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** "quarta, 9/12" (ou "9/12/2026", "9 de dez.") → data ISO, escolhendo o ano a partir da data do email. */
function dataDe(s: string | undefined, referencia: string): string | null {
  if (!s) return null;
  const m = s.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  const d = Number(m[1]);
  const mes = Number(m[2]);
  if (m[3]) return iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mes, d);
  // Sem ano: a primeira data a partir de 30 dias antes do email (reserva de última hora ou futura).
  const ref = new Date(`${referencia}T12:00:00Z`);
  ref.setUTCDate(ref.getUTCDate() - 30);
  const limite = ref.toISOString().slice(0, 10);
  const ano = Number(referencia.slice(0, 4));
  for (const a of [ano - 1, ano, ano + 1, ano + 2]) {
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

/** É um email de reserva confirmada do Airbnb? */
export function eEmailReservaAirbnb(assunto: string, conteudo: string) {
  return /reserva confirmada|reservation confirmed|nova reserva confirmada/i.test(`${assunto}\n${conteudo.slice(0, 4000)}`);
}

export function lerEmailReserva(conteudo: string, opcoes: { assunto?: string; recebidoEm?: string } = {}): EmailReserva {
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

  // Alojamento: pelo nº do anúncio (/rooms/16760512) ou pelo nome.
  const anuncio = conteudo.match(/airbnb\.[a-z.]+\/rooms\/(\d+)/)?.[1];
  let al = anuncio ? ANUNCIOS[anuncio] ?? null : null;
  if (!al) {
    const t = ls.join(" ").toLowerCase();
    if (t.includes("nosso cantinho")) al = "Nosso Cantinho";
    else if (t.includes("kingdom of stone")) al = "Kingdom of Stone";
  }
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
