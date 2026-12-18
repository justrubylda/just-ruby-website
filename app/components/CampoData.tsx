"use client";

import { useRef, useState } from "react";

// Campo de data sempre no formato dia/mês/ano (27/12/2026), em qualquer browser e língua.
// O <input type="date"> nativo mostra o formato do browser (no Chrome em inglês: 12/27/2026),
// por isso a data é escrita num campo de texto e o calendário abre pelo botão. O valor enviado
// no formulário continua igual ao de antes (AAAA-MM-DD), num input de data escondido com o mesmo
// `name`, `required` e `min`: o servidor e as validações não mudam.

const paraTexto = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

const paraIso = (texto: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return "";
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const data = new Date(Date.UTC(a, mes - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== d) return "";
  return `${a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

// Põe as barras sozinho enquanto se escreve ("27122026" → "27/12/2026") e aceita "5/1/2027".
const formatar = (texto: string) => {
  const partes: string[] = [];
  let atual = "";
  for (const c of texto) {
    if (c >= "0" && c <= "9") {
      if (partes.length < 2 && atual.length === 2) {
        partes.push(atual);
        atual = "";
      }
      if (partes.length === 2 && atual.length === 4) break;
      atual += c;
    } else if (c === "/" && partes.length < 2 && atual) {
      partes.push(atual.padStart(2, "0"));
      atual = "";
    }
  }
  return [...partes, atual].join("/");
};

export default function CampoData({
  name,
  value,
  defaultValue,
  onChange,
  min,
  max,
  required,
  className = "",
  id,
  "aria-invalid": ariaInvalid,
}: {
  name?: string;
  /** Valor AAAA-MM-DD (campo controlado). */
  value?: string;
  /** Valor inicial AAAA-MM-DD (campo não controlado). */
  defaultValue?: string;
  /** Recebe o valor AAAA-MM-DD ("" se a data estiver incompleta ou inválida). */
  onChange?: (iso: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  className?: string;
  id?: string;
  "aria-invalid"?: boolean | "true" | "false";
}) {
  const [isoInterno, setIsoInterno] = useState(defaultValue ?? "");
  const iso = value ?? isoInterno;
  const [texto, setTexto] = useState(paraTexto(iso));
  const [isoDoTexto, setIsoDoTexto] = useState(iso);
  const nativo = useRef<HTMLInputElement>(null);
  const texto_ = useRef<HTMLInputElement>(null);

  // Valor mudado de fora (ex.: reserva preenchida a partir de um email): mostra a nova data.
  if (iso !== isoDoTexto) {
    setIsoDoTexto(iso);
    setTexto(paraTexto(iso));
  }

  const mudar = (novo: string) => {
    setIsoDoTexto(novo);
    if (value === undefined) setIsoInterno(novo);
    onChange?.(novo);
    // formulários que marcam erros no campo escondido: limpa a marca quando já há data
    if (novo && nativo.current?.getAttribute("aria-invalid") === "true") nativo.current.setAttribute("aria-invalid", "false");
  };

  const abrirCalendario = () => {
    const el = nativo.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  };

  // a margem de cima do campo passa para o invólucro, para o botão ficar centrado no campo
  const margem = className.match(/(^|\s)(mt-\S+)/)?.[2] ?? "";
  const classe = className.replace(margem, "");

  return (
    <span className={`group/data relative block ${margem}`}>
      <input
        ref={texto_}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        maxLength={10}
        value={texto}
        aria-invalid={ariaInvalid}
        onChange={(e) => {
          const t = formatar(e.target.value);
          setTexto(t);
          const novo = paraIso(t);
          if (novo !== iso) mudar(novo);
        }}
        onBlur={() => {
          const novo = paraIso(texto);
          if (novo) setTexto(paraTexto(novo));
        }}
        className={`${classe} pr-11 group-has-[input[type=date][aria-invalid=true]]/data:border-[#9a2b1f] group-has-[input[type=date][aria-invalid=true]]/data:ring-1 group-has-[input[type=date][aria-invalid=true]]/data:ring-[#9a2b1f]`}
      />
      {/* campo verdadeiro do formulário (escondido), com o valor AAAA-MM-DD */}
      <input
        ref={nativo}
        type="date"
        name={name}
        value={iso}
        min={min}
        max={max}
        required={required}
        tabIndex={-1}
        aria-hidden="true"
        onFocus={() => texto_.current?.focus()}
        onChange={(e) => {
          setTexto(paraTexto(e.target.value));
          mudar(e.target.value);
        }}
        className="pointer-events-none absolute bottom-0 left-0 h-px w-full opacity-0"
      />
      <button
        type="button"
        onClick={abrirCalendario}
        aria-label="Calendário"
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-xisto/70 hover:text-xisto"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15" rx="2" />
          <path d="M3.5 9.5h17M8 3v4M16 3v4" />
        </svg>
      </button>
    </span>
  );
}
