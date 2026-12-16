// Leitura da zona de leitura ótica (MRZ) de passaportes e cartões de identidade — as 2 ou 3
// linhas com "<<<" no fundo do documento (norma ICAO 9303). Recebe o texto do OCR e devolve só
// os campos que der para ler com confiança: o n.º do documento e a data de nascimento só contam
// se baterem certo com os dígitos de controlo impressos no próprio documento. O hóspede revê
// sempre tudo antes de continuar (os nomes na MRZ vêm sem acentos).

import type { HospedeCheckin, TipoDoc } from "./comum";

/** Códigos de 3 letras (ICAO) → código ISO de 2 letras usado no check-in. */
const ISO3: Record<string, string> = { AND:"AD",ARE:"AE",AFG:"AF",ATG:"AG",ALB:"AL",ARM:"AM",AGO:"AO",ARG:"AR",AUT:"AT",AUS:"AU",AZE:"AZ",BIH:"BA",BRB:"BB",BGD:"BD",BEL:"BE",BFA:"BF",BGR:"BG",BHR:"BH",BDI:"BI",BEN:"BJ",BRN:"BN",BOL:"BO",BRA:"BR",BHS:"BS",BTN:"BT",BWA:"BW",BLR:"BY",BLZ:"BZ",CAN:"CA",COD:"CD",CAF:"CF",COG:"CG",CHE:"CH",CIV:"CI",CHL:"CL",CMR:"CM",CHN:"CN",COL:"CO",CRI:"CR",CUB:"CU",CPV:"CV",CYP:"CY",CZE:"CZ",DEU:"DE",DJI:"DJ",DNK:"DK",DMA:"DM",DOM:"DO",DZA:"DZ",ECU:"EC",EST:"EE",EGY:"EG",ERI:"ER",ESP:"ES",ETH:"ET",FIN:"FI",FJI:"FJ",FSM:"FM",FRA:"FR",GAB:"GA",GBR:"GB",GRD:"GD",GEO:"GE",GHA:"GH",GMB:"GM",GIN:"GN",GNQ:"GQ",GRC:"GR",GTM:"GT",GNB:"GW",GUY:"GY",HND:"HN",HRV:"HR",HTI:"HT",HUN:"HU",IDN:"ID",IRL:"IE",ISR:"IL",IND:"IN",IRQ:"IQ",IRN:"IR",ISL:"IS",ITA:"IT",JAM:"JM",JOR:"JO",JPN:"JP",KEN:"KE",KGZ:"KG",KHM:"KH",KIR:"KI",COM:"KM",KNA:"KN",PRK:"KP",KOR:"KR",KWT:"KW",KAZ:"KZ",LAO:"LA",LBN:"LB",LCA:"LC",LIE:"LI",LKA:"LK",LBR:"LR",LSO:"LS",LTU:"LT",LUX:"LU",LVA:"LV",LBY:"LY",MAR:"MA",MCO:"MC",MDA:"MD",MNE:"ME",MDG:"MG",MHL:"MH",MKD:"MK",MLI:"ML",MMR:"MM",MNG:"MN",MRT:"MR",MLT:"MT",MUS:"MU",MDV:"MV",MWI:"MW",MEX:"MX",MYS:"MY",MOZ:"MZ",NAM:"NA",NER:"NE",NGA:"NG",NIC:"NI",NLD:"NL",NOR:"NO",NPL:"NP",NRU:"NR",NZL:"NZ",OMN:"OM",PAN:"PA",PER:"PE",PNG:"PG",PHL:"PH",PAK:"PK",POL:"PL",PSE:"PS",PRT:"PT",PLW:"PW",PRY:"PY",QAT:"QA",ROU:"RO",SRB:"RS",RUS:"RU",RWA:"RW",SAU:"SA",SLB:"SB",SYC:"SC",SDN:"SD",SWE:"SE",SGP:"SG",SVN:"SI",SVK:"SK",SLE:"SL",SMR:"SM",SEN:"SN",SOM:"SO",SUR:"SR",SSD:"SS",STP:"ST",SLV:"SV",SYR:"SY",SWZ:"SZ",TCD:"TD",TGO:"TG",THA:"TH",TJK:"TJ",TLS:"TL",TKM:"TM",TUN:"TN",TON:"TO",TUR:"TR",TTO:"TT",TUV:"TV",TWN:"TW",TZA:"TZ",UKR:"UA",UGA:"UG",USA:"US",URY:"UY",UZB:"UZ",VAT:"VA",VCT:"VC",VEN:"VE",VNM:"VN",VUT:"VU",WSM:"WS",YEM:"YE",ZAF:"ZA",ZMB:"ZM",ZWE:"ZW", D: "DE", RKS: "XK", GBD: "GB", GBN: "GB", GBO: "GB", GBP: "GB", GBS: "GB" };

