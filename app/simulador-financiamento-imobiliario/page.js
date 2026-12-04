import Simulador from '@/components/Simulador';
import { SITE } from '@/lib/site';
import './simulador.css';

// Homologação: fora do menu, do sitemap e do Google até o Anderson aprovar (trocar LIBERADO para true).
const LIBERADO = false;

export const metadata = {
  title: 'Simulador de financiamento imobiliário em Jaraguá do Sul',
  description: 'Descubra quanto você pode investir no seu próximo imóvel e veja imóveis reais que combinam com sua renda e sua entrada. Gratuito, sem compromisso e sem consulta ao CPF.',
  alternates: { canonical: '/simulador-financiamento-imobiliario/' },
  robots: LIBERADO && SITE.indexar ? { index: true, follow: true } : { index: false, follow: false },
  openGraph: { title: 'Simulador de compra de imóvel | Anderson Costa', description: 'Estimativa de compra com imóveis reais do catálogo. Gratuito e sem consulta ao CPF.', url: '/simulador-financiamento-imobiliario/' },
};

const PERGUNTAS = [
  ['Posso usar o FGTS?', 'Na maioria dos casos, sim, na entrada ou para amortizar, se você tem pelo menos 3 anos de trabalho com carteira assinada (somando todos os empregos) e não tem outro imóvel na cidade onde mora ou trabalha. Eu confirmo com você antes da proposta; por isso o simulador não soma o FGTS sozinho.'],
  ['Por que uma renda maior nem sempre aumenta o valor do imóvel?', 'Porque a entrada também limita. Nos bancos, o financiamento costuma cobrir até 80% do imóvel; no Minha Casa, Minha Vida, até 90% com SAC. Se a entrada é pequena, ela define o teto, mesmo com renda alta. O resultado mostra qual dos dois está limitando a sua compra.'],
  ['Quanto preciso ter de entrada?', 'Em geral, de 10% a 20% do valor do imóvel, conforme o programa e o banco. Para imóvel usado no Minha Casa, Minha Vida Classe Média, no Sul, a entrada mínima é de 40%. Além da entrada, conte com ITBI e cartório.'],
  ['Dá para usar meu carro ou outro imóvel na compra?', 'Dá, quando o vendedor aceita permuta, e o valor precisa ser avaliado e confirmado. Como isso depende de cada negociação, eu trato com você depois da simulação.'],
  ['A idade interfere?', 'Sim. Em regra, a idade mais o prazo do financiamento não podem passar de 80 anos e 6 meses, e o seguro muda conforme a idade. Como o simulador não pergunta a idade, o prazo é confirmado na conversa.'],
  ['E se eu for comprar à vista?', 'Melhor ainda para negociar. Você pode pular a simulação e me chamar no WhatsApp para eu montar a curadoria dos imóveis certos para você.'],
];

export default function Pagina() {
  return (
    <>
      <section className="cx-sec-topo"><div className="wrap"><Simulador /></div></section>
      <section className="sec"><div className="wrap cx-explica">
        <div>
          <span className="eyebrow">Como funciona</span>
          <h2>Renda e entrada decidem juntas</h2>
          <p>Os bancos aceitam que a parcela comprometa cerca de 30% da renda bruta da família. A partir daí, calculo quanto pode ser financiado no Minha Casa, Minha Vida (quando a renda permite) e com as taxas médias dos bancos divulgadas pelo Banco Central. Depois, somo a sua entrada.</p>
          <p>O resultado é uma estimativa para planejar, não uma aprovação de crédito: o banco ainda analisa cadastro, renda comprovada, idade e o próprio imóvel.</p>
        </div>
        <div>
          <span className="eyebrow">Perguntas frequentes</span>
          <div className="cx-faq">
            {PERGUNTAS.map(([p, r]) => <details key={p}><summary>{p}</summary><p>{r}</p></details>)}
          </div>
        </div>
      </div>
      <div className="wrap"><p className="cx-fontes">Fontes: Ministério das Cidades (Minha Casa, Minha Vida), Caixa (limites por município, vigência 01/01/2026), Resolução CMN 4.676 (Sistema Financeiro da Habitação) e Banco Central (taxas médias por instituição). Parâmetros atualizados automaticamente; a data aparece no resultado. Anderson Costa, Corretor de Imóveis, {SITE.creci}. <a href="/politica-de-privacidade/">Política de privacidade</a>.</p></div>
      </section>
    </>
  );
}
