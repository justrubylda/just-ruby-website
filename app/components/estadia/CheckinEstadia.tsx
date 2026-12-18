"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Lingua } from "../../guias";
import { CODIGOS_PAISES } from "../../paises";
import { useLingua } from "../guia/Lingua";
import { TIPOS_DOC, faltasHospede, type HospedeCheckin, type HospedeGuardado } from "./comum";
import Assinatura from "./Assinatura";
import { enviarCheckin, guardarCheckin, guardarRascunho, lerDocumentoAcao } from "@/app/(hospedes)/estadia/acoes";
import CampoData from "../CampoData";

// Check-in online da página da estadia: os dados de cada hóspede ficam gravados na
// reserva (base de dados), para o registo obrigatório e os boletins SIBA.
// Um hóspede de cada vez (separadores 1, 2, 3…), com "Digitalizar documento" (lê a zona
// <<< do passaporte/cartão) e, no fim, chegada, contacto, regras e assinatura.
// "Partilhar com os outros hóspedes" grava o que já está preenchido (rascunho) e envia o link,
// para cada um completar os seus dados no telemóvel dele.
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
  soNomePT: t(
    "Hóspede português: basta o nome e o apelido. Os outros dados são opcionais (só os estrangeiros são comunicados às autoridades).",
    "Portuguese guest: first and last name are enough. The other details are optional (only foreign guests are reported to the authorities).",
    "Huésped portugués: basta el nombre y el apellido. Los demás datos son opcionales (solo se comunican a las autoridades los extranjeros).",
    "Voyageur portugais : le prénom et le nom suffisent. Les autres informations sont facultatives (seuls les étrangers sont déclarés aux autorités).",
  ),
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
  concluidos: t("de", "of", "de", "sur"),
  concluidosFim: t("hóspedes com os dados completos", "guests completed", "huéspedes completados", "voyageurs complétés"),
  quantosCurto: t("Quantos hóspedes?", "How many guests?", "¿Cuántos huéspedes?", "Combien de voyageurs ?"),
  final: t("Assinar", "Sign", "Firmar", "Signer"),
  semDados: t("Não tem os dados de todos à mão?", "Don’t have everyone’s details to hand?", "¿No tiene los datos de todos a mano?", "Vous n’avez pas les informations de tout le monde ?"),
  partilhar: t("Partilhar com os outros hóspedes", "Share with the other guests", "Compartir con los otros huéspedes", "Partager avec les autres voyageurs"),
  partilharTexto: t(
    "Check-in online da nossa estadia: preenche aqui os teus dados (demora 2 minutos).",
    "Online check-in for our stay: please fill in your details here (takes 2 minutes).",
    "Check-in online de nuestra estancia: rellena aquí tus datos (son 2 minutos).",
    "Enregistrement en ligne de notre séjour : remplis ici tes informations (2 minutes).",
  ),
  partilhado: t(
    "Guardado. Quem abrir o link vê o que já está preenchido e completa o resto.",
    "Saved. Whoever opens the link sees what is already filled in and completes the rest.",
    "Guardado. Quien abra el enlace verá lo que ya está rellenado y completará el resto.",
    "Enregistré. Qui ouvre le lien voit ce qui est déjà rempli et complète le reste.",
  ),
  copiado: t("Link copiado.", "Link copied.", "Enlace copiado.", "Lien copié."),
  guardarMaisTarde: t("Guardar e continuar mais tarde", "Save and continue later", "Guardar y seguir más tarde", "Enregistrer et continuer plus tard"),
  guardadoMaisTarde: t("Guardado. Pode voltar a este link quando quiser.", "Saved. You can come back to this link any time.", "Guardado. Puede volver a este enlace cuando quiera.", "Enregistré. Vous pouvez revenir à ce lien quand vous voulez."),
  scanTitulo: t("Digitalizar documento", "Scan your ID", "Escanear documento", "Scanner la pièce d’identité"),
  scanTexto: t(
    "Tire uma foto à página do passaporte ou ao verso do cartão com as linhas <<< e os dados preenchem-se sozinhos. A foto não fica guardada. Também pode preencher à mão.",
    "Take a photo of the passport page or the back of the ID card with the <<< lines and the details fill in by themselves. The photo is not stored. You can also fill in by hand.",
    "Haga una foto de la página del pasaporte o del reverso del documento con las líneas <<< y los datos se rellenan solos. La foto no se guarda. También puede rellenarlo a mano.",
    "Prenez en photo la page du passeport ou le verso de la carte avec les lignes <<< et les informations se remplissent toutes seules. La photo n’est pas conservée. Vous pouvez aussi remplir à la main.",
  ),
  aLer: t("A ler o documento…", "Reading the document…", "Leyendo el documento…", "Lecture du document…"),
  lido: t(
    "Dados lidos do documento. Confirme-os (os nomes vêm sem acentos) e complete o que faltar.",
    "Details read from the document. Please check them and complete anything missing.",
    "Datos leídos del documento. Revíselos (los nombres vienen sin tildes) y complete lo que falte.",
    "Informations lues sur le document. Vérifiez-les (les noms sont sans accents) et complétez le reste.",
  ),
  ilegivel: t(
    "Não foi possível ler o documento. Tente outra foto, direita, com boa luz e com as linhas <<< bem visíveis, ou preencha à mão.",
    "Could not read the document. Try another photo, straight, in good light and with the <<< lines clearly visible, or fill in by hand.",
    "No se pudo leer el documento. Pruebe otra foto, recta, con buena luz y las líneas <<< bien visibles, o rellénelo a mano.",
    "Lecture impossible. Essayez une autre photo, droite, bien éclairée et avec les lignes <<< bien visibles, ou remplissez à la main.",
  ),
  muitas: t("Demasiadas tentativas. Preencha à mão ou tente daqui a 15 minutos.", "Too many attempts. Please fill in by hand or try again in 15 minutes.", "Demasiados intentos. Rellénelo a mano o inténtelo en 15 minutos.", "Trop de tentatives. Remplissez à la main ou réessayez dans 15 minutes."),
  anterior: t("Anterior", "Back", "Anterior", "Précédent"),
  seguinte: t("Seguinte", "Next", "Siguiente", "Suivant"),
  faltamHospede: t("Faltam dados deste hóspede. Estão assinalados.", "Some details are missing for this guest. They are marked.", "Faltan datos de este huésped. Están marcados.", "Il manque des informations pour ce voyageur. Elles sont signalées."),
  chegadaContacto: t("Chegada e contacto", "Arrival and contact", "Llegada y contacto", "Arrivée et contact"),
  assinatura: t("Assinatura do responsável", "Lead guest’s signature", "Firma del responsable", "Signature du responsable"),
  assinaturaTexto: t("Assine com o dedo ou com o rato para confirmar os dados.", "Sign with your finger or mouse to confirm the details.", "Firme con el dedo o el ratón para confirmar los datos.", "Signez avec le doigt ou la souris pour confirmer les informations."),
  assinaturaGuardada: t("Assinatura já guardada. Só precisa de assinar de novo se quiser mudá-la.", "Signature already saved. Only sign again if you want to change it.", "Firma ya guardada. Solo firme de nuevo si quiere cambiarla.", "Signature déjà enregistrée. Ne signez à nouveau que pour la modifier."),
  limpar: t("Limpar assinatura", "Clear signature", "Borrar firma", "Effacer la signature"),
  quadro: t("Quadro para assinar", "Signature pad", "Recuadro para firmar", "Zone de signature"),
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

