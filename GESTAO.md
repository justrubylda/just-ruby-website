# Área de gestão (/gestao)

Reservas e faturação da JUST RUBY LDA dentro do site: painel, reservas, por faturar,
pedidos do site, importação (Excel, Airbnb, Booking) e leitura automática dos calendários.

**Os dados nunca ficam no código** (o repositório é público): ficam numa base de dados
Neon ligada pela Vercel. Também os textos das faturas (moradas, nº de registo AL) ficam
na base de dados e editam-se em /gestao/alojamentos.

## Configuração na Vercel (uma vez)

1. **Base de dados** — Projeto → Storage → Create Database → Neon (plano gratuito,
   região Frankfurt) → ligar ao projeto em Production e Preview. Cria a variável
   `DATABASE_URL` sozinha.
2. **Palavra-passe** — Settings → Environment Variables → `GESTAO_PALAVRA_PASSE`
   (Production e Preview).
3. **Calendários** — as variáveis `ICAL_KINGDOM_OF_STONE` e `ICAL_O_NOSSO_CANTINHO`
   (já usadas pela disponibilidade) têm de estar ativas também em Preview para testar.
4. **Opcional: leitura diária** — `CRON_SECRET` (qualquer texto comprido). A Vercel chama
   /api/gestao/sincronizar todas as manhãs (vercel.json). Sem ela, a leitura faz-se
   na mesma ao abrir o painel (no máximo de 3 em 3 horas) ou com o botão.
5. **Segredo do site** — `SEGREDO_SITE` (Production e Preview, o mesmo valor, «Sensitive»).
   A página Acesso da gestão mostra um valor aleatório para copiar. Cifra na base de dados as
   chaves do Mailtrap, do Outlook e os códigos dos calendários/tarefa dos emails
   (`app/gestao/lib/cifra.ts`, AES-256-GCM, prefixo `cifra:v1:`) e assina a sessão da gestão.
   Sem ela, tudo fica como antes. **Não mudar nem apagar**: as chaves cifradas deixam de se ler
   (voltar a ligar Mailtrap/Outlook) e as sessões terminam.
6. Voltar a publicar (Redeploy).

Segurança geral (14/12/2026): cabeçalhos de segurança em `next.config.ts` (o site não abre
dentro de outras páginas); limite de 8 tentativas/pedidos em 15 min por visitante
(`limite-acesso.ts`) na entrada, na página da estadia, no código do cofre e no formulário de
pedidos (`/api/pedidos`).

## Início e menu (botões grandes, escolhido pelo Bruno a 19/12/2026)

O Início (/gestao) mostra uma ajuda "Primeira vez aqui?" e botões grandes por grupos (Dia a dia,
Dinheiro, Casas e site, Outros), cada um com uma frase a dizer para que serve
(`app/gestao/componentes/Botoes.tsx`). Por baixo: quem chega e sai hoje, próximas reservas e números
do ano. Nas outras páginas há um botão "← Início" no topo e, por baixo, as páginas do mesmo grupo
(lista em `app/gestao/componentes/menu.ts`, usada também em /gestao/menu "Todas as páginas").
Página nova da gestão: acrescentar um botão em `Botoes.tsx` e uma linha em `menu.ts`.

## Primeira utilização

Entrar em /gestao → Importar / Exportar → carregar `Faturacao_JustRuby.xlsx` (histórico de
2020–2026 e textos das faturas). Pode repetir-se: o que já existe não é duplicado.

## Como as reservas entram

| Origem | Como | O que traz |
| --- | --- | --- |
| Airbnb / Booking (iCal) | automático | datas e, no Airbnb, o código da reserva |
| CSV do Airbnb | Importar | código, hóspede, noites, valor bruto, taxa |
| Exportação do Booking | Importar | nº da reserva, hóspede, preço, comissão |
| Extrato de pagamentos do Booking (`Payout_from_….csv`) | Importar | nº da reserva, hóspede, bruto, comissão + taxa de pagamentos, valor recebido; liga cada transferência ao movimento do banco |
| Email de reserva (Airbnb, Booking, VRBO, outras) | automático (Outlook ligado) ou colado | hóspede, casa, datas, hóspedes, código, total, comissão, limpeza (o que o email trouxer) |
| Formulário do site | automático | pedido em /gestao/pedidos → “Criar reserva” |
| À mão | Reservas → Nova | tudo |

