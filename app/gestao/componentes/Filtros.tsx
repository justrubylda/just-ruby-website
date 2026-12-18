"use client";

import { useEffect, useRef, useState } from "react";

// Menus que atualizam a página logo que se muda a opção (filtros por ano, alojamento, etc.).
export function SelectAuto({
  name,
  value,
  opcoes,
  rotulo,
}: {
  name: string;
  value: string;
  opcoes: { valor: string; texto: string }[];
  rotulo: string;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-cinza">{rotulo}</span>
      <select
        name={name}
        defaultValue={value}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="mt-1 block w-full rounded-md border border-black/15 bg-white px-3 py-2.5 text-base text-xisto"
      >
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </label>
  );
}

// Filtro de escolha múltipla (pedido do Bruno, 18/12/2026: "só colocas filtro se eu selecionar"
// e poder escolher vários). Nada escolhido = mostra tudo. A página atualiza ao fechar o menu
// ou ao carregar em Aplicar, para se poderem marcar vários de seguida.
export function SelectVarios({
  name,
  valores,
  opcoes,
  rotulo,
  todos = "Todos",
}: {
  name: string;
  valores: string[];
  opcoes: { valor: string; texto: string }[];
  rotulo: string;
  todos?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [marcados, setMarcados] = useState<string[]>(valores);
  const mudou = useRef(false);

  const aplicar = () => {
    const d = ref.current;
    if (!d) return;
    if (d.open) d.open = false;
    if (mudou.current) {
      mudou.current = false;
      d.closest("form")?.requestSubmit();
    }
  };

  // fechar ao tocar fora do menu
  useEffect(() => {
    const fora = (e: MouseEvent | TouchEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) aplicar();
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("touchstart", fora);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("touchstart", fora);
    };
  });

  const resumo =
    marcados.length === 0
      ? todos
      : marcados.length === 1
        ? (opcoes.find((o) => o.valor === marcados[0])?.texto ?? marcados[0])
        : `${marcados.length} escolhidos`;

  const trocar = (v: string) => {
    mudou.current = true;
    setMarcados((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]));
  };

  return (
    <div className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-cinza">{rotulo}</span>
      {marcados.map((v) => (
        <input key={v} type="hidden" name={name} value={v} />
      ))}
      <details ref={ref} className="relative mt-1" onToggle={(e) => !e.currentTarget.open && aplicar()}>
        <summary className="block w-full cursor-pointer list-none truncate rounded-md border border-black/15 bg-white px-3 py-2.5 pr-8 text-base text-xisto [&::-webkit-details-marker]:hidden">
          {resumo}
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-cinza">▾</span>
        </summary>
        <div className="absolute z-20 mt-1 max-h-72 w-full min-w-48 overflow-auto rounded-md border border-black/15 bg-white p-2 shadow-lg">
          <button
            type="button"
            onClick={() => {
              mudou.current = marcados.length > 0;
              setMarcados([]);
            }}
            className="block w-full rounded px-2 py-2 text-left text-sm text-cinza hover:bg-pedra/40"
          >
            {todos} (limpar)
          </button>
          {opcoes.map((o) => (
            <label key={o.valor} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-base hover:bg-pedra/40">
              <input type="checkbox" checked={marcados.includes(o.valor)} onChange={() => trocar(o.valor)} className="h-4 w-4" />
              {o.texto}
            </label>
          ))}
          <button
            type="button"
            onClick={() => {
              mudou.current = true;
              aplicar();
            }}
            className="mt-1 w-full rounded-md bg-xisto px-3 py-2 text-sm font-semibold text-white"
          >
            Aplicar
          </button>
        </div>
      </details>
    </div>
  );
}
