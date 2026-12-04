'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { abrirWhats } from '@/lib/whats';
import { IconeWhats } from './Whats';
const MENU = [
  ['/imoveis/', 'Imóveis'],
  ['/curadoria/', 'Curadoria'],
  ['/simulador-financiamento-imobiliario/', 'Simulador'],
  ['/metodo-compra-segura/', 'Como eu trabalho'],
  ['/blog/', 'Blog'],
  ['/anuncie-seu-imovel/', 'Vender meu imóvel'],
  ['/sobre/', 'Sobre'],
];
export default function Topo() {
  const [a, setA] = useState(false);
  const [r, setR] = useState(false);
  const p = usePathname() || '';
  // Histerese: o topo encolhe ao passar de 90 px e só volta abaixo de 10 px. Com um limite único (40 px), encolher o topo
  // mudava a altura da página, o navegador corrigia a rolagem para baixo do limite e o topo ficava pulando sem parar.
  useEffect(() => {
    let quadro = 0;
    const f = () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(() => { const y = window.scrollY; setR((atual) => (atual ? y > 10 : y > 90)); }); };
    f(); window.addEventListener('scroll', f, { passive: true });
    return () => { cancelAnimationFrame(quadro); window.removeEventListener('scroll', f); };
  }, []);
  useEffect(() => { setA(false); }, [p]);
  const conversar = () => abrirWhats('Olá, Anderson! Vim pelo site e quero conversar sobre imóveis.', { local: 'topo' });
  return (
    <header className={'topo' + (r ? ' rolou' : '') + (a ? ' aberto' : '')}>
      <div className="wrap">
        <Link href="/" className="logo"><img src="/marca/anderson-costa-wordmark-preto.svg" alt="Anderson Costa Negócios Imobiliários" width="1554" height="112" /></Link>
        <nav className={'menu' + (a ? ' aberto' : '')} aria-label="Principal">
          {MENU.map(([h, t]) => <Link key={h} href={h} aria-current={p.startsWith(h) ? 'page' : undefined}>{t}</Link>)}
          <button type="button" className="menu-conversar" onClick={conversar}>
            <IconeWhats s={18} />
            Conversar comigo
          </button>
        </nav>
        <button className="burger" aria-label={a ? 'Fechar menu' : 'Abrir menu'} aria-expanded={a} onClick={() => setA(!a)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{a ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 8h16M4 16h16" />}</svg>
        </button>
      </div>
    </header>
  );
}
