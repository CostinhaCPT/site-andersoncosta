import Link from 'next/link';
import { notFound } from 'next/navigation';
import Card from '@/components/Card';
import Perguntas from '@/components/Perguntas';
import CalculadoraCustos from '@/components/CalculadoraCustos';
import { BotaoWhats } from '@/components/Whats';
import CardArtigo from '@/components/CardArtigo';
import { artigos, porSlugA, minutos, palavras, dataBr, imoveisDoFiltro, relacionados, CATEGORIAS } from '@/lib/artigos';
import { renderizar } from '@/lib/markdown';
import { SITE } from '@/lib/site';

export const dynamicParams = false;
export const generateStaticParams = () => (artigos.length ? artigos.map((a) => ({ slug: a.slug })) : [{ slug: 'em-breve' }]);
export function generateMetadata({ params }) {
  const a = porSlugA(params.slug);
  if (!a) return { robots: { index: false } };
  const url = `/blog/${a.slug}/`;
  return {
    title: a.titulo,
    description: a.resumo,
    alternates: { canonical: url },
    openGraph: { type: 'article', title: a.titulo, description: a.resumo, url, publishedTime: a.publicado_em, modifiedTime: a.revisado_em || a.atualizado_em, authors: [SITE.nome], ...(a.capa ? { images: [{ url: a.capa }] } : {}) },
  };
}

