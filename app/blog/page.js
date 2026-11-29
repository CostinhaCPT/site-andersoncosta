import Link from 'next/link';
import CardArtigo from '@/components/CardArtigo';
import { artigos, CATEGORIAS } from '@/lib/artigos';
import { SITE } from '@/lib/site';

export const metadata = {
  title: 'Blog: comprar imóvel em Jaraguá do Sul com números na mesa',
  description: 'Custos da compra, financiamento, preço do m² por bairro e guias dos bairros de Jaraguá do Sul e região, escritos por Anderson Costa, corretor de imóveis (CRECI SC 68594).',
  alternates: { canonical: '/blog/' },
};

export default function Blog() {
  const cats = Object.entries(CATEGORIAS).map(([k, t]) => ({ k, t, l: artigos.filter((a) => a.categoria === k) })).filter((c) => c.l.length);
  const [destaque, ...resto] = artigos;
  return (<>
    <section className="hero escuro art-hero"><div className="wrap">
      <span className="eyebrow">Blog · {SITE.creci}</span>
      <h1>Comprar imóvel em Jaraguá do Sul, com números na mesa</h1>
      <p className="lead">Quanto custa de verdade, como financiar, quanto vale o m² em cada bairro e o que olhar antes de visitar. Tudo com dados do meu catálogo e fontes oficiais, atualizado sempre que o mercado muda.</p>
    </div></section>

    <section className="sec"><div className="wrap">
      {!artigos.length && <p className="lead">Os primeiros artigos estão chegando. Enquanto isso, veja as <Link href="/perguntas/">perguntas e respostas</Link> sobre comprar imóvel em Jaraguá do Sul.</p>}
      {destaque && <div className="art-lista art-destaque"><CardArtigo a={destaque} /></div>}
      {cats.length > 1 && <nav className="art-cats" aria-label="Categorias">{cats.map((c) => <a key={c.k} href={`#${c.k}`}>{c.t}</a>)}</nav>}
      {cats.length > 1
        ? cats.map((c) => (
          <div key={c.k} id={c.k} className="art-sec-cat">
            <h2>{c.t}</h2>
            <div className="art-lista">{c.l.map((a) => <CardArtigo key={a.slug} a={a} />)}</div>
          </div>
        ))
        : resto.length > 0 && <div className="art-lista">{resto.map((a) => <CardArtigo key={a.slug} a={a} />)}</div>}
    </div></section>

    <section className="sec cinza-bg"><div className="wrap">
      <h2>Também pode te ajudar</h2>
      <ul className="lp-lista" style={{ marginTop: 12 }}>
        <li><Link href="/perguntas/">Perguntas e respostas sobre comprar imóvel em Jaraguá do Sul</Link></li>
        <li><Link href="/imoveis/">Todos os imóveis à venda</Link></li>
        <li><Link href="/curadoria/">Curadoria gratuita: os 3 imóveis certos para a sua família</Link></li>
      </ul>
    </div></section>

    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Blog', '@id': SITE.dominio + '/blog/#blog', name: 'Blog Anderson Costa Negócios Imobiliários', url: SITE.dominio + '/blog/', inLanguage: 'pt-BR',
      author: { '@id': SITE.dominio + '/#pessoa' }, publisher: { '@id': SITE.dominio + '/#anderson' },
      blogPost: artigos.slice(0, 20).map((a) => ({ '@type': 'BlogPosting', headline: a.titulo, url: `${SITE.dominio}/blog/${a.slug}/`, datePublished: a.publicado_em, dateModified: a.revisado_em || a.atualizado_em })),
    }) }} />
  </>);
}