As importações completam as reservas que já existem (pelo código, pela origem no Excel
ou pelas datas no mesmo alojamento) em vez de as duplicar.

## Reservas novas (email de qualquer plataforma e pedidos do site)

Em **Reservas → Nova reserva** aparece o cartão “Reservas novas”, com o botão **Preencher**
que abre o formulário já preenchido. Confere-se e grava-se.

- **Airbnb** (“Reserva confirmada”): hóspede, casa, datas, nº de hóspedes, código, total =
  “Você ganha” + taxa do anfitrião, comissão, limpeza e, nas notas, os viajantes e a mensagem.
- **Booking, VRBO e qualquer outra plataforma**: lidos pelos rótulos do email (Check-in /
  Chegada / Arrival, Número da reserva, Nome do hóspede, Preço total, Comissão…, em PT, EN,
  ES e FR). O que faltar aparece como aviso. Plataformas sem nome próprio entram como “Outro”,
  com o domínio do remetente nas notas.
- **Pedidos do site**: os pedidos novos de /gestao/pedidos aparecem na mesma lista e a reserva
  nasce como **JUSTRUBY** (para seguir para “Por faturar”).

Ficam de fora cancelamentos, alterações, pedidos por aprovar, publicidade e emails enviados
pela própria JUST RUBY (`detetarPlataforma` em `app/gestao/lib/emailReserva.ts`). Se a reserva
já existe (ex.: criada pelo calendário do Airbnb/Booking só com datas), o botão abre essa
reserva e completa-a, em vez de criar outra. A lista de Reservas mostra um aviso quando há
reservas novas por registar.

Sem Outlook ligado, ou para um email antigo: “Colar um email de reserva” e colar o texto.

**Sem duplicados (certificação antes de gravar):** ao guardar, o site procura outra reserva
na mesma casa com noites sobrepostas (qualquer plataforma, exceto canceladas) ou com o mesmo
código de reserva. Se houver, **não grava** e mostra “Completar esta reserva com estes dados”,
que abre a existente com os dados do email/pedido. Bloqueios do calendário só pedem
confirmação (podem ser da própria reserva).

**Categoria no Outlook:** depois de a reserva ficar gravada, o email leva a categoria
**“Tratado - Claude - Reserva”** (criada sozinha no Outlook; as categorias que já tinha
mantêm-se). Se o Outlook falhar nesse momento, fica para a próxima leitura. Emails colados
no site não têm mensagem no Outlook e não levam categoria.

**Receber os emails sozinho por reencaminhamento (escolhido pelo Bruno a 10/12/2026)** — sem
registo na Microsoft. Uma regra no Outlook da JUST RUBY redireciona os emails de reserva para
um endereço de receção do **Mailtrap** (plano gratuito, `…@inbound-mailtrap.io`); o Mailtrap
avisa o site (`POST /api/gestao/email-entrada`, assinatura `Mailtrap-Signature` verificada) e
o site vai buscar a mensagem e põe-na em “Reservas novas”. Emails reencaminhados (“FW:”) também
servem: o site lê o remetente original no cabeçalho do reencaminhamento.

1. Conta gratuita em mailtrap.io → Settings → API Tokens → token com acesso Admin.
2. Em /gestao/reservas/nova → “Receber os emails de reserva sozinho” → colar o token → Ligar.
   O site cria a pasta “JUST RUBY”, a caixa “Reservas” e o webhook, e mostra o endereço.
   (Se o webhook não for criado sozinho, cria-se em mailtrap.io → Webhooks → Inbound Inboxes e
   cola-se o “signing secret” no campo que aparece.)
