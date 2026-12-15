import { calcular, type Reserva } from "./calculos";
import type { Movimento } from "./contas-comum";

/**
 * Quanto falta receber de cada reserva (pedido do Bruno, 15/12/2026).
 * A base é o extrato do banco: o que devia chegar (valor recebido = total − comissão) menos as entradas
 * do extrato ligadas à reserva. Conta como recebida a reserva marcada como recebida a título particular
 * (ou "Empresa", ainda sem extrato), desde que confirmada.
 * Reservas canceladas, sem valor ou que acabaram antes do primeiro movimento do extrato não entram
 * (sem extrato não se sabe se foram pagas).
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
  if (r.cancelada || (r.total == null && r.recebido == null)) return null;
  if (!inicio || (r.checkout ?? r.checkin ?? "") < inicio) return null;
  const esperado = calcular(r).recebido;
  if (esperado <= 0) return null;
  const entrou = Math.round((entradas.get(r.id) ?? 0) * 100) / 100;
  const confirmado = !!r.recebido_por && r.recebido_confirmado !== false;
  // pequenas diferenças (taxas, arredondamentos) não contam como falta
  const tolerancia = Math.max(1, esperado * 0.03);
  const falta = confirmado || (entrou > 0 && esperado - entrou < tolerancia) ? 0 : Math.max(0, Math.round((esperado - entrou) * 100) / 100);
  return {
    esperado,
    entrou,
    falta,
    recebidoPor: confirmado ? r.recebido_por! : null,
    referencia: r.recebido_por && !confirmado ? r.recebido_por : null,
  };
}
