import Simulador from '@/components/Simulador';
import { SITE } from '@/lib/site';
import * as M from '@/supabase/functions/_shared/simulador-motor.js';
import './simulador.css';

// Página liberada para o Google (indexação controlada também por SITE.indexar nas prévias).
const LIBERADO = true;
const URL = '/simulador-financiamento-imobiliario/';
const API = `${SITE.supabaseUrl}/functions/v1/api-financeira`;

export const metadata = {
  title: 'Simulador de financiamento imobiliário em Jaraguá do Sul',
  description: 'Simule grátis o financiamento do seu imóvel: Minha Casa, Minha Vida e bancos, com entrada, parcela e imóveis reais que cabem no seu bolso. Sem consulta ao CPF.',
  alternates: { canonical: URL },
  robots: LIBERADO && SITE.indexar ? { index: true, follow: true, 'max-snippet': -1, 'max-image-preview': 'large' } : { index: false, follow: false },
  openGraph: {
    title: 'Simulador de financiamento imobiliário | Anderson Costa',
    description: 'Descubra quanto você pode investir, a entrada e a parcela, e veja imóveis reais de Jaraguá do Sul que cabem no seu plano. Gratuito e sem consulta ao CPF.',
    url: URL,
    images: [{ url: '/img/anderson-escritorio.webp', width: 1067, height: 1600, alt: 'Anderson Costa, corretor de imóveis em Jaraguá do Sul' }],
  },
};

const brl = (n) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');

// Tabelas geradas no build com as mesmas regras do simulador (configuração do dia). Sem rede, a página sai sem elas.
async function tabelas() {
  try {
    const [c, m] = await Promise.all([
      fetch(`${API}/v1/configuracao`).then((r) => r.json()),
      fetch(`${API}/v1/municipios?ibge=4208906`).then((r) => r.json()),
    ]);
    const cfg = c?.dados;
    const mun = M.normalizarMunicipio(Array.isArray(m?.dados) ? m.dados[0] : m?.dados);
    if (!cfg?.versao_config || !mun) return null;
    const programa = (r) => (r.modalidade?.programa === 'sfh' ? 'Bancos (SFH)' : r.modalidade?.nome || '');
    const porRenda = [4000, 6000, 8000, 10000, 15000, 20000, 30000].map((renda) => {
      const r = M.simularPublico(cfg, { renda, entrada: null }, mun);
      return { renda, potencial: r.potencial, entrada: r.entrada, parcela: r.parcela, programa: programa(r) };
    });
    // Renda mínima para um imóvel de valor X com 20% de entrada (busca binária sobre o mesmo motor)
    const porValor = [300000, 500000, 800000, 1000000, 1500000].map((valor) => {
      const entrada = Math.round(valor * 0.2);
      let lo = 1000, hi = 200000;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (M.simularPublico(cfg, { renda: mid, entrada }, mun).potencial >= valor) hi = mid; else lo = mid; }
      const renda = Math.ceil(hi / 100) * 100;
      const r = M.simularPublico(cfg, { renda, entrada }, mun);
      return { valor, entrada, renda, parcela: r.parcela, programa: programa(r) };
    });
    const data = String(cfg.gerado_em || '').slice(0, 10);
    return { porRenda, porValor, data, dataBr: data.split('-').reverse().join('/') };
  } catch {
    return null;
  }
}

const PERGUNTAS = [
  ['Como funciona o simulador de financiamento imobiliário?', 'Você informa a renda bruta da família, a cidade e quanto tem de entrada. O simulador calcula quanto pode ser financiado no Minha Casa, Minha Vida (quando a renda permite) e com as taxas médias dos bancos divulgadas pelo Banco Central, limita a parcela a cerca de 30% da renda e mostra imóveis reais do catálogo entre 10% abaixo e 15% acima do seu potencial.'],
  ['O simulador consulta meu CPF ou afeta meu score?', 'Não. O simulador não pede CPF e não faz consulta de crédito. É uma estimativa para planejar; a análise de crédito acontece só no banco, quando você decidir seguir.'],
  ['Quanto preciso ganhar para financiar um imóvel?', 'Os bancos aceitam que a parcela comprometa cerca de 30% da renda bruta da família. Na tabela desta página está a renda mínima estimada para imóveis de R$ 300.000 a R$ 1.500.000 com 20% de entrada, calculada com as mesmas regras do simulador.'],
  ['Por que uma renda maior nem sempre aumenta o valor do imóvel?', 'Porque a entrada também limita. Nos bancos, o financiamento costuma cobrir até 80% do imóvel; no Minha Casa, Minha Vida, até 90% com SAC. Se a entrada é pequena, ela define o teto, mesmo com renda alta. O resultado mostra qual dos dois está limitando a sua compra.'],
  ['Quanto preciso ter de entrada?', 'Em geral, de 10% a 20% do valor do imóvel, conforme o programa e o banco. Para imóvel usado no Minha Casa, Minha Vida Classe Média, no Sul, a entrada mínima é de 40%. Além da entrada, conte com ITBI e cartório, que somam cerca de 3% a 5% do valor.'],
  ['Posso usar o FGTS?', 'Na maioria dos casos, sim, na entrada ou para amortizar, se você tem pelo menos 3 anos de trabalho com carteira assinada (somando todos os empregos) e não tem outro imóvel na cidade onde mora ou trabalha. Eu confirmo com você antes da proposta; por isso o simulador não soma o FGTS sozinho.'],
  ['Dá para usar um terreno, carro ou outro imóvel na compra?', 'Dá. O simulador mostra à parte até onde você chega com o seu imóvel na conta. Vendendo antes, o valor vira entrada. Na permuta, depende de o vendedor aceitar e da avaliação, e funciona melhor somada ao dinheiro do que como quase todo o pagamento. O financiamento continua limitado pela renda.'],
  ['A idade interfere?', 'Sim. Em regra, a idade mais o prazo do financiamento não podem passar de 80 anos e 6 meses, e o seguro muda conforme a idade. Como o simulador não pergunta a idade, o prazo é confirmado na conversa.'],
  ['E se eu for comprar à vista?', 'Melhor ainda para negociar. Você pode pular a simulação e me chamar no WhatsApp para eu montar a curadoria dos imóveis certos para você.'],
];