3. No Outlook (Definições → Correio → Regras): de airbnb.com, booking.com e outras plataformas,
   ou com “reserva” no assunto → **Redirecionar para** o endereço mostrado.

A chave e o segredo ficam na tabela `config` (`mailtrap_*`), nunca no repositório.

**Categoria no Outlook com o reencaminhamento:** o site não escreve no Outlook. Uma tarefa
agendada do Claude lê `GET /api/gestao/emails-tratados?t=<código>` (código `emails_codigo` da
tabela `config`, mostrado na gestão) — as reservas já certificadas e gravadas — e põe a
categoria “Tratado - Claude - Reserva” nesses emails, com a ligação Microsoft 365 do Claude.

**Ligar o Outlook (uma vez)** — o site lê a caixa sozinho (só leitura) pela Microsoft Graph:

1. Em https://entra.microsoft.com (com a conta just_ruby@outlook.pt): App registrations →
   New registration → nome “justruby.pt gestão”; tipo de conta **Personal Microsoft accounts
   only**; Redirect URI **Web** `https://www.justruby.pt/api/gestao/outlook`. (A Microsoft pode
   pedir para criar primeiro um diretório/conta Azure gratuita.)
2. API permissions → Add → Microsoft Graph → Delegated → **Mail.ReadWrite**,
   **MailboxSettings.ReadWrite** e `offline_access` (ler os emails e pôr-lhes a categoria).
3. Certificates & secrets → New client secret (24 meses) → copiar o **Value**.
4. Na Vercel: `MS_CLIENT_ID` (Application (client) ID) e `MS_CLIENT_SECRET` (o Value), em
   Production. Redeploy.
5. Em /gestao/reservas/nova → **Ligar ao Outlook** → entrar com just_ruby@outlook.pt e aceitar.

Depois disso o site verifica os emails ao abrir Reservas/Nova reserva (no máximo de 10 em
10 minutos), no botão “Verificar agora” e todas as manhãs (cron). O segredo expira: quando a
leitura começar a falhar, criar outro secret e trocar `MS_CLIENT_SECRET`.

## Calendário e bloqueios (/gestao/calendario)

O site é o calendário principal dos bloqueios. Bloqueia-se aqui (casa, primeira noite, dia em que
fica livre, motivo); o site publica `/api/calendario/<casa>.ics?t=<código>` com os bloqueios e as
reservas que não são do Airbnb nem do Booking. O código é criado na primeira utilização (tabela
`config`, chave `calendario_codigo`) e os links aparecem na página, prontos a copiar para a
importação de calendário do Airbnb e do Booking. As reservas do Airbnb e do Booking não entram
neste calendário (as plataformas já as trocam entre si).

As páginas públicas das casas juntam Airbnb + Booking + estes bloqueios.

### Agenda do Outlook (secção "Agenda do Outlook" em /gestao/calendario)

`/api/agenda?t=<código>` (`app/api/agenda/route.ts`, `app/gestao/lib/agenda.ts`) publica num só
iCal, para todas as casas, cada estadia (dia inteiro) e cada limpeza (dia da saída, da hora de
saída da casa, ou 11:00, até às 16:00, com aviso de entrada no mesmo dia). Só leva o primeiro nome,
o n.º de hóspedes e a plataforma. Código próprio (chave `agenda_codigo`, cifrada), diferente do dos
calendários do Airbnb/Booking; o botão "Trocar o link" cria outro e invalida o antigo. O Outlook
subscreve-o em Calendário → Adicionar calendário → Subscrever a partir da Web.

