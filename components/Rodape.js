import Link from 'next/link';
import { SITE } from '@/lib/site';
import { bairros } from '@/lib/imoveis';
import { AbrirCookies } from './Cookies';
import LinkWhats from '@/components/LinkWhats';
export default function Rodape() {
  return (
    <footer className="rodape">
      <div className="wrap">
        <div className="cols">
          <div>
            <img src="/marca/anderson-costa-horizontal-branco.svg" alt="Anderson Costa" width="306" height="22" style={{ height: 22, width: 'auto', marginBottom: 18 }} loading="lazy" />
            <p style={{ maxWidth: 360 }}>{SITE.frase}</p>
            <p><b style={{ color: '#fff' }}>{SITE.creci}</b><br />Jaraguá do Sul, Santa Catarina</p>
          </div>
          <div>
            <span className="eyebrow">Bairros</span>
            {bairros().slice(0, 7).map((b) => <Link key={b.bairroSlug} href={`/imoveis/${b.cidadeSlug}/${b.bairroSlug}/`}>{b.bairro}</Link>)}
          </div>
          <div>
            <span className="eyebrow">Atendimento</span>
            <LinkWhats href={`https://wa.me/${SITE.whatsapp}`} local="rodape">WhatsApp {SITE.telefoneVisivel}</LinkWhats>
            <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
            <Link href="/curadoria/">Curadoria gratuita</Link>
            <Link href="/simulador-financiamento-imobiliario/">Simulador de financiamento imobiliário</Link>
            <Link href="/corretor-de-imoveis-jaragua-do-sul/">Corretor de imóveis em Jaraguá do Sul</Link>
            <Link href="/investir-em-imoveis-no-litoral-sc/">Investir no litoral de SC</Link>
            <Link href="/perguntas/">Perguntas e respostas</Link>
            <Link href="/blog/">Blog</Link>
            <Link href="/anuncie-seu-imovel/">Quero vender meu imóvel</Link>
            <Link href="/politica-de-privacidade/">Política de privacidade</Link>
            <AbrirCookies className="rodape-cookies" />
          </div>
        </div>
        <div className="base"><span>© {new Date().getFullYear()} Anderson Costa, Corretor de Imóveis, {SITE.creci}.</span><span>Imagens e valores sujeitos a alteração sem aviso prévio.</span></div>
      </div>
    </footer>
  );
}
