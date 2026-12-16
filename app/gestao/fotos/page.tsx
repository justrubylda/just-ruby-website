import { exigirSessao } from "../lib/acesso";
import { temBaseDados } from "../lib/db";
import { SemBaseDados, Titulo } from "../componentes/ui";
import { importarFotosFixas, listarFotosGestao } from "@/app/lib/fotos";
import { todasAsCasas as casas } from "@/app/site";
import FotosCasaGestao from "./FotosCasaGestao";

export const dynamic = "force-dynamic";

export default async function Fotos() {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  await importarFotosFixas();
  const fotos = await listarFotosGestao();
  return (
    <div>
      <Titulo sub="Escolha as fotos que aparecem no site, a capa, a ordem e as do cartão da página inicial. Carregue fotos novas do telemóvel ou do computador. As alterações aparecem no site em poucos segundos, nas 4 línguas.">
        Fotos
      </Titulo>
      <div className="space-y-8">
        {casas.map((c) => (
          <FotosCasaGestao key={c.slug} casa={c.slug} nome={c.nome} fotos={fotos.filter((f) => f.casa === c.slug)} />
        ))}
      </div>
    </div>
  );
}