Avisos no telemóvel (19/12/2026): o Outlook não avisa de calendários subscritos, por isso
`app/gestao/lib/agendaOutlook.ts` escreve também as entradas (17:00) e as limpezas diretamente numa
agenda do Outlook por casa ("<casa> · Entradas e limpezas", cor própria; coluna `agenda`), pela ligação Graph da gestão
(`Calendars.ReadWrite`, exige voltar a ligar o Outlook), com lembrete 1 dia antes. Tabela
`outlook_eventos` guarda o id de cada evento para o atualizar ou apagar. Corre no cron diário, ao
abrir Reservas (de 30 em 30 min no máximo) e no botão "Pôr já na agenda do Outlook".

### Sincronização nos dois sentidos (secção "Sincronização" em /gestao/calendario)

- **Apps → site:** o site lê os links iCal das variáveis `ICAL_<CASA>` da Vercel (Airbnb e
  Booking) e os que se juntam na própria página (tabela `calendarios_externos`, link cifrado):
  Vrbo, Google, outro link… Antes de gravar, o link é experimentado (tem de ser iCal). Cada link
  mostra se foi lido e quantas ocupações tem. As ocupações de outras apps entram como reservas
  (sincronização) e por isso saem no .ics do site para o Airbnb e o Booking.
- **Site → apps:** cada leitura do `.ics` do site fica registada em `calendario_leituras` (quem,
  pelo User-Agent, e quando). A página mostra se o Airbnb e o Booking leram o calendário do site
  nos últimos 2 dias; leituras não reconhecidas aparecem com o User-Agent.

## Calendário (/gestao/disponibilidade)

Segundo grupo do menu ("Calendário"). Vistas Ano (12 meses a partir do mês escolhido), Mês
(predefinida, dias grandes), Semana (quem sai, entra e fica, com contactos e notas) e Dia; setas,
botão "Hoje" e até 24 meses para trás (passado esbatido). Clica-se na chegada e na saída para
marcar preço ou bloquear (com nota opcional, que fica no motivo do bloqueio e não vai para o
.ics). Cada reserva da tabela `reservas` (todas as plataformas, não canceladas) mostra o nome do
hóspede (✎ = tem notas); ao clicar abre hóspede, pessoas, plataforma, código, contactos (telefone,
WhatsApp, email) e notas, com ligação para a reserva. Por baixo, a lista "Hóspedes, contactos e
notas deste período".

Vista Mês como na app do Airbnb: quadrados com o número do dia e o preço (dia passado ou ocupado
sem reserva = riscado a cinzento) e cada reserva numa barra escura da meia chegada à meia saída,
com o nome do hóspede e, por baixo, pessoas · noites · datas · plataforma (em cada linha onde a barra tem pelo menos dia e meio). Tocar na barra abre a reserva
(/gestao/reservas/<id>). A bolinha no início da barra diz a plataforma: JR = site/direta,
A = Airbnb, B = Booking, • = outra. Bloqueios aparecem numa barra clara às riscas com 🔒 "Bloqueado por mim" (ou Airbnb/Booking, se
vieram de lá) e a nota por baixo; tocar abre o painel com a nota e o botão Desbloquear. Reservas e
bloqueios sobrepostos ficam em faixas por baixo uma da outra.

Contactos: colunas `telefone` e `email` da reserva (formulário da reserva; preenchidas pelos
emails do Airbnb e pela importação do Booking); se estiverem vazias, usa-se o check-in online
(`checkins`) e, por fim, o telefone/email escrito na morada (reservas antigas).

## Preços (/gestao/precos)

- Por casa: preço da noite, de sexta e sábado e mínimo de noites.
- Taxa de limpeza: um só valor, igual nas duas casas, cobrado uma vez por estadia (aparece no cartão da casa, no total e na mensagem do pedido).
- Épocas especiais (Natal, agosto, festas): substituem os outros preços nessas noites e podem ter outro mínimo.
- O site mostra o preço por baixo de cada dia livre no calendário, "desde X € / noite" na página da casa e o total da estadia quando o hóspede escolhe as datas. O pedido fica registado com esse total e, ao criar a reserva a partir do pedido, o total já vem preenchido.
- Ao lado de cada preço aparece o valor a pôr no Airbnb e no Booking para receber o mesmo depois da comissão (as comissões editam-se na mesma página). As plataformas não aceitam mudanças automáticas sem um gestor de canais pago, por isso esses valores passam-se lá à mão (ou pelo Claude, no navegador).
- Sem preços definidos, o site continua como antes: "respondemos com o preço".

