import Link from "next/link";

// Ecrã de Início da gestão: botões grandes, por grupos, com uma frase a dizer para que serve cada um,
// e uma ajuda curta para quem usa pela primeira vez.

type Botao = { href: string; icone: string; titulo: string; texto: string; aviso?: number };

function Grade({ titulo, botoes }: { titulo: string; botoes: Botao[] }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-cinza">{titulo}</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {botoes.map((b) => (
          <li key={b.href}>
            <Link
              href={b.href}
              className="relative flex h-full flex-col items-center rounded-2xl border border-black/5 bg-white p-4 text-center shadow-sm transition hover:border-ouro hover:shadow-md active:scale-[0.98]"
            >
              {!!b.aviso && (
                <span className="absolute right-2 top-2 min-w-6 rounded-full bg-[#e0115f] px-2 py-0.5 text-xs font-bold text-white">
                  {b.aviso}
                </span>
              )}
              <span className="text-4xl leading-none" aria-hidden="true">
                {b.icone}
              </span>
              <span className="mt-2 text-base font-semibold leading-tight">{b.titulo}</span>
              <span className="mt-1 text-xs leading-snug text-cinza">{b.texto}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Ajuda() {
  const passos: [string, React.ReactNode][] = [
    ["👀", <>Todos os dias, veja neste ecrã <b>quem chega, quem sai e quem está</b> em cada casa (mais abaixo, em “Hoje”).</>],
    ["🛏️", <>Chegou uma reserva? Toque em <b>Nova reserva</b>. As que chegam por email ou pelo site já aparecem lá, prontas a confirmar.</>],
    ["📅", <>Para ver as casas ocupadas ou <b>fechar datas</b>, use o <b>Calendário</b>.</>],
    ["💬", <>Para falar com os hóspedes, use <b>Mensagens</b>. Em <b>Check-ins</b> vê se já deram os dados.</>],
    ["🧾", <>Depois de o hóspede sair, abra <b>Faturar</b> e confirme os dados. A fatura é tratada a partir daí.</>],
    ["📷", <>Comprou alguma coisa para as casas? Tire uma foto à fatura em <b>Despesas</b>.</>],
    ["🏠", <>Perdeu-se? Toque em <b>← Início</b>, no topo, para voltar sempre a este ecrã.</>],
  ];
  return (
    <details className="group rounded-2xl border border-[#c9a24a] bg-[#fbf5e6] p-4 text-[#4a3a12]">
      <summary className="cursor-pointer list-none font-semibold">
        <span aria-hidden="true">❓ </span>Primeira vez aqui? Veja como funciona
        <span className="ml-1 text-sm font-normal underline group-open:hidden">(abrir)</span>
        <span className="ml-1 hidden text-sm font-normal underline group-open:inline">(fechar)</span>
      </summary>
      <ol className="mt-3 space-y-2 text-sm">
        {passos.map(([i, t], n) => (
          <li key={n} className="flex gap-3">
            <span aria-hidden="true" className="text-lg leading-5">
              {i}
            </span>
            <span>{t}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm">
        Cada botão tem por baixo uma frase a dizer para que serve. Nada se estraga por abrir uma página: só grava quando
        carregar em <b>Guardar</b>.
      </p>
    </details>
  );
}

export default function Botoes({ porRegistar, porFaturar }: { porRegistar: number; porFaturar: number }) {
  return (
    <div className="space-y-5">
      <Ajuda />
      <Grade
        titulo="Dia a dia"
        botoes={[
          { href: "/gestao/disponibilidade", icone: "📅", titulo: "Calendário", texto: "Quem está em cada casa, preços e fechar datas" },
          { href: "/gestao/reservas", icone: "🛏️", titulo: "Reservas", texto: "Todas as reservas, para ver ou mudar" },
          { href: "/gestao/reservas/nova", icone: "➕", titulo: "Nova reserva", texto: "Registar uma reserva (email, telefone, WhatsApp)", aviso: porRegistar },
          { href: "/gestao/mensagens", icone: "💬", titulo: "Mensagens", texto: "Falar com os hóspedes e responder a pedidos" },
          { href: "/gestao/checkins", icone: "🪪", titulo: "Check-ins", texto: "Dados dos hóspedes e página da estadia" },
          { href: "/gestao/pedidos", icone: "📨", titulo: "Pedidos do site", texto: "Pedidos de disponibilidade do justruby.pt" },
        ]}
      />
      <Grade
        titulo="Dinheiro"
        botoes={[
          { href: "/gestao/faturar", icone: "🧾", titulo: "Faturar", texto: "Confirmar as estadias que precisam de fatura", aviso: porFaturar },
          { href: "/gestao/despesas", icone: "📷", titulo: "Despesas", texto: "Guardar faturas de compras (foto ou PDF)" },
          { href: "/gestao/banco", icone: "🏦", titulo: "Banco", texto: "Entradas e saídas da conta da empresa" },
          { href: "/gestao/recebimentos", icone: "💶", titulo: "Recebimentos", texto: "Faturas emitidas e onde foi recebido" },
          { href: "/gestao/resumo", icone: "📊", titulo: "Resumo do ano", texto: "Quanto entrou e saiu este ano" },
          { href: "/gestao/deslocacoes", icone: "🚗", titulo: "Deslocações", texto: "Quilómetros e ajudas de custo" },
        ]}
      />
      <Grade
        titulo="Casas e site"
        botoes={[
          { href: "/gestao/precos", icone: "🏷️", titulo: "Preços", texto: "Preço por noite, épocas e limpeza" },
          { href: "/gestao/anuncios", icone: "🏡", titulo: "Anúncios", texto: "Cada casa: textos, fotos e se aparece no site" },
          { href: "/gestao/fotos", icone: "🖼️", titulo: "Fotos", texto: "Escolher e carregar as fotos das casas" },
          { href: "/gestao/alojamentos", icone: "🔑", titulo: "Wi-Fi e cofre", texto: "Wi-Fi do guia, código do cofre e textos da fatura" },
          { href: "/gestao/visitas", icone: "👥", titulo: "Visitas ao site", texto: "Quantas pessoas veem o site" },
          { href: "/gestao/calendario", icone: "🔗", titulo: "Ligação ao Airbnb e Booking", texto: "Bloqueios e links dos calendários" },
        ]}
      />
      <Grade
        titulo="Outros"
        botoes={[
          { href: "/gestao/importar", icone: "📥", titulo: "Importar e exportar", texto: "Extratos, Airbnb, Booking e Excel para o contabilista" },
          { href: "/gestao/conta", icone: "🔒", titulo: "Acesso", texto: "Impressão digital e palavra-passe" },
          { href: "/gestao/menu", icone: "📋", titulo: "Todas as páginas", texto: "Lista completa, com o que faz cada uma" },
          { href: "/", icone: "🌐", titulo: "Ver o site", texto: "Abrir o justruby.pt como os hóspedes o veem" },
        ]}
      />
    </div>
  );
}
