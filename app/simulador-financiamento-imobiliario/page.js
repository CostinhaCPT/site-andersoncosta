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
  ['Posso usar o FGTS?', 'Na maioria dos casos, sim, para entrada ou amortização, se você tem pelo menos 3 anos de trabalho com carteira assinada (somando todos os empregos) e não tem outro imóvel na cidade onde mora ou trabalha. Eu confirmo com você antes da proposta; por isso o simulador não soma o FGTS sozinho.'],
  ['Quanto preciso ter de entrada?', 'Em geral, os bancos financiam até 80% do valor do imóvel, e em alguns casos até 90%. Para imóvel usado no Minha Casa, Minha Vida Classe Média, no Sul, o limite é de 60%. Além da entrada, conte com ITBI e cartório.'],
  ['Dá para usar meu carro ou outro imóvel na compra?', 'Dá, quando o vendedor aceita permuta, e o valor precisa ser avaliado e confirmado. Como isso depende de cada negociação, eu trato com você depois da simulação.'],
  ['A idade interfere?', 'Sim. Em regra, a idade mais o prazo do financiamento não podem passar de 80 anos e 6 meses, e o seguro muda conforme a idade. Como o simulador não pergunta a idade, o prazo é confirmado na conversa.'],
  ['O simulador é só para o Minha Casa, Minha Vida?', 'Não. Ele compara o Minha Casa, Minha Vida (quando a renda permite) com o financiamento tradicional dos bancos, para qualquer faixa de renda, inclusive imóveis de alto padrão.'],
  ['E se eu for comprar à vista?', 'Melhor ainda para negociar. Você pode pular a simulação e me chamar no WhatsApp para eu montar a curadoria dos imóveis certos para você.'],
];

export default function Pagina() {
  return (
    <>
      <section className="sec sim-topo"><div className="wrap sim-wrap"><Simulador /></div></section>
      <section className="sec cinza-bg"><div className="wrap">
        <span className="eyebrow">Por que simular comigo</span>
        <h2>Uma estimativa honesta, com imóveis de verdade</h2>
        <div className="passos">
          <div className="passo"><h3>Planejamento</h3><p>Você entende quanto pode investir, quanto vai de entrada e quanto fica a parcela, antes de visitar.</p></div>
          <div className="passo"><h3>Imóveis reais</h3><p>Os imóveis sugeridos estão disponíveis no meu catálogo e foram calculados um a um. Nada de exemplo inventado.</p></div>
          <div className="passo"><h3>Atendimento pessoal</h3><p>Eu confirmo FGTS, idade, documentação e condições com os bancos com você, sem robô e sem pressão.</p></div>
        </div>
      </div></section>
      <section className="sec"><div className="wrap sim-explica">
        <span className="eyebrow">Como funciona</span>
        <h2>Renda, entrada e estimativa</h2>
        <p>Os bancos costumam aceitar que a parcela comprometa até 30% da renda bruta da família. A partir daí, calculo quanto pode ser financiado em cada modalidade (Minha Casa, Minha Vida quando a renda permite, e as taxas médias dos bancos divulgadas pelo Banco Central) e somo a sua entrada. Se você ainda não sabe a entrada, uso 20% como hipótese de planejamento.</p>
        <p>O resultado é uma estimativa para planejar, não uma aprovação de crédito: o banco ainda analisa cadastro, renda comprovada, idade e o próprio imóvel.</p>
        <h2 style={{ marginTop: 40 }}>Perguntas frequentes</h2>
        <div className="sim-faq">
          {PERGUNTAS.map(([p, r]) => <details key={p}><summary>{p}</summary><p>{r}</p></details>)}
        </div>
        <p className="sim-fontes">Fontes: Ministério das Cidades (Minha Casa, Minha Vida), Caixa (tabela de limites por município, vigência 01/01/2026), Resolução CMN 4.676 (Sistema Financeiro da Habitação) e Banco Central (taxas médias por instituição). Os parâmetros são atualizados automaticamente e a data de referência aparece no resultado. Anderson Costa, Corretor de Imóveis, {SITE.creci}. <a href="/politica-de-privacidade/">Política de privacidade</a>.</p>
      </div></section>
    </>
  );
}