export default function Artigo({ params }) {
  const a = porSlugA(params.slug);
  if (!a) notFound();
  const url = `/blog/${a.slug}/`;
  const { blocos, sumario } = renderizar(a.corpo);
  const atualizado = a.revisado_em || a.atualizado_em || a.publicado_em;
  const faq = (a.faq || []).filter((f) => f?.p && f?.r).map((f) => [f.p, f.r]);
  const fontes = (a.fontes || []).filter((f) => f?.t);
  const temImoveis = blocos.some((b) => b.tipo === 'imoveis');
  const fimImoveis = temImoveis ? [] : imoveisDoFiltro({}, { bairro: a.bairro || undefined, n: 3 });
  const rel = relacionados(a);
  const msgWhats = a.whatsapp_msg || `Olá, Anderson! Li "${a.titulo}" no seu site e quero conversar.`;
  const cat = CATEGORIAS[a.categoria] || 'Artigo';

  return (<>
    <section className="hero escuro art-hero"><div className="wrap">
      <nav className="art-trilha" aria-label="Você está em"><Link href="/blog/">Blog</Link><span>›</span><Link href={`/blog/#${a.categoria || ''}`}>{cat}</Link></nav>
      <h1>{a.titulo}</h1>
      {a.resposta && <p className="lead">{a.resposta}</p>}
      <p className="art-meta">Por <Link href="/sobre/">{SITE.nome}</Link>, corretor de imóveis em Jaraguá do Sul ({SITE.creci}) · Atualizado em <time dateTime={String(atualizado).slice(0, 10)}>{dataBr(atualizado)}</time> · {minutos(a)} min de leitura</p>
    </div></section>

    <article className="sec art"><div className="wrap art-grade">
      {sumario.length > 2 && (
        <aside className="art-indice" aria-label="Neste artigo">
          <b>Neste artigo</b>
          <ol>{sumario.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.texto}</a></li>)}</ol>
        </aside>
      )}
      <div className="art-corpo">
        {blocos.map((b, k) => {
          if (b.tipo === 'html') return <div key={k} dangerouslySetInnerHTML={{ __html: b.html }} />;
          if (b.tipo === 'calculadora') return <CalculadoraCustos key={k} />;
          if (b.tipo === 'whats') return <div key={k} className="art-whats"><BotaoWhats texto={`Olá, Anderson! ${b.texto}`} dados={{ origem: 'blog', artigo: a.slug }}>{b.texto}</BotaoWhats></div>;
          if (b.tipo === 'imoveis') {
            const l = imoveisDoFiltro(b.filtro, { bairro: a.bairro || undefined });
            return l.length ? <div key={k} className="art-imoveis"><div className="grade3">{l.map((i) => <Card key={i.codigo} i={i} />)}</div></div> : null;
          }
          return null;
        })}

        {fimImoveis.length > 0 && <>
          <h2 id="imoveis">{a.bairro ? `Imóveis à venda no ${a.bairro}` : 'Imóveis selecionados no catálogo'}</h2>
          <div className="art-imoveis"><div className="grade3">{fimImoveis.map((i) => <Card key={i.codigo} i={i} />)}</div></div>
        </>}

        <div className="art-autor">
          <img src="/img/anderson-escritorio.webp" alt="Anderson Costa, corretor de imóveis em Jaraguá do Sul" width="96" height="96" loading="lazy" />
          <div>
            <b>{SITE.nome}</b>
            <p>Corretor de imóveis em Jaraguá do Sul ({SITE.creci}). Mais de 20 anos em negócios e vendas antes do mercado imobiliário. Trabalho pelo Método Compra Segura: curadoria, números na mesa e visita sempre comigo.</p>
            <Link href="/sobre/">Conheça o meu trabalho</Link>
          </div>
        </div>

        {faq.length > 0 && <div className="art-faq"><Perguntas itens={faq} url={url} titulo="Perguntas frequentes" /></div>}

        {fontes.length > 0 && <>
          <h3 className="art-fontes-t">Fontes</h3>
          <ul className="nota art-fontes">{fontes.map((f) => <li key={f.t}>{f.u ? <a href={f.u} target="_blank" rel="noopener">{f.t}</a> : f.t}</li>)}</ul>
        </>}
      </div>
    </div></article>

    <section className="sec escuro lp-cta"><div className="wrap">
      <h2>Quer os números do seu caso?</h2>
      <p className="lead" style={{ maxWidth: 560, color: '#d6d6d6' }}>Eu respondo pessoalmente, com o custo total, a parcela e os imóveis que fazem sentido para a sua família.</p>
      <div className="acoes" style={{ justifyContent: 'center' }}>
        <BotaoWhats texto={msgWhats} dados={{ origem: 'blog', artigo: a.slug }}>Falar no WhatsApp</BotaoWhats>
        <Link href="/curadoria/" className="btn btn-borda">Curadoria gratuita</Link>
      </div>
    </div></section>

    {rel.length > 0 && <section className="sec cinza-bg"><div className="wrap">
      <h2>Continue lendo</h2>
      <div className="art-lista">{rel.map((r) => <CardArtigo key={r.slug} a={r} />)}</div>
    </div></section>}

    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@graph': [
      {
        '@type': 'BlogPosting', '@id': SITE.dominio + url + '#artigo', headline: a.titulo, description: a.resumo, inLanguage: 'pt-BR',
        datePublished: a.publicado_em, dateModified: atualizado, wordCount: palavras(a), articleSection: cat,
        ...(a.palavra_chave ? { keywords: a.palavra_chave } : {}),
        ...(a.capa ? { image: a.capa } : {}),
        mainEntityOfPage: SITE.dominio + url,
        author: { '@type': 'Person', '@id': SITE.dominio + '/#pessoa', name: SITE.nome, url: SITE.dominio + '/sobre/', jobTitle: 'Corretor de imóveis', identifier: SITE.creci },
        publisher: { '@id': SITE.dominio + '/#anderson' },
        ...(a.bairro ? { about: { '@type': 'Place', name: `${a.bairro}, ${a.cidade || 'Jaraguá do Sul'}, SC` } } : { about: { '@type': 'Place', name: 'Jaraguá do Sul, SC' } }),
        ...(fontes.length ? { citation: fontes.filter((f) => f.u).map((f) => f.u) } : {}),
      },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Início', item: SITE.dominio + '/' }, { '@type': 'ListItem', position: 2, name: 'Blog', item: SITE.dominio + '/blog/' }, { '@type': 'ListItem', position: 3, name: a.titulo, item: SITE.dominio + url }] },
    ] }) }} />
  </>);
}

