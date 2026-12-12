"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Lingua } from "../../guias";
import { CODIGOS_PAISES } from "../../paises";
import { useLingua } from "../guia/Lingua";
import { TIPOS_DOC, type HospedeCheckin, type HospedeGuardado } from "./comum";
import { enviarCheckin, guardarCheckin } from "@/app/(hospedes)/estadia/acoes";

// Check-in online da página da estadia: os dados de cada hóspede ficam gravados na
// reserva (base de dados), para o registo obrigatório e os boletins SIBA.
// Depois de feito, o mesmo link mostra os dados para rever e corrigir (botão Guardar);
// o n.º do documento aparece só com o fim e fica igual se o campo ficar em branco.

type Txt = Record<Lingua, string>;
const t = (pt: string, en: string, es: string, fr: string): Txt => ({ pt, en, es, fr });

const X = {
  chegada: t("Hora prevista de chegada", "Expected arrival time", "Hora prevista de llegada", "Heure d’arrivée prévue"),
  telefone: t("Telemóvel do responsável", "Lead guest’s mobile", "Móvil del responsable", "Portable du responsable"),
  email: t("Email (opcional)", "Email (optional)", "Email (opcional)", "E-mail (facultatif)"),
  quantos: t("Número de hóspedes (incluindo crianças)", "Number of guests (including children)", "Número de huéspedes (incluidos niños)", "Nombre de voyageurs (enfants compris)"),
  hospede: t("Hóspede", "Guest", "Huésped", "Voyageur"),
  responsavel: t("responsável", "lead guest", "responsable", "responsable"),
  nome: t("Nome(s) próprio(s)", "First name(s)", "Nombre(s)", "Prénom(s)"),
  apelido: t("Apelido(s)", "Surname(s)", "Apellido(s)", "Nom(s) de famille"),
  nascimento: t("Data de nascimento", "Date of birth", "Fecha de nacimiento", "Date de naissance"),
  nacionalidade: t("Nacionalidade", "Nationality", "Nacionalidad", "Nationalité"),
  residencia: t("País de residência", "Country of residence", "País de residencia", "Pays de résidence"),
  cidade: t("Cidade de residência (opcional)", "City of residence (optional)", "Ciudad de residencia (opcional)", "Ville de résidence (facultatif)"),
  tipoDoc: t("Tipo de documento", "Document type", "Tipo de documento", "Type de document"),
  numDoc: t("N.º do documento", "Document number", "N.º de documento", "N° du document"),
  paisDoc: t("País emissor do documento", "Document issuing country", "País de expedición", "Pays de délivrance"),
  escolher: t("Escolher…", "Choose…", "Elegir…", "Choisir…"),
  notas: t("Observações (opcional)", "Notes (optional)", "Observaciones (opcional)", "Remarques (facultatif)"),
  aceito: t("Li e aceito as regras da casa.", "I have read and accept the house rules.", "He leído y acepto las normas de la casa.", "J’ai lu et j’accepte le règlement de la maison."),
  privacidade: t(
    "Os dados servem apenas para o registo obrigatório de hóspedes junto das autoridades (SIBA) e para a fatura. Ficam guardados de forma privada e não são partilhados com mais ninguém.",
    "Your details are used only for the mandatory guest registration with the Portuguese authorities (SIBA) and for the invoice. They are stored privately and not shared with anyone else.",
    "Los datos solo se usan para el registro obligatorio de huéspedes ante las autoridades portuguesas (SIBA) y para la factura. Se guardan de forma privada y no se comparten con nadie más.",
    "Vos données servent uniquement à l’enregistrement obligatoire des voyageurs auprès des autorités portugaises (SIBA) et à la facture. Elles sont conservées de façon privée et ne sont partagées avec personne.",
  ),
  enviar: t("Concluir check-in", "Complete check-in", "Completar check-in", "Terminer l’enregistrement"),
  guardar: t("Guardar alterações", "Save changes", "Guardar cambios", "Enregistrer les modifications"),
  guardado: t("Alterações guardadas.", "Changes saved.", "Cambios guardados.", "Modifications enregistrées."),
  manter: t("guardado — deixe em branco para manter", "saved — leave blank to keep it", "guardado — déjelo en blanco para mantenerlo", "enregistré — laissez vide pour le garder"),
  terminou: t("A estadia já terminou: os dados já não podem ser alterados.", "The stay has ended: details can no longer be changed.", "La estancia ya terminó: los datos ya no se pueden cambiar.", "Le séjour est terminé : les informations ne peuvent plus être modifiées."),
  aEnviar: t("A enviar…", "Sending…", "Enviando…", "Envoi…"),
  faltam: t("Faltam campos por preencher ou há dados inválidos. Estão assinalados.", "Some fields are missing or invalid. They are marked.", "Faltan campos o hay datos no válidos. Están marcados.", "Certains champs sont vides ou invalides. Ils sont signalés."),
  feito: t("O check-in desta reserva já tinha sido feito.", "Check-in for this booking was already completed.", "El check-in de esta reserva ya estaba hecho.", "L’enregistrement de cette réservation était déjà fait."),
  erro: t("Não foi possível enviar. Tente de novo dentro de momentos ou fale connosco.", "Could not send. Please try again shortly or contact us.", "No se pudo enviar. Inténtelo de nuevo o hable con nosotros.", "Envoi impossible. Réessayez dans un instant ou contactez-nous."),
};

