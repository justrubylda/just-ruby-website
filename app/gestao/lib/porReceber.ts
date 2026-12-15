import type { Reserva } from "./calculos";
import type { Movimento } from "./contas-comum";

/**
 * Quanto falta receber de cada reserva (pedido do Bruno, 15/12/2026).
 * O que devia chegar (total − comissão) menos o que já entrou: o campo "Recebido (€)" da ficha, quando
 * preenchido (ex.: sinal de 535 € numa reserva de 1070 €), ou as entradas do extrato ligadas à reserva
 * (o maior dos dois). Sem o campo, também conta como recebida a reserva marcada com quem recebeu
 * (a título particular, ou "Empresa" ainda sem extrato), desde que confirmada.
 * Reservas canceladas, sem valor ou (sem o campo preenchido) que acabaram antes do primeiro movimento
 * do extrato não entram (sem extrato não se sabe se foram pagas).
 */
export type Recebimento = {
  esperado: number;
  entrou: number;
  falta: number;
  /** "Empresa", "Bruno", … quando foi recebida fora do extrato. */
  recebidoPor: string | null;
  /** Referência de quem recebeu, ainda por confirmar. */
  referencia: string | null;
};

export function inicioExtrato(movs: Movimento[]): string | null {
  let min: string | null = null;
  for (const m of movs) if (!min || m.data < min) min = m.data;
  return min;
}

export function entradasPorReserva(movs: Movimento[]) {
  const m = new Map<number, number>();
  for (const x of movs) if (x.montante > 0 && x.reserva_id) m.set(x.reserva_id, (m.get(x.reserva_id) ?? 0) + Number(x.montante));
  return m;
}

export function recebimentoDe(r: Reserva, entradas: Map<number, number>, inicio: string | null): Recebimento | null {
  if (r.cancelada || r.total == null) return null;
  const esperado = Math.round((r.total - (r.comissao ?? 0)) * 100) / 100; // o que devia chegar (sem a comissão)
  if (esperado <= 0) return null;
  // o campo "Recebido (€)" da ficha, quando preenchido, é o que já se recebeu (ex.: um sinal de metade)
  const manual = r.recebido != null ? Number(r.recebido) : null;
  // sem esse campo, a base é o extrato: o que acabou antes do primeiro movimento fica de fora
  if (manual == null && (!inicio || (r.checkout ?? r.checkin ?? "") < inicio)) return null;
  const banco = Math.round((entradas.get(r.id) ?? 0) * 100) / 100;
  const entrou = Math.max(manual ?? 0, banco);
  const confirmado = !!r.recebido_por && r.recebido_confirmado !== false;
  // pequenas diferenças (taxas, arredondamentos) não contam como falta
  const tolerancia = Math.max(1, esperado * 0.03);
  const recebidoTudo = (manual == null && confirmado) || (entrou > 0 && esperado - entrou < tolerancia);
  const falta = recebidoTudo ? 0 : Math.max(0, Math.round((esperado - entrou) * 100) / 100);
  return {
    esperado,
    entrou,
    falta,
    recebidoPor: confirmado ? r.recebido_por! : null,
    referencia: r.recebido_por && !confirmado ? r.recebido_por : null,
  };
}
