import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Segredo próprio do site (variável SEGREDO_SITE na Vercel, 32+ caracteres aleatórios).
// Serve para cifrar na base de dados as chaves de serviços (Mailtrap, Outlook, códigos dos
// calendários e da tarefa dos emails) e para assinar a sessão da gestão. Assim, quem obtiver
// uma cópia da base de dados não fica com estas chaves. Sem a variável, tudo continua como
// antes (texto simples), para não partir nada enquanto não estiver definida.
// ATENÇÃO: se SEGREDO_SITE mudar ou desaparecer, as chaves cifradas deixam de se ler — é
// preciso voltar a ligar o Mailtrap/Outlook (os códigos dos calendários são repostos à mão).

const PREFIXO = "cifra:v1:";

export const segredoSite = () => {
  const s = process.env.SEGREDO_SITE ?? "";
  return s.length >= 32 ? s : "";
};

const chave = (uso: string) => createHash("sha256").update(`${segredoSite()}|jr-${uso}-v1`).digest();

export const estaCifrado = (v: string) => v.startsWith(PREFIXO);

export function cifrar(texto: string) {
  if (!segredoSite()) return texto;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave("cifra"), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return PREFIXO + Buffer.concat([iv, c.getAuthTag(), dados]).toString("base64url");
}

export function decifrar(valor: string) {
  if (!estaCifrado(valor)) return valor;
  if (!segredoSite()) throw new Error("Há chaves cifradas na base de dados, mas falta a variável SEGREDO_SITE na Vercel.");
  const b = Buffer.from(valor.slice(PREFIXO.length), "base64url");
  try {
    const d = createDecipheriv("aes-256-gcm", chave("cifra"), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    throw new Error("Não foi possível decifrar uma chave guardada: a variável SEGREDO_SITE na Vercel mudou.");
  }
}

/** Assinatura curta (HMAC) com o segredo do site; sem segredo, usa a reserva indicada. */
export function assinarSite(texto: string, reserva: string) {
  return createHmac("sha256", segredoSite() || `${reserva}|jr-reserva-v1`).update(texto).digest("base64url");
}

export function iguaisSeguro(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Valor aleatório para pôr em SEGREDO_SITE (mostrado só na gestão, nunca gravado). */
export const novoSegredo = () => randomBytes(32).toString("base64url");
