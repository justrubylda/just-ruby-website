import { guardarAlojamentos, mudarOnline } from "../acoes";
import { exigirSessao } from "../lib/acesso";
import { descricaoFatura } from "../lib/calculos";
import { temBaseDados } from "../lib/db";
import { listarAlojamentos } from "../lib/reservas";
import { slugDoAl } from "../lib/calendario";
import { slugsOcultos } from "@/app/lib/visiveis";
import { rotaCasa } from "@/app/i18n";
import Link from "next/link";
import { SemBaseDados, Titulo, botao, campo, cartao, rotulo } from "../componentes/ui";

export default async function Alojamentos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const sp = await searchParams;
  const [als, ocultas] = await Promise.all([listarAlojamentos(), slugsOcultos()]);
  const linhas = [...als, { nome: "", ordem: als.length + 1, antes_entrada: "Prestação de serviços de alojamento mobilado, Check in a", antes_saida: " e check out efectuado a", final: "", wifi_rede: "", wifi_senha: "", cofre: "" }];
  return (
    <div>
      <Titulo sub="Textos da fatura, Wi-Fi do guia e código do cofre. Ficam na base de dados (não no código público do site).">
        Dados das casas
      </Titulo>
      {sp.ok && <p className="mb-4 rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Guardado.</p>}
      {sp.online && <p className="mb-4 rounded-md bg-[#e3f1e5] p-3 text-sm text-[#1f5f2b]">Feito. O site muda em poucos segundos.</p>}

      <section className={`${cartao} mb-6`}>
        <h2 className="font-display text-xl">No site</h2>
        <p className="mt-1 text-sm text-cinza">
          Online: aparece no site, nos menus e no Google. Offline: não aparece em lado nenhum; só quem tiver o link vê a página.
        </p>
        <ul className="mt-4 divide-y divide-xisto/15">
          {als
            .filter((a) => slugDoAl(a.nome))
            .map((a) => {
              const slug = slugDoAl(a.nome)!;
              const online = !ocultas.has(slug);
              return (
                <li key={slug} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{a.nome}</p>
                    <Link href={rotaCasa("pt", slug)} target="_blank" className="text-xs font-semibold text-ouro-escuro underline">
                      Abrir a página (link para enviar)
                    </Link>
                  </div>
                  <form action={mudarOnline} className="flex items-center gap-3">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="online" value={online ? "0" : "1"} />
                    <span
                      className={`rounded-full px-3 py-1 text-sm font-semibold ${
                        online ? "bg-[#e3f1e5] text-[#1f5f2b]" : "bg-[#ecebe8] text-xisto"
                      }`}
                    >
                      {online ? "● Online" : "○ Offline"}
                    </span>
                    <button className={botao}>{online ? "Pôr offline" : "Pôr online"}</button>
                  </form>
                </li>
              );
            })}
        </ul>
      </section>
      <form action={guardarAlojamentos} className="space-y-4">
        {linhas.map((a, i) => (
          <fieldset key={i} className={cartao}>
            <input type="hidden" name="original" value={a.nome} />
            <div className="grid gap-3">
              <label className="block max-w-sm">
                <span className={rotulo}>{a.nome ? "Nome" : "Novo alojamento (opcional)"}</span>
                <input name="nome" defaultValue={a.nome} className={campo} />
              </label>
              <label className="block">
                <span className={rotulo}>Texto antes da data de check-in</span>
                <input name="antes_entrada" defaultValue={a.antes_entrada} className={campo} />
              </label>
              <label className="block">
                <span className={rotulo}>Texto antes da data de check-out</span>
                <input name="antes_saida" defaultValue={a.antes_saida} className={campo} />
              </label>
              <label className="block">
                <span className={rotulo}>Texto final (nº de registo AL, morada…)</span>
                <input name="final" defaultValue={a.final} className={campo} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className={rotulo}>Rede Wi-Fi (aparece no guia do hóspede)</span>
                  <input name="wifi_rede" defaultValue={a.wifi_rede ?? ""} autoComplete="off" className={campo} />
                </label>
                <label className="block">
                  <span className={rotulo}>Palavra-passe Wi-Fi</span>
                  <input name="wifi_senha" defaultValue={a.wifi_senha ?? ""} autoComplete="off" className={campo} />
                </label>
              </div>
              <label className="block max-w-sm">
                <span className={rotulo}>Código do cofre (página da estadia, só no dia da chegada)</span>
                <input name="cofre" defaultValue={a.cofre ?? ""} autoComplete="off" inputMode="numeric" className={campo} />
              </label>
              {a.nome && (
                <p className="text-xs text-cinza">
                  Exemplo: {descricaoFatura({ al: a.nome, checkin: "2026-08-01", checkout: "2026-08-05" }, [a])}
                </p>
              )}
            </div>
          </fieldset>
        ))}
        <button className={botao}>Guardar</button>
      </form>
    </div>
  );
}