export default async function Pagina() {
  const t = await tabelas();
  const d = SITE.dominio;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication', '@id': d + URL + '#simulador', name: 'Simulador de financiamento imobiliário', url: d + URL,
        applicationCategory: 'FinanceApplication', operatingSystem: 'Web', inLanguage: 'pt-BR', isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
        description: 'Calcula o potencial de compra, a entrada e a parcela pelo Minha Casa, Minha Vida e pelos bancos, e mostra imóveis reais de Jaraguá do Sul que cabem no plano.',
        provider: { '@id': d + '/#anderson' }, author: { '@id': d + '/#pessoa' },
        areaServed: ['Jaraguá do Sul', 'Guaramirim', 'Schroeder', 'Corupá', 'Massaranduba'].map((c) => ({ '@type': 'City', name: c })),
        ...(t?.data ? { dateModified: t.data } : {}),
      },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Início', item: d + '/' }, { '@type': 'ListItem', position: 2, name: 'Simulador de financiamento imobiliário', item: d + URL }] },
      { '@type': 'FAQPage', mainEntity: PERGUNTAS.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };
  return (
    <>
      <section className="cx-sec-topo"><div className="wrap"><Simulador /></div></section>

      {t && (
        <section className="sec cx-sec-tabelas"><div className="wrap">
          <span className="eyebrow">Referência rápida · regras de {t.dataBr}</span>
          <h2>Quanto preciso ganhar para financiar um imóvel em Jaraguá do Sul?</h2>
          <p className="cx-tabela-lead">Com 20% de entrada e parcela de até 30% da renda bruta da família, esta é a renda mínima estimada para cada valor de imóvel. As contas usam as mesmas regras do simulador acima.</p>
          <div className="cx-tabela-rolagem">
            <table className="cx-tabela">
              <thead><tr><th scope="col">Valor do imóvel</th><th scope="col">Entrada (20%)</th><th scope="col">Renda mínima estimada</th><th scope="col">Parcela estimada</th><th scope="col">Programa</th></tr></thead>
              <tbody>{t.porValor.map((x) => <tr key={x.valor}><th scope="row">{brl(x.valor)}</th><td>{brl(x.entrada)}</td><td>{brl(x.renda)}</td><td>{brl(x.parcela)}</td><td>{x.programa}</td></tr>)}</tbody>
            </table>
          </div>
          <h2 className="cx-h2-segunda">Qual imóvel cabe na minha renda?</h2>
          <p className="cx-tabela-lead">O caminho inverso: para cada renda bruta familiar, o valor máximo estimado do imóvel com 20% de entrada.</p>
          <div className="cx-tabela-rolagem">
            <table className="cx-tabela">
              <thead><tr><th scope="col">Renda bruta</th><th scope="col">Imóvel de até</th><th scope="col">Entrada (20%)</th><th scope="col">Parcela estimada</th><th scope="col">Programa</th></tr></thead>
              <tbody>{t.porRenda.map((x) => <tr key={x.renda}><th scope="row">{brl(x.renda)}</th><td>{brl(x.potencial)}</td><td>{brl(x.entrada)}</td><td>{brl(x.parcela)}</td><td>{x.programa}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="cx-fontes">Estimativas para planejamento, não aprovação de crédito: prazo de 420 meses, reserva de R$ 150 por mês para seguros e tarifas, sem FGTS e sem subsídio. O banco ainda analisa cadastro, renda comprovada, idade e o próprio imóvel.</p>
        </div></section>
      )}

      <section className="sec"><div className="wrap cx-explica">
        <div>
          <span className="eyebrow">Como funciona</span>
          <h2>Renda e entrada decidem juntas</h2>
          <p>Os bancos aceitam que a parcela comprometa cerca de 30% da renda bruta da família. A partir daí, calculo quanto pode ser financiado no Minha Casa, Minha Vida (quando a renda permite) e com as taxas médias dos bancos divulgadas pelo Banco Central. Depois, somo a sua entrada.</p>
          <p>O resultado é uma estimativa para planejar, não uma aprovação de crédito: o banco ainda analisa cadastro, renda comprovada, idade e o próprio imóvel.</p>
          <p>Diferente dos simuladores dos bancos, aqui você vê imóveis reais de Jaraguá do Sul e região que cabem no seu plano, e eu confiro tudo com você antes de qualquer proposta.</p>
        </div>
        <div>
          <span className="eyebrow">Perguntas frequentes</span>
          <div className="cx-faq">
            {PERGUNTAS.map(([p, r]) => <details key={p}><summary>{p}</summary><p>{r}</p></details>)}
          </div>
        </div>
      </div>
      <div className="wrap"><p className="cx-fontes">Fontes: Ministério das Cidades (Minha Casa, Minha Vida), Caixa (limites por município, vigência 01/01/2026), Banco Central (taxas médias por instituição) e Resolução CMN 4.676 (Sistema Financeiro da Habitação). Parâmetros atualizados automaticamente{t ? `; última atualização em ${t.dataBr}` : ''}. Anderson Costa, Corretor de Imóveis, {SITE.creci}. <a href="/politica-de-privacidade/">Política de privacidade</a>.</p></div>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
    </>
  );
}
