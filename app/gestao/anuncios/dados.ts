import "server-only";
import { comFotosEscolhidas } from "@/app/lib/fotos";
import { slugsOcultos } from "@/app/lib/visiveis";
import { todasAsCasas } from "@/app/site";
import { AL_DO_SLUG } from "../lib/calendario";

// Os anúncios da gestão (página "Anúncios", ao estilo da app do Airbnb): uma casa do site
// com as fotos escolhidas na gestão e o estado Publicado (online) / Não publicado (só link).

export async function anuncios() {
  const [casas, ocultas] = await Promise.all([
    comFotosEscolhidas(todasAsCasas.filter((c) => AL_DO_SLUG[c.slug])),
    slugsOcultos(),
  ]);
  return casas.map((c) => ({ casa: c, al: AL_DO_SLUG[c.slug], publicado: !ocultas.has(c.slug) }));
}