## Sair da gestão

"Ver o site" (no topo) abre o site normal sem sair; "Sair" termina a sessão e volta à página inicial do site.

## Wi-Fi do guia do hóspede

Em /gestao/alojamentos (campos "Rede Wi-Fi" e "Palavra-passe Wi-Fi"). Aparecem só nas páginas com link secreto (/estadia/<código> e /chegada/<código>); o guia /guia/<casa> não mostra o Wi-Fi, porque esse link não é secreto.

## Página da estadia e check-in online (/estadia/<código>, /gestao/checkins)
- Cada reserva do Kingdom of Stone e d'O Nosso Cantinho tem um **link secreto** só dela
  (`/estadia/<código>`, coluna `reservas.estadia_token`, criado na primeira vez que se abre a
  reserva ou a página Check-ins). Está no cartão "Página da estadia" de cada reserva, com a
  mensagem pronta (PT e EN) para enviar ao hóspede.
- A página mostra datas, chegada (mapa e passos do `app/guias.ts`), Wi-Fi, regras e o
  **check-in online**. O **código do cofre** (escrito em /gestao/alojamentos, coluna
  `alojamentos.cofre`, nunca no código) só aparece **no dia da chegada até ao dia da saída** e
  **depois de feito o check-in**, e só a quem escrever o **n.º do documento de um dos hóspedes**
  do check-in (`PedirCofre.tsx`, ação `verCofre`; fica lembrado no aparelho até à saída, cookie
  `jr_cofre` assinado). Depois da saída, a página só agradece. Códigos errados no link ou no
  documento contam para o limite de 8 tentativas em 15 minutos.
- **Formulário do check-in (como o RoomRaccoon)**: um hóspede de cada vez (separadores 1, 2, 3…
  com ✓ quando completo, "X de N hóspedes com os dados completos") e um passo final **Assinar**
  (hora de chegada, telemóvel, email, notas, regras e **assinatura** com o dedo; coluna
  `checkins.assinatura`, PNG, aparece na reserva da gestão). Obrigatória no primeiro envio; na
  correção, sem assinar de novo fica a que estava.
- **Digitalizar documento**: o hóspede tira foto ao passaporte/cartão e o site lê as linhas
  `<<<` (MRZ) com OCR local (Tesseract, sem IA; `app/gestao/lib/ler-documento.ts` e
  `app/components/estadia/mrz.ts`). Só preenche o n.º e a data de nascimento se baterem com os
  dígitos de controlo; o hóspede confirma sempre. A foto não fica guardada. Limite: 8 leituras
  em 15 minutos por visitante.
- **Partilhar com os outros hóspedes / Guardar e continuar mais tarde**: grava o que já está
  preenchido em `checkins_rascunho` (um por reserva) e envia o mesmo link; quem o abrir vê o
  rascunho (n.º do documento só com o fim) e completa o resto. O rascunho apaga-se quando o
  check-in é concluído ou apagado na gestão. Na reserva da gestão aparece "Em curso: X de N".
- Depois de concluído, a página mostra "Check-in completo" com WhatsApp, telefone e mapa; os
  dados para rever ficam em "Rever ou corrigir os dados".