const DOCS: Record<(typeof TIPOS_DOC)[number], Txt> = {
  Passaporte: t("Passaporte", "Passport", "Pasaporte", "Passeport"),
  "Bilhete de identidade / ID nacional": t("Cartão de cidadão / ID nacional", "National ID card", "DNI / documento nacional", "Carte d’identité"),
  "Autorização de residência": t("Autorização de residência", "Residence permit", "Permiso de residencia", "Titre de séjour"),
  Outro: t("Outro", "Other", "Otro", "Autre"),
};

type HospedeForm = HospedeCheckin & { ref?: number; docMascara?: string };

export type CheckinGuardado = { horaChegada: string; telefone: string; email: string; notas: string; hospedes: HospedeGuardado[] };

const vazio = (): HospedeForm => ({
  nome: "",
  apelido: "",
  nascimento: "",
  nacionalidade: "",
  residencia: "",
  localResidencia: "",
  tipoDoc: "Passaporte",
  numDoc: "",
  paisDoc: "",
});

export default function CheckinEstadia({
  token,
  hospedesIniciais,
  maxHospedes,
  horaSugerida,
  guardado,
}: {
  token: string;
  hospedesIniciais: number;
  maxHospedes: number;
  horaSugerida: string;
  /** Check-in já feito: o formulário abre preenchido para rever e guardar. */
  guardado?: CheckinGuardado | null;
}) {
  const { lingua: L } = useLingua();
  const router = useRouter();
  const [pendente, comecar] = useTransition();
  const n0 = Math.min(maxHospedes, Math.max(1, hospedesIniciais || 2));
  const [hospedes, setHospedes] = useState<HospedeForm[]>(() =>
    guardado?.hospedes.length ? guardado.hospedes.slice(0, maxHospedes) : Array.from({ length: n0 }, vazio),
  );
  const [geral, setGeral] = useState(() =>
    guardado
      ? { horaChegada: guardado.horaChegada, telefone: guardado.telefone, email: guardado.email, notas: guardado.notas, regras: true }
      : { horaChegada: horaSugerida, telefone: "", email: "", notas: "", regras: false },
  );
  const [ok, setOk] = useState(false);
  const [maus, setMaus] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState("");

  // A lista de países só se monta no navegador: os nomes e a ordem alfabética dependem da
  // versão do Intl, e diferir do servidor estragava a página (erro de hidratação).
  const [montado, setMontado] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só no navegador
    setMontado(true);
  }, []);
  const paises = useMemo(() => {
    if (!montado) return [];
    let nomes: Intl.DisplayNames | null = null;
    try {
      nomes = new Intl.DisplayNames([L], { type: "region" });
    } catch {}
    return CODIGOS_PAISES.map((c) => ({ c, n: nomes?.of(c) ?? c })).sort((a, b) => a.n.localeCompare(b.n, L));
  }, [L, montado]);

  const mudarN = (n: number) =>
    setHospedes((hs) => (n > hs.length ? [...hs, ...Array.from({ length: n - hs.length }, vazio)] : hs.slice(0, n)));
  const mudarH = (i: number, k: keyof HospedeCheckin, v: string) => {
    setOk(false);
    setHospedes((hs) => hs.map((h, j) => (j === i ? { ...h, [k]: v } : h)));
  };

  const campo =
    "mt-1.5 block w-full rounded-sm border border-xisto/25 bg-white px-3 py-2.5 text-base text-xisto aria-[invalid=true]:border-[#9a2b1f] aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-[#9a2b1f]";
  const rotulo = "block text-sm font-semibold";
  const inv = (k: string) => (maus.has(k) ? true : undefined);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setOk(false);
    comecar(async () => {
      const r = await (guardado ? guardarCheckin : enviarCheckin)(token, { ...geral, lingua: L, hospedes });
      if (r.ok) {
        setMaus(new Set());
        if (guardado) setOk(true);
        router.refresh();
        return;
      }
      if (r.faltam) {
        setMaus(new Set(r.faltam));
        setErro(X.faltam[L]);
        setTimeout(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(), 30);
      } else setErro(r.erro === "feito" ? X.feito[L] : r.erro === "terminou" ? X.terminou[L] : X.erro[L]);
      if (r.erro === "feito") router.refresh();
    });
  }

  const selPais = (i: number, k: "nacionalidade" | "residencia" | "paisDoc") => (
    <select value={hospedes[i][k]} onChange={(e) => mudarH(i, k, e.target.value)} aria-invalid={inv(`${k}${i}`)} className={campo}>
      <option value="">{X.escolher[L]}</option>
      {paises.map((p) => (
        <option key={p.c} value={p.c}>
          {p.n}
        </option>
      ))}
    </select>
  );

  return (
    <form onSubmit={enviar} noValidate className="grid gap-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <label className={rotulo}>
          {X.chegada[L]}
          <input type="time" value={geral.horaChegada} onChange={(e) => setGeral({ ...geral, horaChegada: e.target.value })} aria-invalid={inv("horaChegada")} className={campo} />
        </label>
        <label className={rotulo}>
          {X.telefone[L]}
          <input type="tel" inputMode="tel" autoComplete="tel" value={geral.telefone} onChange={(e) => setGeral({ ...geral, telefone: e.target.value })} aria-invalid={inv("telefone")} className={campo} />
        </label>
        <label className={rotulo}>
          {X.email[L]}
          <input type="email" autoComplete="email" value={geral.email} onChange={(e) => setGeral({ ...geral, email: e.target.value })} aria-invalid={inv("email")} className={campo} />
        </label>
        <label className={rotulo}>
          {X.quantos[L]}
          <select value={hospedes.length} onChange={(e) => mudarN(Number(e.target.value))} className={campo}>
            {Array.from({ length: maxHospedes }, (_, i) => i + 1).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      {hospedes.map((h, i) => (
        <fieldset key={i} className="grid gap-4 border-t border-xisto/15 pt-5 sm:grid-cols-2">
          <legend className="float-left mb-1 w-full font-display text-xl">
            {X.hospede[L]} {i + 1}
            {i === 0 && <span className="font-sans text-base text-cinza"> · {X.responsavel[L]}</span>}
          </legend>
          <label className={rotulo}>
            {X.nome[L]}
            <input value={h.nome} onChange={(e) => mudarH(i, "nome", e.target.value)} autoComplete={i === 0 ? "given-name" : "off"} aria-invalid={inv(`nome${i}`)} className={campo} />
          </label>
          <label className={rotulo}>
            {X.apelido[L]}
            <input value={h.apelido} onChange={(e) => mudarH(i, "apelido", e.target.value)} autoComplete={i === 0 ? "family-name" : "off"} aria-invalid={inv(`apelido${i}`)} className={campo} />
          </label>
          <label className={rotulo}>
            {X.nascimento[L]}
            <input type="date" value={h.nascimento} onChange={(e) => mudarH(i, "nascimento", e.target.value)} aria-invalid={inv(`nascimento${i}`)} className={campo} />
          </label>
          <label className={rotulo}>
            {X.nacionalidade[L]}
            {selPais(i, "nacionalidade")}
          </label>
          <label className={rotulo}>
            {X.residencia[L]}
            {selPais(i, "residencia")}
          </label>
          <label className={rotulo}>
            {X.cidade[L]}
            <input value={h.localResidencia} onChange={(e) => mudarH(i, "localResidencia", e.target.value)} className={campo} />
          </label>
          <label className={rotulo}>
            {X.tipoDoc[L]}
            <select value={h.tipoDoc} onChange={(e) => mudarH(i, "tipoDoc", e.target.value)} className={campo}>
              {TIPOS_DOC.map((d) => (
                <option key={d} value={d}>
                  {DOCS[d][L]}
                </option>
              ))}
            </select>
          </label>
          <label className={rotulo}>
            {X.numDoc[L]}
            <input
              value={h.numDoc}
              onChange={(e) => mudarH(i, "numDoc", e.target.value)}
              autoComplete="off"
              placeholder={h.docMascara ? `${h.docMascara} (${X.manter[L]})` : undefined}
              aria-invalid={inv(`numDoc${i}`)}
              className={campo}
            />
          </label>
          <label className={`${rotulo} sm:col-span-2`}>
            {X.paisDoc[L]}
            {selPais(i, "paisDoc")}
          </label>
        </fieldset>
      ))}

      <div className="grid gap-4 border-t border-xisto/15 pt-5">
        <label className={rotulo}>
          {X.notas[L]}
          <textarea rows={3} value={geral.notas} onChange={(e) => setGeral({ ...geral, notas: e.target.value })} className={campo} />
        </label>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={geral.regras}
            onChange={(e) => setGeral({ ...geral, regras: e.target.checked })}
            aria-invalid={inv("regras")}
            className="mt-1 h-5 w-5 accent-[#7d5f2a] aria-[invalid=true]:outline aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-[#9a2b1f]"
          />
          <span>
            <a href="#regras" className="underline underline-offset-4">
              {X.aceito[L]}
            </a>
          </span>
        </label>
        <p className="text-sm text-cinza">{X.privacidade[L]}</p>
        {ok && (
          <p role="status" className="font-semibold text-[#1f5f3b]">
            ✓ {X.guardado[L]}
          </p>
        )}
        {erro && (
          <p role="alert" className="font-semibold text-[#9a2b1f]">
            {erro}
          </p>
        )}
        <button type="submit" disabled={pendente} className="justify-self-start rounded-sm bg-preto px-6 py-3.5 font-semibold text-white hover:bg-xisto disabled:opacity-60">
          {pendente ? X.aEnviar[L] : guardado ? X.guardar[L] : X.enviar[L]}
        </button>
      </div>
    </form>
  );
}
