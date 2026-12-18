"use client";

import { upload } from "@vercel/blob/client";
import { useActionState, useId, useState } from "react";
import { guardarDespesaAcao } from "../acoes-contas";
import { eur } from "../lib/calculos";
import { CATEGORIAS, ESTADOS_DESPESA, NIF_EMPRESA, NOMES_LOCALIDADES, PAGO_POR, TIPOS_COMBUSTIVEL, regraDedutivel, type Despesa } from "../lib/contas-comum";
import { comprimirImagem } from "./comprimirImagem";
import { botao, botaoSec, campo, rotulo } from "./ui";
import CampoData from "@/app/components/CampoData";

const num = (s: string) => {
  const t = s.replace(/\s|€/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
};
const paraTexto = (v: unknown) => (v == null ? "" : String(v));

export default function FormDespesa({
  despesa,
  casas,
  movimentos,
}: {
  despesa: Partial<Despesa>;
  casas: string[];
  movimentos: { id: number; texto: string }[];
}) {
  const [erro, acao, aGuardar] = useActionState(guardarDespesaAcao, null);
  const [total, setTotal] = useState(paraTexto(despesa.total));
  const [iva, setIva] = useState(paraTexto(despesa.iva));
  const [pagoPor, setPagoPor] = useState(despesa.pago_por ?? "Empresa");
  const [categoria, setCategoria] = useState(despesa.categoria ?? "");
  const [combustivel, setCombustivel] = useState(despesa.combustivel ?? "");
  const [ficheiro, setFicheiro] = useState(despesa.ficheiro ?? "");
  const [aEnviarFicheiro, setAEnviarFicheiro] = useState(false);
  const [erroFicheiro, setErroFicheiro] = useState<string | null>(null);
  const idFicheiro = useId();
  const t = num(total);
  const i = num(iva);
  const regra = regraDedutivel(categoria, combustivel);
  const autoDedutivel = i != null ? Math.round(i * regra.pct * 100) / 100 : null;
  // função (não componente) para os inputs não se recriarem a cada letra escrita no total/IVA
  const C = ({ nome, texto, tipo = "text", dica, ...resto }: { nome: keyof Despesa; texto: string; tipo?: string; dica?: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block">
      <span className={rotulo}>{texto}</span>
      {tipo === "date" ? (
        <CampoData name={nome} defaultValue={paraTexto(despesa[nome])} required={resto.required} className={campo} />
      ) : (
        <input name={nome} type={tipo} defaultValue={paraTexto(despesa[nome])} className={campo} {...resto} />
      )}
      {dica && <span className="mt-0.5 block text-xs text-cinza">{dica}</span>}
    </label>
  );

  return (
    <form action={acao} className="space-y-5">
      {despesa.id && <input type="hidden" name="id" value={despesa.id} />}
      <div className="grid gap-4 sm:grid-cols-3">
        {C({ nome: "data", texto: "Data da fatura", tipo: "date" })}
        {C({ nome: "fornecedor", texto: "Fornecedor", required: true })}
        {C({ nome: "nif_fornecedor", texto: "NIF do fornecedor", inputMode: "numeric" })}
        {C({ nome: "documento", texto: "Nº do documento", placeholder: "FT 2026/123" })}
        {C({ nome: "nif_cliente", texto: "NIF na fatura", inputMode: "numeric", dica: `${NIF_EMPRESA} = empresa (IVA dedutível)` })}
        <label className="block">
          <span className={rotulo}>Casa</span>
          <select name="casa" defaultValue={despesa.casa ?? ""} className={campo}>
            <option value="">—</option>
            {casas.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={rotulo}>Categoria</span>
          <select name="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className={campo}>
            <option value="">—</option>
            {[...new Set([...CATEGORIAS, ...(despesa.categoria ? [despesa.categoria] : [])])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {categoria === "Combustível (viatura)" && (
          <label className="block">
            <span className={rotulo}>Tipo de combustível</span>
            <select name="combustivel" value={combustivel} onChange={(e) => setCombustivel(e.target.value)} className={campo}>
              <option value="">— não sei —</option>
              {TIPOS_COMBUSTIVEL.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <span className="mt-0.5 block text-xs text-cinza">
              Só para registo: a viatura é TVDE, o IVA conta todo como dedutível.
            </span>
          </label>
        )}
        <label className="block">
          <span className={rotulo}>Total c/ IVA</span>
          <input name="total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required className={campo} />
        </label>
        <label className="block">
          <span className={rotulo}>IVA</span>
          <input name="iva" inputMode="decimal" value={iva} onChange={(e) => setIva(e.target.value)} className={campo} />
          <span className="mt-0.5 block text-xs text-cinza">{t != null && i != null ? `Base s/ IVA: ${eur(t - i)}` : "Opcional"}</span>
        </label>
        <label className="block">
          <span className={rotulo}>Cidade</span>
          <input name="cidade" list="localidades" defaultValue={despesa.cidade ?? ""} placeholder="Onde foi a compra" className={campo} />
          <datalist id="localidades">
            {NOMES_LOCALIDADES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        {C({
          nome: "iva_dedutivel",
          texto: "IVA dedutível",
          inputMode: "decimal",
          placeholder: autoDedutivel != null ? `Automático: ${eur(autoDedutivel)}` : "Automático",
          dica: `Vazio = automático pela categoria: ${regra.motivo}. Só com o NIF da empresa. Escrever um valor só nas exceções.`,
        })}
        <label className="block">
          <span className={rotulo}>Pago por</span>
          <select name="pago_por" value={pagoPor} onChange={(e) => setPagoPor(e.target.value)} className={campo}>
            {PAGO_POR.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          {pagoPor !== "Empresa" && <span className="mt-0.5 block text-xs text-cinza">A empresa tem de repor este valor.</span>}
        </label>
        <label className="block">
          <span className={rotulo}>Estado</span>
          <select name="estado" defaultValue={despesa.estado ?? "Pendente"} className={campo}>
            {ESTADOS_DESPESA.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className={rotulo}>Pagamento no banco</span>
          <select name="movimento_id" defaultValue={paraTexto(despesa.movimento_id)} className={campo}>
            <option value="">— nenhum —</option>
            {movimentos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.texto}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className={rotulo}>Ficheiro (fatura digitalizada)</span>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input type="hidden" name="ficheiro" value={ficheiro} />
            {ficheiro.startsWith("blob:") ? (
              <span className="flex items-center gap-2 text-sm">
                <a
                  href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(ficheiro.slice(5))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ouro underline hover:no-underline"
                >
                  📎 Ver fatura anexada
                </a>
                <a
                  href={`/api/gestao/ficheiro?caminho=${encodeURIComponent(ficheiro.slice(5))}&download=1`}
                  className="text-ouro underline hover:no-underline"
                >
                  📥 Descarregar
                </a>
              </span>
            ) : (
              <input
                value={ficheiro}
                onChange={(e) => setFicheiro(e.target.value)}
                placeholder="08_Faturas Despesas Ago26/…pdf (ou envie um ficheiro)"
                className={`${campo} mt-0 flex-1 basis-56`}
              />
            )}
            <label htmlFor={idFicheiro} className={`${botaoSec} shrink-0 cursor-pointer text-xs ${aEnviarFicheiro ? "pointer-events-none opacity-50" : ""}`}>
              {aEnviarFicheiro ? "A enviar…" : ficheiro ? "Substituir" : "📷 Tirar foto / ficheiro"}
            </label>
            <input
              id={idFicheiro}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              disabled={aEnviarFicheiro}
              onChange={async (e) => {
                const original = e.target.files?.[0];
                e.target.value = "";
                if (!original) return;
                setErroFicheiro(null);
                setAEnviarFicheiro(true);
                try {
                  const ficheiroFinal = await comprimirImagem(original);
                  const pasta = new Date().toISOString().slice(0, 7);
                  const nomeSeguro = ficheiroFinal.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_");
                  const blob = await upload(`faturas-despesas/${pasta}/${Date.now()}-${nomeSeguro}`, ficheiroFinal, {
                    access: "private",
                    handleUploadUrl: "/api/gestao/upload-despesa",
                  });
                  setFicheiro(`blob:${blob.pathname}`);
                } catch (err) {
                  setErroFicheiro((err as Error).message || "Não consegui enviar o ficheiro.");
                } finally {
                  setAEnviarFicheiro(false);
                }
              }}
            />
          </div>
          {erroFicheiro && <p className="mt-0.5 text-xs text-[#8a2b1f]">{erroFicheiro}</p>}
          <span className="mt-0.5 block text-xs text-cinza">
            Fica guardado no site. Para uma pasta antiga do OneDrive, pode escrever o caminho à mão em vez de enviar um ficheiro.
          </span>
        </label>
      </div>
      <label className="block">
        <span className={rotulo}>O que foi comprado (um item por linha)</span>
        <textarea
          name="itens"
          rows={4}
          defaultValue={despesa.itens ?? ""}
          placeholder={"2x Leite UHT 1L\n1x Detergente loiça"}
          className={campo}
        />
        <span className="mt-0.5 block text-xs text-cinza">Opcional — para veres depois o que foi comprado sem abrir a fatura.</span>
      </label>
      <label className="block">
        <span className={rotulo}>Notas</span>
        <textarea name="notas" rows={2} defaultValue={despesa.notas ?? ""} className={campo} />
      </label>
      {erro && <p className="rounded-md bg-[#fde8b8] p-3 text-sm text-[#7a4b00]">{erro}</p>}
      <button className={botao} disabled={aGuardar}>
        {aGuardar ? "A guardar…" : "Guardar"}
      </button>
    </form>
  );
}