- O check-in grava os hóspedes na tabela `checkins` (um por reserva). Depois de feito, o
  mesmo link mostra os dados preenchidos para o hóspede rever e corrigir (botão "Guardar
  alterações", até ao dia da saída; coluna `atualizado_em`). O n.º do documento nunca volta ao
  navegador: aparece só o fim (•••• 123) e fica igual se o campo ficar em branco. Se o hóspede
  alterar depois de marcado o SIBA, a gestão avisa para rever o boletim. "Apagar o check-in"
  continua a existir para recomeçar do zero. Hóspedes estrangeiros = boletim SIBA, até 3 dias úteis
  depois da entrada (o prazo calculado não conta feriados).
- **/gestao/checkins**: reservas desde há 14 dias, estado do check-in, hóspedes, prazo SIBA e
  botão "Marcar como comunicado no SIBA"; CSV com todos os hóspedes (12 meses) para o SIBA e o
  livro de hóspedes. O site não comunica ao SIBA sozinho.

## Faturação

/gestao/faturar lista as estadias terminadas sem nº de fatura, com a descrição pronta a
copiar para o CentralGest Cloud (sem API, não há emissão automática por integração direta).
Cada estadia tem um botão **"Confirmar para faturar"**: quando o Bruno confirma que os dados
estão certos, fica marcada `pronta_faturar` e uma tarefa agendada no portátil do Bruno (navegador
integrado, sessão do CentralGest já aberta) emite sozinha a FR 2.1/FT correspondente e escreve
o número de volta na reserva — sem precisar de autorização por mensagem a cada lote.

Além do número, o próprio ficheiro (PDF/imagem) da fatura ou do recibo emitido no CentralGest
pode ficar anexado à reserva: na ficha da reserva (`/gestao/reservas/<id>`), junto dos campos
**Nº Fatura** e **Nº Recibo**, há um botão "📎 Anexar ficheiro" assim que o número está
preenchido — carrega direto para o Vercel Blob (`faturas-cg/`, privado) e fica com uma
ligação "📎 Ver fatura/recibo" para abrir ou apagar. Guardado nos campos `fatura_ficheiro` e
`recibo_ficheiro` da reserva, como `blob:<caminho>` (mesma convenção dos ficheiros de
despesas). Serve-se sempre por `/api/gestao/ficheiro` (exige sessão), nunca pela URL direta
do Blob.

## Só conta o que está faturado (pedido do Bruno, 23/12/2026)

Os totais da empresa (Números do ano no Início, Lucro estimado no Resumo, total da lista de Reservas
e o Excel das reservas) contam **só as reservas com fatura emitida no CentralGest** (estado
"Faturado"). As não faturadas nunca entram nos cálculos da contabilidade organizada: aparecem à
parte, no quadro "Não faturadas (só para noção)", em dois grupos: **Ainda por faturar** (à espera do
check-out ou da fatura) e **Direto** (nunca faturadas). No Excel vão numa folha separada, com o seu
próprio total. A ocupação das casas conta todas as noites. Regra em `calculos.ts`
(`contaNaEmpresa`, `somarNaoFaturadas`); usar sempre estas funções em totais novos.

## Despesas, banco e resumo

- **/gestao/despesas** — faturas de fornecedores: data, fornecedor, NIFs, nº, casa, categoria, total, IVA,
  quem pagou e estado (Pendente, Pago pela empresa, Por repor, Reposto). IVA dedutível = faturas com o NIF da
  empresa (518785483). "Foi paga por um sócio?" passa a despesa para Por repor.
  - **Ponto de situação** (sempre visível, sem filtro de ano/mês): cartões "A repor aos sócios", "Sem
    pagamento no banco" e "Saídas no banco sem fatura" (movimentos já classificados como despesa mas sem
    fatura ligada — mesma regra do filtro "Saídas sem fatura" em /gestao/banco).
  - **Fecho do mês**: três passos por mês (tabela `despesas_meses`), cada um com a data em que foi marcado
    — comparado com o e-Fatura da AT, faturas digitalizadas na pasta do OneDrive do mês, conferido com o
    extrato do Millennium. Por omissão mostra o mês passado (o que normalmente se está a fechar no início do
    mês seguinte). **É o Claude quem verifica e marca cada passo** (login na AT feito pelo Bruno, Claude
    continua a partir da sessão); o site só guarda a marca, não confirma nada sozinho.
  - **Três marcas por fatura, logo no início de cada linha da lista** (não só no resumo do mês): **AT**
    (checkbox — confirmado no e-Fatura que esta fatura em concreto lá está; coluna `at_confirmada_em`, marcada
    à mão pelo Claude via `marcarAtDespesaAcao`, nunca calculada), **Empresa** (calculado: verde quando
    `estado` é "Pago pela empresa" ou "Reposto") e **Digit.** (calculado: verde quando há `ficheiro` ligado à
    despesa). Dá para ver o estado de cada fatura sem abrir a ficha.
