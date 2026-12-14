import { removerAparelhoAcao } from "../acoes";
import { AtivarDigital } from "../componentes/Digital";
import { SemBaseDados, Titulo, botaoSec, cartao } from "../componentes/ui";
import { exigirSessao } from "../lib/acesso";
import { listarAparelhos } from "../lib/digital";
import { temBaseDados } from "../lib/db";
import { novoSegredo, segredoSite } from "../lib/cifra";
import FormMudar from "./FormMudar";

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" });

export default async function Acesso({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  const aparelhos = await listarAparelhos();

  return (
    <div className="space-y-6">
      <Titulo sub="Entre com a impressão digital ou o rosto do telemóvel. Se se esquecer da palavra-passe, é com ela que cria uma nova.">
        Acesso
      </Titulo>

      {sp.reposta && (
        <p role="status" className="max-w-xl rounded-md bg-[#e3f1e5] p-3 text-sm font-semibold text-[#1f5f2b]">
          Palavra-passe nova gravada. As sessões abertas noutros aparelhos terminaram.
        </p>
      )}

      <section className={`${cartao} max-w-xl`} aria-labelledby="t-digital">
        <h2 id="t-digital" className="font-display text-xl">
          Impressão digital
        </h2>
        {aparelhos.length ? (
          <ul className="mt-3 divide-y divide-black/5 border-y border-black/5">
            {aparelhos.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-semibold">{a.nome}</p>
                  <p className="text-xs text-cinza">
                    Ativada a {dia(a.criado_em)}
                    {a.usado_em ? ` · usada a ${dia(a.usado_em)}` : ""}
                  </p>
                </div>
                <form action={removerAparelhoAcao}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className={`${botaoSec} px-3 py-1.5`} aria-label={`Remover ${a.nome}`}>
                    Remover
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm">
            <b className="text-[#8a2b1f]">Ainda não está ativada.</b> Abra esta página no telemóvel e carregue em
            &laquo;Ativar neste aparelho&raquo;.
          </p>
        )}
        <p className="mt-3 mb-4 text-sm text-cinza">
          Ative em cada aparelho onde quer entrar (telemóvel e, se quiser, o computador). A impressão digital fica no
          aparelho; o site nunca a recebe.
        </p>
        <AtivarDigital />
      </section>

      <section className={`${cartao} max-w-xl`} aria-labelledby="t-segredo">
        <h2 id="t-segredo" className="font-display text-xl">
          Segredo do site
        </h2>
        {segredoSite() ? (
          <p className="mt-1 text-sm">
            <b className="text-[#1f5f2b]">✓ Definido.</b> As chaves do Mailtrap, do Outlook e dos calendários ficam cifradas na
            base de dados e a sessão da gestão tem chave própria. Não apague nem mude a variável SEGREDO_SITE na Vercel: se
            mudar, é preciso voltar a ligar o Mailtrap e o Outlook.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm">
              <b className="text-[#8a2b1f]">Ainda não está definido.</b> Na Vercel (Settings → Environment Variables), crie a
              variável <b>SEGREDO_SITE</b> em Production e Preview, com o valor abaixo, marque-a como «Sensitive» e volte a
              publicar. Depois disto terá de entrar outra vez na gestão.
            </p>
            <p className="mt-3 break-all rounded-md bg-black/5 p-3 font-mono text-sm select-all">{novoSegredo()}</p>
            <p className="mt-2 text-xs text-cinza">
              Valor aleatório gerado agora só para si; não fica guardado em lado nenhum. Não o envie por mensagem.
            </p>
          </>
        )}
      </section>

      <section className={`${cartao} max-w-xl`} aria-labelledby="t-mudar">
        <h2 id="t-mudar" className="font-display text-xl">
          Mudar a palavra-passe
        </h2>
        <p className="mt-1 mb-4 text-sm text-cinza">Ao mudar, as sessões abertas noutros aparelhos terminam.</p>
        <FormMudar />
      </section>
    </div>
  );
}
