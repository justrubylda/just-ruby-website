import Image from "next/image";
import Link from "next/link";
import { exigirSessao } from "../lib/acesso";
import { temBaseDados } from "../lib/db";
import { SemBaseDados, Titulo } from "../componentes/ui";
import { anuncios } from "./dados";

export default async function Anuncios() {
  await exigirSessao();
  if (!temBaseDados()) return <SemBaseDados />;
  const lista = await anuncios();
  return (
    <div>
      <Titulo sub="Cada casa como um anúncio: fotos, textos, preços, calendário e se está publicada no site.">Os seus anúncios</Titulo>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map(({ casa, publicado }) => (
          <Link key={casa.slug} href={`/gestao/anuncios/${casa.slug}`} className="group block">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-pedra">
              {casa.fotos[0] && (
                <Image src={casa.fotos[0].src} alt={casa.fotos[0].alt} fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform group-hover:scale-[1.02]" />
              )}
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-semibold shadow">
                <span className={`h-2 w-2 rounded-full ${publicado ? "bg-[#2e8b3e]" : "bg-cinza"}`} />
                {publicado ? "Publicado" : "Não publicado"}
              </span>
            </div>
            <p className="mt-3 font-semibold">{casa.nome}</p>
            <p className="text-sm text-cinza">Alojamento em {casa.local}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