- **/gestao/banco** — movimentos da conta do Millennium. Carrega-se o extrato em Excel ou PDF (`lib/extratoPdf.ts`; ou a folha de acerto
  `Acerto_Particular_Empresa_JustRuby.xlsx`, que traz o extrato classificado e as faturas); repetir períodos
  não duplica. Cada movimento tem tipo (Despesa, Receita Airbnb/Booking/direta, Reposição aos sócios, …),
  categoria e casa, pelas **regras** (texto da descrição → tipo/categoria/casa; os códigos de contrato da
  Endesa, Águas de Santarém e Tranquilidade já dizem a casa). O que se muda à mão não é alterado pelas regras.
- **Conferência automática, sem interação** (`conferirSozinho`): corre ao abrir Banco, Despesas e Recebimentos,
  depois de cada importação e todas as manhãs na tarefa da Vercel. Só liga quando não há dúvida:
  saída ↔ fatura (mesmo valor, 7 dias antes a 75 depois da fatura); transferência para os sócios ↔ conjunto
  único de despesas Por repor com essa soma, e depois uma a uma ↔ fatura sem pagamento com o mesmo valor
  (fica Reposta e paga pelo sócio); entrada ↔ reserva (valor recebido ou total, 90 dias antes da
  entrada a 60 depois da saída). O resto liga-se à mão em cada movimento.
- **/gestao/resumo** — por ano: recebido e pago no banco por mês, faturas de despesa e IVA dedutível,
  despesas por categoria e casa, saídas sem fatura (documentos em falta para o contabilista), recebido sem
  fatura, valor a repor aos sócios. "Por faturar" avisa das entradas no banco sem reserva.
- Excel para o contabilista: `/gestao/exportar/contas?tipo=despesas|banco&ano=…`.
- **Carregar faturas ("📷 Tirar foto / ficheiro" / "🖨 Digitalizar")**: cada ficheiro vai para o Blob e
  fica logo com uma despesa Pendente preenchida pelo próprio site, sem IA (`criarDespesasUploadAcao`):
  - **QR da AT primeiro** (data, nº, NIF, total e IVA): nas fotos, o navegador lê-o na foto original antes
    de a reduzir (`componentes/lerQrNoBrowser.ts`, BarcodeDetector ou jsQR); nos PDFs, o servidor procura-o
    nas imagens quadradas, depois na página desenhada e por fim em janelas dentro de talões digitalizados
    (`lib/qrFatura.ts` + `lib/qrProcura.ts`, até ~25 s por ficheiro).
  - **Texto** (`lib/extrairFatura.ts`) para o resto: fornecedor, cidade, categoria, e tudo quando não há QR
    (faturas Anthropic/Stripe, faturas-recibo e recibos de renda do Portal das Finanças). Regras para não
    errar: total só com sinal forte ("Total a pagar", linha do pagamento) ou repetido; nº só no formato da
    AT (tipo série/número); NIF com rótulo, ou o único válido; datas de vencimento/débito/futuras ignoradas.
  - **OCR próprio** das imagens dos PDF digitalizados (`textoOcrDoPdf`) quando ainda falta algo: só a data;
    o total só se confirmado pelo texto do PDF; o NIF nunca (troca dígitos).
  - **Fornecedor pelo NIF** (`dadosDoFornecedorPeloNif`): nome, categoria e cidade das despesas anteriores.
    Numa foto sem QR, o NIF lido por OCR só fica se for de um fornecedor conhecido.
  - Tudo junto em `lib/lerFatura.ts`. Testado a 15/12/2026 com 98 faturas reais de out.–dez. 2026 do
    OneDrive: 73 completas (data, total, NIF e nº) e zero valores errados nas 58 comparadas com o QR.
