import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { garantirTabelas, sql, temBaseDados } from "./db";

const LIMITE = 8;
const JANELA_MINUTOS = 15;

/** Usa o IP fornecido pelo proxy da Vercel; guarda apenas um hash, nunca o IP. */
async function chaveAcesso(ambito: string) {
  const h = await headers();
  // Na Vercel, x-real-ip é definido pelo proxy. O x-forwarded-for é fallback
  // para ambientes locais/proxies alternativos; nunca agrupar todos os pedidos
  // sem IP numa única chave global (isso permitiria bloquear todos os utilizadores).
  const ip = h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const identidadeFallback = ip || `sem-ip:${h.get("user-agent") ?? ""}:${h.get("accept-language") ?? ""}`;
  return createHash("sha256").update(`jr-login-v1:${ambito}:${identidadeFallback}`).digest("hex");
}

export async function acessoBloqueado(ambito: string) {
  if (!temBaseDados()) return false;
  await garantirTabelas();
  const chave = await chaveAcesso(ambito);
  const [linha] = await sql()`select tentativas, inicio, bloqueado_ate from tentativas_acesso where chave = ${chave}`;
  if (!linha) return false;
  if (linha.bloqueado_ate && new Date(linha.bloqueado_ate as string).getTime() > Date.now()) return true;
  if (Date.now() - new Date(linha.inicio as string).getTime() >= JANELA_MINUTOS * 60_000) {
    await sql()`delete from tentativas_acesso where chave = ${chave}`;
    return false;
  }
  return Number(linha.tentativas) >= LIMITE;
}

export async function registarFalhaAcesso(ambito: string) {
  if (!temBaseDados()) return;
  await garantirTabelas();
  const chave = await chaveAcesso(ambito);
  // Limpeza oportunista para a tabela não crescer indefinidamente.
  await sql()`delete from tentativas_acesso where inicio < now() - interval '1 day'`;
  await sql()`
    insert into tentativas_acesso (chave, tentativas, inicio)
    values (${chave}, 1, now())
    on conflict (chave) do update set
      tentativas = case
        when tentativas_acesso.inicio < now() - interval '15 minutes' then 1
        else tentativas_acesso.tentativas + 1
      end,
      inicio = case
        when tentativas_acesso.inicio < now() - interval '15 minutes' then now()
        else tentativas_acesso.inicio
      end,
      bloqueado_ate = case
        when tentativas_acesso.inicio < now() - interval '15 minutes' then null
        when tentativas_acesso.tentativas + 1 >= ${LIMITE} then now() + interval '15 minutes'
        else tentativas_acesso.bloqueado_ate
      end
  `;
}

export async function limparFalhasAcesso(ambito: string) {
  if (!temBaseDados()) return;
  await garantirTabelas();
  const chave = await chaveAcesso(ambito);
  await sql()`delete from tentativas_acesso where chave = ${chave}`;
}