export const paisIcao = (c: string) => ISO3[c.replace(/</g, "")] ?? "";

const valor = (ch: string) => (ch === "<" ? 0 : /[0-9]/.test(ch) ? Number(ch) : /[A-Z]/.test(ch) ? ch.charCodeAt(0) - 55 : -1);

/** Dígito de controlo ICAO (pesos 7, 3, 1). */
export function digitoControlo(s: string) {
  let soma = 0;
  for (let i = 0; i < s.length; i++) {
    const v = valor(s[i]);
    if (v < 0) return -1;
    soma += v * [7, 3, 1][i % 3];
  }
  return soma % 10;
}

const confere = (campo: string, digito: string) => digitoControlo(campo) === (digito === "<" ? 0 : Number(digito));

// Trocas típicas do OCR: em posições só de números ou só de letras dá para corrigir.
const paraNumeros = (s: string) => s.replace(/O|Q|D/g, "0").replace(/I|L/g, "1").replace(/Z/g, "2").replace(/S/g, "5").replace(/G/g, "6").replace(/B/g, "8");
const paraLetras = (s: string) => s.replace(/0/g, "O").replace(/1/g, "I").replace(/2/g, "Z").replace(/5/g, "S").replace(/8/g, "B");

/** AAMMDD → AAAA-MM-DD (nascimento: um ano à frente do atual é do século passado). */
function dataNascimento(aammdd: string, agora = new Date()) {
  if (!/^\d{6}$/.test(aammdd)) return "";
  const aa = Number(aammdd.slice(0, 2));
  const seculo = aa > agora.getUTCFullYear() % 100 ? 1900 : 2000;
  const iso = `${seculo + aa}-${aammdd.slice(2, 4)}-${aammdd.slice(4, 6)}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
}

/** Nomes da MRZ: APELIDO<<NOME<PROPRIO → { apelido, nome } com maiúscula inicial. */
function nomes(campo: string) {
  // o OCR lê às vezes os "<" de enchimento como "K": corta as sequências longas no fim
  const limpo = campo.replace(/[K<]{3,}$/, "").replace(/<+$/, "");
  const [ap, ...resto] = limpo.split("<<");
  const bonito = (s: string) =>
    s
      .replace(/<+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
  return { apelido: bonito(ap ?? ""), nome: bonito(resto.join(" ")) };
}

function tipoDoc(codigo: string): TipoDoc {
  if (codigo.startsWith("P")) return "Passaporte";
  if (/^(IR|AR|CR|RP|RT)/.test(codigo)) return "Autorização de residência";
  return "Bilhete de identidade / ID nacional";
}

/** N.º do documento (com o caso dos números longos que continuam no campo opcional). */
function numeroDoc(campo: string, digito: string, opcional: string) {
  if (digito === "<" && /\S/.test(opcional.replace(/</g, ""))) {
    // TD1: o número continua no campo opcional; o último carácter antes do "<" é o controlo
    const cont = opcional.split("<")[0];
    const num = campo + cont.slice(0, -1);
    return confere(num, cont.slice(-1)) ? num : "";
  }
  return confere(campo, digito) ? campo.replace(/<+$/, "") : "";
}

export type LeituraMrz = Partial<Pick<HospedeCheckin, "nome" | "apelido" | "nascimento" | "nacionalidade" | "tipoDoc" | "numDoc" | "paisDoc">>;

/** Procura uma MRZ no texto do OCR e lê-a. Devolve null se não encontrar nada de confiança. */
export function lerMrz(texto: string): LeituraMrz | null {
  const linhas = texto
    .toUpperCase()
    .replace(/[«‹(\[{]/g, "<")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, "").replace(/[^A-Z0-9<]/g, ""))
    .filter((l) => l.length >= 28 && l.includes("<"));

  const ajustar = (l: string, n: number) => (l.length >= n ? l.slice(0, n) : l.padEnd(n, "<"));
  const perto = (l: string, n: number) => Math.abs(l.length - n) <= 3;

  // Passaporte (TD3): 2 linhas de 44
  for (let i = linhas.length - 2; i >= 0; i--) {
    if (!perto(linhas[i], 44) || !perto(linhas[i + 1], 44) || !/^P/.test(linhas[i])) continue;
    const l1 = ajustar(linhas[i], 44);
    const l2 = ajustar(linhas[i + 1], 44);
    return montar({
      codigo: l1.slice(0, 2),
      emissor: paraLetras(l1.slice(2, 5)),
      nomes: l1.slice(5),
      doc: l2.slice(0, 9),
      docC: paraNumeros(l2[9]),
      opcional: "",
      nac: paraLetras(l2.slice(10, 13)),
      nasc: paraNumeros(l2.slice(13, 19)),
      nascC: paraNumeros(l2[19]),
    });
  }
  // Cartão de identidade (TD1): 3 linhas de 30
  for (let i = linhas.length - 3; i >= 0; i--) {
    if (!perto(linhas[i], 30) || !perto(linhas[i + 1], 30) || !perto(linhas[i + 2], 30) || !/^[ACI]/.test(linhas[i])) continue;
    const l1 = ajustar(linhas[i], 30);
    const l2 = ajustar(linhas[i + 1], 30);
    const l3 = ajustar(linhas[i + 2], 30);
    return montar({
      codigo: l1.slice(0, 2),
      emissor: paraLetras(l1.slice(2, 5)),
      nomes: l3,
      doc: l1.slice(5, 14),
      docC: l1[14] === "<" ? "<" : paraNumeros(l1[14]),
      opcional: l1.slice(15),
      nac: paraLetras(l2.slice(15, 18)),
      nasc: paraNumeros(l2.slice(0, 6)),
      nascC: paraNumeros(l2[6]),
    });
  }
  // Documentos antigos (TD2): 2 linhas de 36
  for (let i = linhas.length - 2; i >= 0; i--) {
    if (!perto(linhas[i], 36) || !perto(linhas[i + 1], 36) || !/^[ACIP]/.test(linhas[i])) continue;
    const l1 = ajustar(linhas[i], 36);
    const l2 = ajustar(linhas[i + 1], 36);
    return montar({
      codigo: l1.slice(0, 2),
      emissor: paraLetras(l1.slice(2, 5)),
      nomes: l1.slice(5),
      doc: l2.slice(0, 9),
      docC: paraNumeros(l2[9]),
      opcional: "",
      nac: paraLetras(l2.slice(10, 13)),
      nasc: paraNumeros(l2.slice(13, 19)),
      nascC: paraNumeros(l2[19]),
    });
  }
  return null;
}

function montar(m: { codigo: string; emissor: string; nomes: string; doc: string; docC: string; opcional: string; nac: string; nasc: string; nascC: string }): LeituraMrz | null {
  const r: LeituraMrz = { tipoDoc: tipoDoc(m.codigo) };
  const n = nomes(m.nomes);
  if (n.apelido) r.apelido = n.apelido;
  if (n.nome) r.nome = n.nome;
  const num = numeroDoc(m.doc, m.docC, m.opcional);
  if (num) r.numDoc = num;
  if (confere(m.nasc, m.nascC)) {
    const d = dataNascimento(m.nasc);
    if (d) r.nascimento = d;
  }
  const emissor = paisIcao(m.emissor);
  const nac = paisIcao(m.nac);
  if (emissor) r.paisDoc = emissor;
  if (nac) r.nacionalidade = nac;
  // sem n.º do documento nem data de nascimento confirmados, a leitura não é de confiança
  return r.numDoc || r.nascimento ? r : null;
}