const completo = (h: HospedeForm) => faltasHospede(h, !!h.docMascara).length === 0;

/** Reduz a foto do documento antes de a enviar (as fotos do telemóvel têm vários MB). */
async function reduzirFoto(f: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(f);
    const escala = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.9));
    return b ?? f;
  } catch {
    return f;
  }
}

function IconePessoa({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={`h-4 w-4 ${className}`} fill="currentColor">
      <circle cx="10" cy="6" r="3.5" />
      <path d="M3 17c0-3.6 3.1-6 7-6s7 2.4 7 6z" />
    </svg>
  );
}

export default function CheckinEstadia({
  token,
  hospedesIniciais,
  maxHospedes,
  horaSugerida,
  guardado,
  rascunho,
  temAssinatura = false,
}: {
  token: string;
  hospedesIniciais: number;
  maxHospedes: number;
  horaSugerida: string;
  /** Check-in já feito: o formulário abre preenchido para rever e guardar. */
  guardado?: CheckinGuardado | null;
  /** Check-in a meio, gravado por outro hóspede da reserva. */
  rascunho?: CheckinGuardado | null;
  /** O check-in feito já tem assinatura (na correção não é preciso assinar de novo). */
  temAssinatura?: boolean;
}) {
  const { lingua: L } = useLingua();
  const router = useRouter();
  const [pendente, comecar] = useTransition();
  const base = guardado ?? rascunho ?? null;
  const n0 = Math.min(maxHospedes, Math.max(1, hospedesIniciais || 2));
  const [hospedes, setHospedes] = useState<HospedeForm[]>(() =>
    base?.hospedes.length ? base.hospedes.slice(0, maxHospedes) : Array.from({ length: n0 }, vazio),
  );
  const [geral, setGeral] = useState(() =>
    base
      ? { horaChegada: base.horaChegada || horaSugerida, telefone: base.telefone, email: base.email, notas: base.notas, regras: !!guardado }
      : { horaChegada: horaSugerida, telefone: "", email: "", notas: "", regras: false },
  );
  const [assinatura, setAssinatura] = useState("");
  // passo = índice do hóspede; hospedes.length = passo final (chegada, regras e assinatura)
  const [passo, setPasso] = useState(0);
  const [ok, setOk] = useState(false);
  const [aviso, setAviso] = useState("");
  const [maus, setMaus] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState("");
  const [scan, setScan] = useState<{ estado: "" | "a-ler" | "lido" | "erro"; msg?: string }>({ estado: "" });
  const [aPartilhar, setAPartilhar] = useState(false);
  const foto = useRef<HTMLInputElement>(null);
  const topo = useRef<HTMLDivElement>(null);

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

  const n = hospedes.length;
  const final = passo >= n;
  const feitos = hospedes.filter(completo).length;

  const irPara = (p: number) => {
    setPasso(p);
    setScan({ estado: "" });
    setErro("");
    topo.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const mudarN = (k: number) => {
    setHospedes((hs) => (k > hs.length ? [...hs, ...Array.from({ length: k - hs.length }, vazio)] : hs.slice(0, k)));
    if (passo >= k && passo < n) setPasso(k - 1);
    if (passo >= n) setPasso(k);
  };
  const mudarH = (i: number, k: keyof HospedeCheckin, v: string) => {
    setOk(false);
    setAviso("");
    setMaus((m) => {
      if (!m.has(`${k}${i}`)) return m;
      const c = new Set(m);
      c.delete(`${k}${i}`);
      return c;
    });
    setHospedes((hs) => hs.map((h, j) => (j === i ? { ...h, [k]: v } : h)));
  };

  const campo =
    "mt-1.5 block w-full rounded-sm border border-xisto/25 bg-white px-3 py-2.5 text-base text-xisto aria-[invalid=true]:border-[#9a2b1f] aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-[#9a2b1f]";
  const rotulo = "block text-sm font-semibold";
  const inv = (k: string) => (maus.has(k) ? true : undefined);
  const focarErro = () => setTimeout(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(), 60);

  /** Passa ao seguinte só com os dados deste hóspede completos (como no envio final). */
  function seguinte() {
    const h = hospedes[passo];
    const f = faltasHospede(h, !!h.docMascara);
    if (f.length) {
      setMaus(new Set(f.map((k) => `${k}${passo}`)));
      setErro(X.faltamHospede[L]);
      focarErro();
      return;
    }
    setMaus(new Set());
    // salta para o próximo hóspede por completar (ou para o fim)
    const prox = hospedes.findIndex((x, j) => j > passo && !completo(x));
    irPara(prox >= 0 ? prox : n);
  }

  async function lerFoto(f: File | undefined) {
    if (!f) return;
    const i = passo;
    setScan({ estado: "a-ler" });
    try {
      const fd = new FormData();
      fd.append("foto", await reduzirFoto(f), "documento.jpg");
      const r = await lerDocumentoAcao(token, fd);
      if (!r.ok) {
        setScan({ estado: "erro", msg: r.erro === "bloqueado" ? X.muitas[L] : X.ilegivel[L] });
        return;
      }
      setHospedes((hs) =>
        hs.map((h, j) => {
          if (j !== i) return h;
          const novo: HospedeForm = { ...h };
          for (const [k, v] of Object.entries(r.dados)) if (v) (novo as Record<string, unknown>)[k] = v;
          // passaporte do próprio país: a residência costuma ser a mesma (o hóspede pode mudar)
          if (!novo.residencia && novo.nacionalidade) novo.residencia = novo.nacionalidade;
          if (r.dados.numDoc) novo.docMascara = undefined;
          return novo;
        }),
      );
      setMaus(new Set());
      setScan({ estado: "lido" });
    } catch {
      setScan({ estado: "erro", msg: X.ilegivel[L] });
    } finally {
      if (foto.current) foto.current.value = "";
    }
  }

  const dados = () => ({ ...geral, lingua: L, hospedes, assinatura });

  /** Grava o rascunho e abre a partilha do telemóvel (ou copia o link). */
  function partilhar(soGuardar = false) {
    setErro("");
    setAviso("");
    setAPartilhar(true);
    comecar(async () => {
      try {
        const r = await guardarRascunho(token, dados());
        if (!r.ok) {
          setErro(r.erro === "feito" ? X.feito[L] : r.erro === "terminou" ? X.terminou[L] : X.erro[L]);
          if (r.erro === "feito") router.refresh();
          return;
        }
        if (soGuardar) {
          setAviso(X.guardadoMaisTarde[L]);
          return;
        }
        const url = window.location.href.split("#")[0];
        const texto = X.partilharTexto[L];
        if (navigator.share) {
          try {
            await navigator.share({ title: document.title, text: texto, url });
            setAviso(X.partilhado[L]);
          } catch {
            // o hóspede fechou a janela de partilha: o rascunho fica gravado na mesma
            setAviso(X.partilhado[L]);
          }
          return;
        }
        try {
          await navigator.clipboard.writeText(`${texto} ${url}`);
          setAviso(`${X.copiado[L]} ${X.partilhado[L]}`);
        } catch {
          window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`, "_blank", "noopener");
          setAviso(X.partilhado[L]);
        }
      } finally {
        setAPartilhar(false);
      }
    });
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setOk(false);
    setAviso("");
    // hóspedes por completar: volta ao primeiro, com os campos assinalados
    const i = hospedes.findIndex((h) => !completo(h));
    if (i >= 0) {
      const h = hospedes[i];
      setMaus(new Set(faltasHospede(h, !!h.docMascara).map((k) => `${k}${i}`)));
      setErro(X.faltamHospede[L]);
      irPara(i);
      focarErro();
      return;
    }
    comecar(async () => {
      const r = await (guardado ? guardarCheckin : enviarCheckin)(token, dados());
      if (r.ok) {
        setMaus(new Set());
        setAssinatura("");
        if (guardado) setOk(true);
        router.refresh();
        return;
      }
      if (r.faltam) {
        setMaus(new Set(r.faltam));
        setErro(X.faltam[L]);
        const hosp = r.faltam.map((k) => /(\d+)$/.exec(k)).find((m) => m && !/^horaChegada|telefone|email|regras|assinatura/.test(m.input));
        if (hosp) irPara(Number(hosp[1]));
        focarErro();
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

  const i = Math.min(passo, n - 1);
  const h = hospedes[i];

  return (
    <form onSubmit={enviar} noValidate className="grid gap-6">
      {/* Progresso e separadores, um por hóspede */}
      <div ref={topo} className="scroll-mt-24 rounded-sm border border-xisto/15 bg-white p-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ouro-escuro">
          {feitos} {X.concluidos[L]} {n} {X.concluidosFim[L]}
        </p>
        <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-pedra" aria-hidden="true">
          <div className="h-full bg-ouro transition-all" style={{ width: `${(feitos / n) * 100}%` }} />
        </div>
        <label className="mt-4 inline-flex items-center gap-2 text-sm">
          {X.quantosCurto[L]}
          <select value={n} onChange={(e) => mudarN(Number(e.target.value))} className="rounded-sm border border-xisto/25 bg-white px-2 py-1 text-base">
            {Array.from({ length: maxHospedes }, (_, k) => k + 1).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <div role="tablist" aria-label={X.hospede[L]} className="mt-4 flex flex-wrap justify-center gap-1">
          {hospedes.map((x, j) => {
            const ativo = !final && j === passo;
            const temErro = [...maus].some((k) => k.endsWith(String(j)) && /\D\d+$/.test(k) && Number(/(\d+)$/.exec(k)![1]) === j);
            return (
              <button
                key={j}
                type="button"
                role="tab"
                aria-selected={ativo}
                aria-label={`${X.hospede[L]} ${j + 1}`}
                onClick={() => irPara(j)}
                className={`flex min-w-12 items-center justify-center gap-1 border-b-2 px-3 py-2 font-semibold ${
                  ativo ? "border-ouro text-xisto" : "border-transparent text-cinza hover:text-xisto"
                } ${temErro ? "text-[#9a2b1f]" : ""}`}
              >
                {completo(x) ? <span className="text-[#1f7a4a]">✓</span> : <IconePessoa className="text-ouro" />}
                {j + 1}
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={final}
            onClick={() => irPara(n)}
            className={`flex items-center gap-1 border-b-2 px-3 py-2 font-semibold ${final ? "border-ouro text-xisto" : "border-transparent text-cinza hover:text-xisto"}`}
          >
            ✍ {X.final[L]}
          </button>
        </div>
        {!guardado && n > 1 && (
          <div className="mt-4 border-t border-xisto/10 pt-4">
            <p className="text-sm text-cinza">{X.semDados[L]}</p>
            <button
              type="button"
              onClick={() => partilhar()}
              disabled={pendente}
              className="mt-2 rounded-full bg-ouro px-5 py-2 text-sm font-semibold text-preto hover:bg-ouro-claro disabled:opacity-60"
            >
              {aPartilhar ? X.aEnviar[L] : X.partilhar[L]}
            </button>
          </div>
        )}
        {aviso && (
          <p role="status" className="mt-3 text-sm font-semibold text-[#1f5f3b]">
            ✓ {aviso}
          </p>
        )}
      </div>

      {!final && h && (
        <fieldset key={i} className="grid gap-4 sm:grid-cols-2">
          <legend className="float-left mb-1 w-full font-display text-2xl">
            {X.hospede[L]} {i + 1}
            {i === 0 && <span className="font-sans text-base text-cinza"> · {X.responsavel[L]}</span>}
          </legend>

          {/* Digitalizar documento */}
          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={() => foto.current?.click()}
              disabled={scan.estado === "a-ler"}
              className="flex w-full items-center gap-4 rounded-sm border border-xisto/15 bg-pedra/50 p-4 text-left hover:border-ouro disabled:opacity-70"
            >
              <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-preto text-ouro-claro">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
                  <rect x="7" y="8" width="10" height="8" rx="1" />
                </svg>
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{scan.estado === "a-ler" ? X.aLer[L] : X.scanTitulo[L]}</span>
                <span className="mt-0.5 block text-sm text-cinza">{X.scanTexto[L]}</span>
              </span>
              <span aria-hidden="true" className="text-2xl text-cinza">
                ›
              </span>
            </button>
            <input ref={foto} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => lerFoto(e.target.files?.[0])} />
            {scan.estado === "lido" && (
              <p role="status" className="mt-2 text-sm font-semibold text-[#1f5f3b]">
                ✓ {X.lido[L]}
              </p>
            )}
            {scan.estado === "erro" && (
              <p role="alert" className="mt-2 text-sm font-semibold text-[#9a2b1f]">
                {scan.msg}
              </p>
            )}
          </div>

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
            <CampoData value={h.nascimento} onChange={(x) => mudarH(i, "nascimento", x)} aria-invalid={inv(`nascimento${i}`)} className={campo} />
          </label>
          <label className={rotulo}>
            {X.nacionalidade[L]}
            {selPais(i, "nacionalidade")}
          </label>
          {h.nacionalidade === "PT" && <p className="text-sm text-cinza sm:col-span-2">{X.soNomePT[L]}</p>}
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

          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            {erro && (
              <p role="alert" className="w-full font-semibold text-[#9a2b1f]">
                {erro}
              </p>
            )}
            {i > 0 && (
              <button type="button" onClick={() => irPara(i - 1)} className="rounded-sm border border-xisto/30 px-5 py-3 font-semibold hover:border-xisto">
                {X.anterior[L]}
              </button>
            )}
            <button type="button" onClick={seguinte} className="rounded-sm bg-preto px-6 py-3 font-semibold text-white hover:bg-xisto">
              {X.seguinte[L]} →
            </button>
            {!guardado && (
              <button type="button" onClick={() => partilhar(true)} disabled={pendente} className="text-sm font-semibold text-ouro-escuro underline underline-offset-4 disabled:opacity-60">
                {X.guardarMaisTarde[L]}
              </button>
            )}
          </div>
        </fieldset>
      )}

      {final && (
        <div className="grid gap-6">
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="float-left mb-1 w-full font-display text-2xl">{X.chegadaContacto[L]}</legend>
            <label className={rotulo}>
              {X.chegada[L]}
              <input type="time" value={geral.horaChegada} onChange={(e) => setGeral({ ...geral, horaChegada: e.target.value })} aria-invalid={inv("horaChegada")} className={campo} />
            </label>
            <label className={rotulo}>
              {X.telefone[L]}
              <input type="tel" inputMode="tel" autoComplete="tel" value={geral.telefone} onChange={(e) => setGeral({ ...geral, telefone: e.target.value })} aria-invalid={inv("telefone")} className={campo} />
            </label>
            <label className={`${rotulo} sm:col-span-2`}>
              {X.email[L]}
              <input type="email" autoComplete="email" value={geral.email} onChange={(e) => setGeral({ ...geral, email: e.target.value })} aria-invalid={inv("email")} className={campo} />
            </label>
            <label className={`${rotulo} sm:col-span-2`}>
              {X.notas[L]}
              <textarea rows={3} value={geral.notas} onChange={(e) => setGeral({ ...geral, notas: e.target.value })} className={campo} />
            </label>
          </fieldset>

          <div className="grid gap-3">
            <h3 className="font-display text-2xl">{X.assinatura[L]}</h3>
            <p className="text-sm text-cinza">{guardado && temAssinatura ? X.assinaturaGuardada[L] : X.assinaturaTexto[L]}</p>
            <Assinatura
              valor={assinatura}
              onChange={(v) => {
                setAssinatura(v);
                setMaus((m) => {
                  const c = new Set(m);
                  c.delete("assinatura");
                  return c;
                });
              }}
              rotuloLimpar={X.limpar[L]}
              rotuloQuadro={X.quadro[L]}
              invalido={maus.has("assinatura")}
            />
          </div>

          <div className="grid gap-4 border-t border-xisto/15 pt-5">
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
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => irPara(n - 1)} className="rounded-sm border border-xisto/30 px-5 py-3.5 font-semibold hover:border-xisto">
                {X.anterior[L]}
              </button>
              <button type="submit" disabled={pendente} className="rounded-sm bg-preto px-6 py-3.5 font-semibold text-white hover:bg-xisto disabled:opacity-60">
                {pendente && !aPartilhar ? X.aEnviar[L] : guardado ? X.guardar[L] : X.enviar[L]}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
