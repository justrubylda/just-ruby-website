"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { guardarReserva } from "../acoes";
import { PLATAFORMAS, TAXAS_IVA, calcular, descricaoFatura, eur, pct, semFatura, type Alojamento, type Reserva } from "../lib/calculos";
import AnexarDocCG from "./AnexarDocCG";
import Copiar from "./Copiar";
import { Etiqueta, botao, campo, rotulo } from "./ui";
import CampoData from "@/app/components/CampoData";

type Valores = Record<string, string>;

const paraTexto = (v: unknown) => (v == null ? "" : String(v));
const num = (s: string) => {
  const t = s.replace(/\s|€/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
};

function Campo({
  nome,
  texto,
  v,
  set,
  tipo = "text",
  dica,
  className = "",
  ...resto
}: {
  nome: string;
  texto: string;
  v: Valores;
  set: (k: string, x: string) => void;
  tipo?: string;
  dica?: string;
  className?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className}`}>
      <span className={rotulo}>{texto}</span>
      {tipo === "date" ? (
        <CampoData name={nome} value={v[nome] ?? ""} onChange={(x) => set(nome, x)} required={resto.required} className={campo} />
      ) : (
        <input name={nome} type={tipo} value={v[nome] ?? ""} onChange={(e) => set(nome, e.target.value)} className={campo} {...resto} />
      )}
      {dica && <span className="mt-0.5 block text-xs text-cinza">{dica}</span>}
    </label>
  );
}

type Hospede = { nome: string; nif: string | null; morada: string | null };

export default function FormReserva({
  reserva,
  als,
  voltar,
  hospedes = [],
  emailId,
}: {
  reserva: Partial<Reserva> & { id?: number };
  als: Alojamento[];
  voltar?: string;
  hospedes?: Hospede[];
  /** Reserva preenchida a partir de um email do Airbnb: ao gravar, o email fica tratado. */
  emailId?: number;
}) {
  const [estado, acao, aGuardar] = useActionState(guardarReserva, null);
  const erro = estado?.erro;
  const conflitos = estado?.conflitos;
  const duplicados = estado?.duplicados;
  // ao abrir a reserva existente, leva os dados que estavam a ser preenchidos (email ou pedido)
  const sufixo = emailId ? `?email=${emailId}` : !reserva.id && reserva.pedido_id ? `?pedido=${reserva.pedido_id}` : "";
  const [v, setV] = useState<Valores>(() => {
    const o: Valores = {};
    for (const [k, x] of Object.entries(reserva)) o[k] = paraTexto(x);
    if (!o.plataforma) o.plataforma = "JUSTRUBY";
    // "Direto" = entrada que não passa pela empresa: sem IVA por omissão (pedido do Bruno, 01/12/2026).
    if (!o.taxa_iva) o.taxa_iva = o.plataforma === "Direto" ? "0" : "0.06";
    if (o.plataforma === "Direto" && !o.fatura) o.fatura = "Sem fatura";
    return o;
  });
  const [cancelada, setCancelada] = useState(Boolean(reserva.cancelada));
  const set = (k: string, x: string) => setV((s) => ({ ...s, [k]: x }));

  // Confirmar datas ocupadas: envia os valores do estado (não do DOM), para não perder a casa
  // nem os outros campos, e com confirmar=1.
  const guardarMesmoAssim = () => {
    const fd = new FormData();
    for (const [k, x] of Object.entries(v)) fd.set(k, x);
    fd.set("cancelada", cancelada ? "on" : "");
    if (reserva.id) fd.set("id", String(reserva.id));
    if (reserva.pedido_id) fd.set("pedido_id", String(reserva.pedido_id));
    if (voltar) fd.set("voltar", voltar);
    if (emailId) fd.set("email_id", String(emailId));
    fd.set("confirmar", "1");
    startTransition(() => acao(fd));
  };

  const r = useMemo<Reserva>(
    () => ({
      id: reserva.id ?? 0,
      checkin: v.checkin || null,
      checkout: v.checkout || null,
      noites: num(v.noites ?? ""),
      al: v.al || null,
      plataforma: v.plataforma || null,
      hospede: v.hospede || null,
      nif: null,
      morada: null,
      cod_reserva: null,
      hospedes: null,
      total: num(v.total ?? ""),
      comissao: num(v.comissao ?? ""),
      recebido: num(v.recebido ?? ""),
      limpeza: num(v.limpeza ?? ""),
      taxa_iva: Number(v.taxa_iva || 0.06),
      fatura: v.fatura || null,
      recibo: null,
      notas: null,
      origem: null,
      fonte: null,
      ical_uid: null,
      pedido_id: null,
      cancelada,
    }),
    [v, cancelada, reserva.id]
  );
  const c = calcular(r);
  const desc = descricaoFatura(r, als);
  const noitesDatas = r.checkin && r.checkout ? calcular({ ...r, noites: null }).noites : null;

  return (
    <form action={acao} className="space-y-6">
      {reserva.id ? <input type="hidden" name="id" value={reserva.id} /> : null}
      {reserva.pedido_id ? <input type="hidden" name="pedido_id" value={reserva.pedido_id} /> : null}
      {voltar ? <input type="hidden" name="voltar" value={voltar} /> : null}
      {emailId ? <input type="hidden" name="email_id" value={emailId} /> : null}

      <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Campo nome="checkin" texto="Check-in" tipo="date" v={v} set={set} required />
        <Campo nome="checkout" texto="Check-out" tipo="date" v={v} set={set} />
        <Campo
          nome="noites"
          texto="Noites"
          inputMode="numeric"
          v={v}
          set={set}
          placeholder={noitesDatas != null ? String(noitesDatas) : ""}
          dica="Vazio = conta pelas datas"
        />
        <label className="block">
          <span className={rotulo}>Hóspedes</span>
          <input name="hospedes" inputMode="numeric" value={v.hospedes ?? ""} onChange={(e) => set("hospedes", e.target.value)} className={campo} />
        </label>
        <label className="col-span-2 block sm:col-span-2">
          <span className={rotulo}>Alojamento</span>
          <select name="al" value={v.al ?? ""} onChange={(e) => set("al", e.target.value)} className={campo} required>
            <option value="" disabled>
              Escolher…
            </option>
            {als.map((a) => (
              <option key={a.nome}>{a.nome}</option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block sm:col-span-2">
          <span className={rotulo}>Plataforma</span>
          <select
            name="plataforma"
            value={v.plataforma ?? ""}
            onChange={(e) => {
              const p = e.target.value;
              set("plataforma", p);
              // "Direto" = entrada que não passa pela empresa: sem IVA e sem fatura.
              if (p === "Direto") {
                if (v.taxa_iva === "0.06") set("taxa_iva", "0");
                if (!v.fatura || v.fatura.trim() === "") set("fatura", "Sem fatura");
              } else {
                if (v.taxa_iva === "0") set("taxa_iva", "0.06");
                if (semFatura(v.fatura) && v.plataforma === "Direto") set("fatura", "");
              }
            }}
            className={campo}
          >
            {PLATAFORMAS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          {v.plataforma === "Direto" && (
            <span className="mt-0.5 block text-xs text-cinza">Entrada sem ser pela empresa: sem IVA, fica só na base de dados.</span>
          )}
        </label>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <label className="col-span-2 block">
          <span className={rotulo}>Hóspede / Cliente</span>
          <input
            name="hospede"
            value={v.hospede ?? ""}
            list="hospedes-conhecidos"
            autoComplete="off"
            onChange={(e) => {
              const nome = e.target.value;
              set("hospede", nome);
              // Escolheu um hóspede já registado (da lista): preenche NIF e morada.
              const conhecido = hospedes.find((h) => h.nome.toLowerCase() === nome.trim().toLowerCase());
              if (conhecido && !reserva.id) {
                set("nif", conhecido.nif ?? "");
                set("morada", conhecido.morada ?? "");
              }
            }}
            className={campo}
          />
          {hospedes.length > 0 && (
            <datalist id="hospedes-conhecidos">
              {hospedes.map((h) => (
                <option key={h.nome} value={h.nome} />
              ))}
            </datalist>
          )}
        </label>
        <Campo nome="nif" texto="NIF" v={v} set={set} inputMode="numeric" />
        <Campo nome="cod_reserva" texto="Cód. reserva" v={v} set={set} />
        <Campo nome="morada" texto="Morada (vai para a fatura)" v={v} set={set} className="col-span-2 sm:col-span-4" />
        <Campo nome="telefone" texto="Telefone" v={v} set={set} tipo="tel" autoComplete="off" className="col-span-2" />
        <Campo nome="email" texto="Email" v={v} set={set} tipo="email" autoComplete="off" className="col-span-2" />
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Campo
          nome="total"
          texto="Total c/ IVA (€)"
          v={v}
          set={set}
          inputMode="decimal"
          dica="Estadia + limpeza (o valor de limpeza tem de estar incluído aqui, em todas as faturas)"
        />
        <Campo nome="comissao" texto="Comissão (€)" v={v} set={set} inputMode="decimal" />
        <Campo
          nome="recebido"
          texto="Recebido (€)"
          v={v}
          set={set}
          inputMode="decimal"
          placeholder={r.total != null ? ((r.total ?? 0) - (r.comissao ?? 0)).toFixed(2).replace(".", ",") : ""}
          // ao tocar na caixa vazia, o valor sugerido passa a ser o valor da caixa, para se poder
          // editar (pedido do Bruno, 19/12/2026)
          onFocus={(e) => {
            if (!v.recebido && e.currentTarget.placeholder) set("recebido", e.currentTarget.placeholder);
          }}
          dica="Vazio = total − comissão"
        />
        <Campo nome="limpeza" texto="Limpeza (€)" v={v} set={set} inputMode="decimal" />
        <label className="block">
          <span className={rotulo}>Taxa de IVA</span>
          <select name="taxa_iva" value={v.taxa_iva} onChange={(e) => set("taxa_iva", e.target.value)} className={campo}>
            {TAXAS_IVA.map((t) => (
              <option key={t} value={String(t)}>
                {pct(t)}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <label className="block">
          <span className={rotulo}>Nº Fatura</span>
          <div className="flex gap-1.5">
            <input
              name="fatura"
              type="text"
              value={v.fatura ?? ""}
              onChange={(e) => set("fatura", e.target.value)}
              className={campo}
            />
            <button
              type="button"
              onClick={() => set("fatura", "Sem fatura")}
              className="shrink-0 rounded-md border border-pedra px-2 text-xs font-semibold text-cinza hover:bg-pedra/60"
              title='Marca este campo como "Sem fatura"'
            >
              SEM FATURA
            </button>
          </div>
          {reserva.id && v.fatura && !semFatura(v.fatura) && (
            <AnexarDocCG reservaId={reserva.id} campo="fatura" doc={v.fatura} ficheiro={reserva.fatura_ficheiro} />
          )}
        </label>
        <label className="block">
          <span className={rotulo}>Nº Recibo</span>
          <input
            name="recibo"
            type="text"
            value={v.recibo ?? ""}
            onChange={(e) => set("recibo", e.target.value)}
            className={campo}
          />
          {reserva.id && v.recibo && (
            <AnexarDocCG reservaId={reserva.id} campo="recibo" doc={v.recibo} ficheiro={reserva.recibo_ficheiro} />
          )}
        </label>
        <label className="col-span-2 block">
          <span className={rotulo}>Notas</span>
          <textarea name="notas" rows={2} value={v.notas ?? ""} onChange={(e) => set("notas", e.target.value)} className={campo} />
        </label>
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="cancelada" checked={cancelada} onChange={(e) => setCancelada(e.target.checked)} className="size-4" />
          Reserva cancelada (não conta nos totais)
        </label>
      </fieldset>

      <div className="rounded-lg bg-pedra/60 p-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <Etiqueta estado={c.estado} />
          <span>Noites: <b>{c.noites}</b></span>
          <span>Recebido: <b>{eur(c.recebido)}</b></span>
          <span>Base s/ IVA: <b>{eur(c.base)}</b></span>
          <span>IVA: <b>{eur(c.iva)}</b></span>
          <span>Líquido: <b>{eur(c.liquido)}</b></span>
          <span>€/noite: <b>{eur(c.porNoite)}</b></span>
        </div>
        <div className="mt-3">
          <span className={rotulo}>Descrição para a fatura</span>
          <div className="mt-1 flex items-start gap-2">
            <p className="flex-1 rounded-md bg-white p-2 text-sm">{desc || "Escolha o alojamento e as datas."}</p>
            <Copiar texto={desc} />
          </div>
        </div>
      </div>

      {erro && (
        <p role="alert" className="font-semibold text-[#8a2b1f]">
          {erro}
        </p>
      )}
      {c.faltaComissao && (
        <p role="alert" className="rounded-md bg-[#f6e0dd] p-3 text-sm font-semibold text-[#8a2b1f]">
          {r.plataforma}: falta a comissão. O total c/ IVA tem de ser o que o hóspede pagou (o que recebemos + a comissão da
          plataforma); sem comissão esta reserva não pode ser confirmada para faturar.
        </p>
      )}
      {duplicados && duplicados.length > 0 && (
        <div role="alert" className="space-y-3 rounded-lg border border-[#8a2b1f] bg-[#f6e0dd] p-4 text-sm">
          <p className="font-semibold text-[#8a2b1f]">
            Não gravei: já existe {duplicados.length === 1 ? "uma reserva" : "reservas"} nestas datas nesta casa (ou com o mesmo código).
            Não pode haver reservas duplicadas — complete a que já existe:
          </p>
          <ul className="space-y-2 text-[#8a2b1f]">
            {duplicados.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{d.texto}</span>
                <a href={`/gestao/reservas/${d.id}${sufixo}`} className="rounded-md bg-[#8a2b1f] px-3 py-1.5 font-semibold text-white">
                  {sufixo ? "Completar esta reserva com estes dados" : "Abrir esta reserva"}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {conflitos && (
        <div role="alert" className="space-y-3 rounded-lg border border-[#c9a24a] bg-[#fbf5e6] p-4 text-sm">
          <p className="font-semibold text-[#6b4f12]">
            Estas datas têm um bloqueio no calendário desta casa (pode ser desta própria reserva). Confirme se quer gravar:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-[#6b4f12]">
            {conflitos.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={guardarMesmoAssim}
            disabled={aGuardar}
            className="rounded-md bg-[#6b4f12] px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            {aGuardar ? "A guardar…" : "Sim, guardar mesmo assim"}
          </button>
        </div>
      )}
      <button className={`${botao} w-full sm:w-auto`} disabled={aGuardar}>
        {aGuardar ? "A guardar…" : "Guardar reserva"}
      </button>
    </form>
  );
}
