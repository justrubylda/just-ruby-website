// Menu da área de gestão: grupos (linha de cima) e páginas de cada grupo (linha de baixo).
// Usado pelo menu (Nav) e pelos atalhos do Painel.

export type PaginaMenu = { href: string; label: string; descricao: string };
export type GrupoMenu = { id: string; label: string; paginas: PaginaMenu[] };

export const MENU: GrupoMenu[] = [
  {
    id: "painel",
    label: "Hoje",
    paginas: [{ href: "/gestao", label: "Hoje e números do ano", descricao: "Quem chega e sai hoje, próximas reservas e números do ano." }],
  },
  {
    id: "calendario",
    label: "Calendário",
    paginas: [
      { href: "/gestao/disponibilidade", label: "Todas as casas", descricao: "Hóspedes, contactos, notas, preços e bloqueios (ano, mês, semana, dia)." },
      { href: "/gestao/calendarios", label: "Por casa", descricao: "Uma casa de cada vez, como na app do Airbnb." },
      { href: "/gestao/calendario", label: "Bloqueios e iCal", descricao: "Lista de bloqueios e links para o Airbnb e o Booking." },
      { href: "/gestao/precos", label: "Preços e épocas", descricao: "Preço base, épocas, limpeza e comissões." },
    ],
  },
  {
    id: "anuncios",
    label: "Anúncios",
    paginas: [
      { href: "/gestao/anuncios", label: "Anúncios", descricao: "Cada casa como um anúncio: publicado ou não, fotos, preços, textos." },
      { href: "/gestao/fotos", label: "Fotos", descricao: "Fotos das casas no site." },
      { href: "/gestao/alojamentos", label: "Dados das casas", descricao: "Online/offline no site, textos da fatura, Wi-Fi do guia e cofre." },
      { href: "/gestao/visitas", label: "Visitas ao site", descricao: "Quem visita o site e o que vê." },
    ],
  },
  {
    id: "mensagens",
    label: "Mensagens",
    paginas: [
      { href: "/gestao/mensagens", label: "Mensagens", descricao: "Hóspedes e pedidos numa só lista, com WhatsApp e email." },
      { href: "/gestao/pedidos", label: "Pedidos do site", descricao: "Pedidos de disponibilidade do justruby.pt." },
      { href: "/gestao/checkins", label: "Check-ins", descricao: "Página da estadia, check-in online e SIBA." },
    ],
  },
  {
    id: "reservas",
    label: "Reservas",
    paginas: [{ href: "/gestao/reservas", label: "Reservas", descricao: "Lista, nova reserva e reservas por registar." }],
  },
  {
    id: "faturacao",
    label: "Faturação",
    paginas: [
      { href: "/gestao/faturar", label: "Por faturar", descricao: "Confirmar estadias para o CentralGest." },
      { href: "/gestao/recebimentos", label: "Recebimentos", descricao: "Faturas emitidas e onde foram recebidas." },
    ],
  },
  {
    id: "contas",
    label: "Contas",
    paginas: [
      { href: "/gestao/despesas", label: "Despesas", descricao: "Faturas de despesa e importação do e-Fatura." },
      { href: "/gestao/banco", label: "Banco", descricao: "Movimentos do banco e ligação às faturas." },
      { href: "/gestao/deslocacoes", label: "Deslocações", descricao: "Km e ajudas de custo dos sócios-gerentes." },
      { href: "/gestao/resumo", label: "Resumo do ano", descricao: "Entradas, saídas e despesas do ano." },
      { href: "/gestao/importar", label: "Importar e exportar", descricao: "Extrato do banco, e-Fatura, Airbnb, Booking, deslocações e Excel para o contabilista." },
    ],
  },
  {
    id: "definicoes",
    label: "Definições",
    paginas: [{ href: "/gestao/conta", label: "Acesso", descricao: "Impressão digital e palavra-passe." }],
  },
];

/** Separadores no cabeçalho (como no Airbnb). As Definições ficam só no Menu. */
export const SEPARADORES = MENU.filter((g) => g.id !== "definicoes");

export function paginaAtiva(href: string, caminho: string) {
  return href === "/gestao" ? caminho === "/gestao" : caminho === href || caminho.startsWith(href + "/");
}

export function grupoAtivo(caminho: string) {
  return MENU.find((g) => g.paginas.some((p) => paginaAtiva(p.href, caminho)));
}
