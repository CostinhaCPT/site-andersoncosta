import Link from 'next/link';
import Card from '@/components/Card';
import BuscaInteligente from '@/components/BuscaInteligente';
import BuscaHome from '@/components/BuscaHome';
import CuradoriaCurta from '@/components/CuradoriaCurta';
import { imoveis } from '@/lib/imoveis';
import { opcoesBairros } from '@/lib/bairros-busca';
import { BAIRROS_M2, FONTE_M2 } from '@/lib/bairros-m2';
import { brl, num, miniatura } from '@/lib/format';
import { SITE } from '@/lib/site';
export const metadata = { alternates: { canonical: '/' } };

const unicos = (k, n) => [...new Map(imoveis.map((i) => [i[k], i[n]])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

export default function Home() {
  const porCodigo = new Map(imoveis.map((i) => [i.codigo, i]));
  const livre = (i) => i && !i.reservado;
  // Rodízio diário (dia de Brasília): a cada dia entram 3 imóveis próprios diferentes em "Selecionados por mim"
  // e uma capa diferente no topo. O site é gerado de novo todo dia (a publicação inclui a data), então a troca é automática.
  // Só entram imóveis próprios (AC-) com 10 fotos ou mais, todas tratadas e com o selo.
  const dia = Math.floor((Date.now() - 3 * 36e5) / 864e5);
  const semente = (n) => { let t = (dia * 2654435761 + n * 40503) >>> 0; return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; };
  const embaralha = (lista, n) => { const a = [...lista], rnd = semente(n); for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
  const pool = imoveis.filter((i) => /^AC-/.test(i.codigo) && livre(i) && (i.fotos || []).length >= 10).sort((a, b) => a.codigo.localeCompare(b.codigo));
  const vitrine = embaralha(pool, 1).slice(0, 3);
  // Se faltar imóvel no pool, completa com os escolhidos fixos e depois com destaques próprios
  for (const c of SITE.vitrine) { const i = porCodigo.get(c); if (vitrine.length >= 3) break; if (livre(i) && !vitrine.includes(i)) vitrine.push(i); }
  for (const i of imoveis.filter((x) => (x.destaque || /^AC-/.test(x.codigo)) && livre(x)).sort((a, b) => (b.preco || 0) - (a.preco || 0))) {
    if (vitrine.length >= 3) break;
    if (!vitrine.includes(i)) vitrine.push(i);
  }
  // Capa do topo: outro imóvel do pool (diferente dos 3 de baixo, para não repetir na mesma tela)
  const capaPool = embaralha(pool.filter((i) => !vitrine.includes(i)), 2);
  const capasOk = SITE.capas.map(([c, n]) => [porCodigo.get(c), n]).filter(([i, n]) => livre(i) && i.fotos[n]);
  const [capa, nCapa] = capaPool.length ? [capaPool[0], 0] : capasOk.length ? capasOk[dia % capasOk.length] : [vitrine[0], 0];
  const fotoCapa = capa?.fotos[nCapa];
  const bairrosComImovel = new Set(imoveis.filter((i) => i.cidadeSlug === 'jaragua-do-sul').map((i) => i.bairroSlug));
  return (
    <>
      <section className="h-hero">
        <div className="wrap h-hero-grade">
          <div className="h-hero-texto">
            <span className="eyebrow">Jaraguá do Sul e região · {SITE.creci}</span>
            <h1>Os 3 imóveis certos para a sua família. E eu na visita, do seu lado.</h1>
            <p className="lead">Antes de você sair de casa, comparo o preço com o bairro e te mostro o que cada imóvel tem de melhor para a sua rotina. Na visita, estou lá.</p>
            <BuscaHome tipos={unicos('tipoSlug', 'tipo')} bairros={opcoesBairros(imoveis)} />
            <div className="h-hero-ctas">
              <Link href="/simulador-financiamento-imobiliario/" className="h-hero-simular"><b>Simule seu financiamento</b><span>Descubra quanto pode investir e veja os imóveis que cabem no seu plano. Sem CPF.</span></Link>
              <Link href="/curadoria/" className="link-forte">Prefere que eu procure por você? Receba sua curadoria gratuita →</Link>
            </div>
          </div>
          {capa && (
            <Link href={`/imovel/${capa.slug}/`} className="h-hero-foto">
              <img src={fotoCapa} srcSet={`${miniatura(fotoCapa)} 540w, ${fotoCapa} 1200w`} sizes="(max-width: 960px) 100vw, 560px" alt={capa.titulo} width="1200" height="1600" fetchPriority="high" decoding="async" />
              <span className="h-hero-legenda">
                <span><small>{capa.bairro} · Selecionada por mim</small><b>{capa.titulo}</b></span>
                {capa.precoVisivel && capa.preco ? <b className="num">{brl(capa.preco)}</b> : null}
              </span>
            </Link>
          )}
        </div>
      </section>

      <section className="h-provas">
        <div className="wrap">
          <div><b>Visita sempre comigo</b><span>Nada de chave na portaria nem desconhecido abrindo a porta.</span></div>
          <div><b>Preço comparado ao bairro</b><span>O m² de cada imóvel contra a mediana da região.</span></div>
          <div><b>Fatos, por escrito</b><span>Cada ficha traz metragem, preço do m² e o que o imóvel tem de melhor.</span></div>
          <div><b className="num">{imoveis.length} imóveis à venda aqui</b><span>Os meus e os de corretores parceiros, num só lugar.</span></div>
        </div>
      </section>

      <section className="sec2 sec2-bi">
        <div className="wrap" style={{ maxWidth: 980 }}>
          <span className="eyebrow">Busca do seu jeito</span>
          <BuscaInteligente titulo="Descreva o imóvel dos seus sonhos" />
        </div>
      </section>

      <section className="sec2 fundo-papel">
        <div className="wrap">
          <div className="sec2-topo">
            <div><span className="eyebrow">Selecionados por mim</span><h2>Três imóveis que eu mostraria hoje</h2></div>
            <Link href="/imoveis/" className="link-forte">Ver os {imoveis.length} imóveis →</Link>
          </div>
          <div className="grade3 trilho-celular">
            {vitrine.map((i) => <Card key={i.codigo} i={i} atencao unica />)}
          </div>
        </div>
      </section>

      <section className="sec2">
        <div className="wrap h-metodo">
          <img src={capa ? capa.fotos[Math.min(3, capa.fotos.length - 1)] : '/img/anderson-escritorio.webp'} alt="" loading="lazy" decoding="async" width="1200" height="1600" />
          <div>
            <span className="eyebrow">Método Compra Segura</span>
            <h2>Você visita menos e decide com mais certeza</h2>
            <ol className="passos2">
              <li><span className="num">01</span><div><b>Curadoria</b><p>Você me conta como é a sua rotina. Eu filtro tudo o que está à venda e trago só os 3 que fazem sentido.</p></div></li>
              <li><span className="num">02</span><div><b>Análise de compra</b><p>Preço do m² contra o bairro e simulação de financiamento, por escrito, antes de você sair de casa.</p></div></li>
              <li><span className="num">03</span><div><b>Visita comigo</b><p>Eu vou junto, mostro o que olhar e respondo na hora. A negociação também fica comigo.</p></div></li>
            </ol>
            <Link href="/metodo-compra-segura/" className="link-forte">Como funciona em detalhe →</Link>
          </div>
        </div>
      </section>

      <section className="sec2 fundo-papel">
        <div className="wrap h-quem">
          <img src="/img/anderson-sofa-2.webp" alt="Anderson Costa, corretor de imóveis em Jaraguá do Sul" loading="lazy" decoding="async" width="1067" height="1600" />
          <div>
            <span className="eyebrow">Quem vai com você</span>
            <p className="citacao">“Você só sai de casa para ver imóvel que faz sentido para a sua vida.”</p>
            <p>Sou o Anderson Costa, corretor em Jaraguá do Sul. Trabalhei quase 20 anos com vendas e marketing antes de escolher os imóveis. Hoje acompanho cada família de perto, da curadoria à escritura.</p>
            <p className="muted">{SITE.creci} · Jaraguá do Sul e região</p>
            <Link href="/sobre/" className="link-forte">Conheça minha história →</Link>
          </div>
        </div>
      </section>

      <section className="sec2">
        <div className="wrap">
          <div className="sec2-topo">
            <div><span className="eyebrow">Bairros</span><h2>Quanto custa o m² em cada bairro</h2></div>
            <p className="nota" style={{ maxWidth: 380 }}>{FONTE_M2}</p>
          </div>
          <div className="bairros-m2">
            {BAIRROS_M2.map(([nome, slug, m2]) => {
              const tem = bairrosComImovel.has(slug);
              const Tag = tem ? Link : 'div';
              return (
                <Tag key={slug} {...(tem ? { href: `/imoveis/jaragua-do-sul/${slug}/` } : {})}>
                  <b>{nome}</b><span className="num">R$ {num(m2)}</span><small>por m²{tem ? ' · ver imóveis →' : ''}</small>
                </Tag>
              );
            })}
            <Link href="/curadoria/" className="bairros-m2-outro"><b>Seu bairro não está aqui?</b><small>Me pergunta. Eu levanto os números para você.</small></Link>
          </div>
        </div>
      </section>

      <section className="sec2 escuro">
        <div className="wrap h-curadoria">
          <div>
            <span className="eyebrow">Curadoria gratuita</span>
            <h2>Me conta o que sua família precisa. Eu te mando os 3 imóveis certos.</h2>
            <p className="muted">Sem compromisso e sem lista de 40 opções. Só os que combinam com a sua rotina, com o que cada um tem de melhor para você.</p>
          </div>
          <CuradoriaCurta />
        </div>
      </section>

      <section className="faixa-captacao">
        <div className="wrap">
          <div>
            <span className="eyebrow">Para proprietários</span>
            <p>Quer vender? Te mostro com dados do seu bairro quanto o seu imóvel vale hoje e como eu divulgaria.</p>
          </div>
          <Link href="/anuncie-seu-imovel/" className="btn btn-claro">Quanto vale meu imóvel</Link>
        </div>
      </section>
    </>
  );
}