- Linhas coladas (separadas por tabulações) com cabeçalho também entram — é assim que a tarefa no portátil
  passa as faturas lidas das pastas do OneDrive.
- Código: `app/gestao/lib/contas.ts` (tabelas `despesas`, `movimentos`, `regras_banco`; leitura, regras,
  conferência), `lib/contas-comum.ts`, `acoes-contas.ts`.

## Visitas ao site (/gestao/visitas)
- O site conta as visitas sozinho, de forma anónima: sem cookies e sem guardar o IP (`app/components/ContadorVisitas.tsx` → `app/api/visita/route.ts`, tabela `visitas`).
- Só conta em produção (justruby.pt). Não contam robôs, a gestão nem as páginas dos hóspedes (guia, estadia).
- A página mostra, por período: pessoas, páginas vistas, pedidos de disponibilidade e % de pessoas que pediram (com comparação ao período anterior), gráfico por dia/mês, pessoas que viram cada casa, páginas mais vistas, de onde vêm (Google, Airbnb, Instagram…), países, aparelho e língua.
- "Pessoas" = visitantes diferentes em cada dia (resumo diário de IP + navegador, que muda todos os dias).

## Deslocações dos sócios-gerentes (/gestao/deslocacoes)

Mapas mensais de km e ajudas de custo do Bruno e da Rúbia (gerentes não remunerados).
- **Propostas automáticas**: "Propor a partir das reservas" cria uma deslocação por cada saída de hóspedes
  com fatura (ou por faturar) no destino habitual do alojamento (Kingdom of Stone → Montes (Tomar), 180 km,
  almoço e jantar; Nosso Cantinho → Várzea Santarém, 16 km). Sem fatura, canceladas e Torras não contam.
  Uma proposta excluída não volta a ser proposta.
- **À mão**: manutenção, obras, compras (Nova deslocação).
- **Avisos**: refeição paga pela empresa no mesmo dia (banco ou despesa da categoria Refeições), horas que não
  cobrem o almoço (13h–14h) ou o jantar (20h–21h), sem prova, deslocação repetida.
- **Fechar mês** por pessoa (só sem propostas por confirmar): bloqueia alterações. **Mapa para imprimir**
  (A4 horizontal, com total, assinaturas e referência à ata), **Excel** (`/gestao/exportar/deslocacoes?mes=…`),
  **Marcar pago** (data e transferência do banco com o mesmo valor).
- **Parâmetros** (na base de dados, nunca no código): €/km, ajuda de custo diária e percentagens, domicílio,
  nomes, NIF e matrículas, quem autoriza e a ata, destino de cada alojamento.
- **Importar** os mapas Excel já feitos (uma folha por mês e pessoa, ex.: "Jul Bruno").
- Código: `app/gestao/lib/deslocacoes.ts`, `lib/deslocacoes-comum.ts`, `acoes-deslocacoes.ts`; tabelas
  `deslocacoes` e `deslocacoes_meses`.

## Código

- `proxy.ts` — protege /gestao (cookie assinado; `app/gestao/lib/sessao.ts`)
- `app/gestao/lib/db.ts` — ligação e criação das tabelas (na primeira utilização)
- `app/gestao/lib/calculos.ts` — contas (IVA, líquido, estado), iguais às da folha Excel
- `app/gestao/lib/importar.ts`, `ficheiros.ts` — leitura de .xlsx/.csv/tabelas HTML
- `app/gestao/lib/sincronizar.ts` — calendários iCal
- `app/api/pedidos` — guarda os pedidos do formulário público
