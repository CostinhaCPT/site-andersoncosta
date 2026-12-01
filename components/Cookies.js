'use client';
// Aviso de cookies por categoria (LGPD e guia da ANPD): necessários sempre ativos; medição e anúncios só com o "sim" da pessoa.
// Guarda 'ac_consent' ('sim' quando tudo foi aceito, 'nao' quando nada, 'parcial') e 'ac_consent_cat' ({ medicao, anuncios }).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { capturarOrigem, evento } from '@/lib/whats';

const K = 'ac_consent';
const KC = 'ac_consent_cat';

export const CATEGORIAS = [
  { id: 'necessarios', nome: 'Necessários', fixo: true, desc: 'Fazem o site funcionar: lembrar sua escolha de cookies, a conversa com a assistente e a campanha de onde você veio.', itens: ['ac_consent e ac_consent_cat (sua escolha)', 'ac_chat (conversa com a assistente)', 'ac_origem (campanha de origem, sem dado pessoal)'] },
  { id: 'medicao', nome: 'Medição', desc: 'Contam visitas e cliques para eu entender o que funciona no site (Google Analytics).', itens: ['_ga e _ga_* (Google Analytics)'] },
  { id: 'anuncios', nome: 'Anúncios', desc: 'Medem os resultados dos meus anúncios no Instagram, Facebook e Google e mostram imóveis parecidos com os que você viu.', itens: ['_fbp e _fbc (Meta)', '_gcl_au (Google Ads)'] },
];

export function lerConsentimento() {
  try {
    const c = JSON.parse(localStorage.getItem(KC) || 'null');
    if (c) return { medicao: !!c.medicao, anuncios: !!c.anuncios };
    const v = localStorage.getItem(K);
    if (v === 'sim') return { medicao: true, anuncios: true };
    if (v === 'nao') return { medicao: false, anuncios: false };
  } catch (e) {}
  return null;
}

function aplicar(c) {
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  const a = c.anuncios ? 'granted' : 'denied';
  gtag('consent', 'update', { analytics_storage: c.medicao ? 'granted' : 'denied', ad_storage: a, ad_user_data: a, ad_personalization: a });
  window.dataLayer.push({ event: 'consentimento_atualizado', consentimento: c.medicao && c.anuncios ? 'sim' : !c.medicao && !c.anuncios ? 'nao' : 'parcial', medicao: c.medicao, anuncios: c.anuncios });
}

export default function Cookies() {
  const [ver, setVer] = useState(false);
  const [detalhes, setDetalhes] = useState(false);
  const [esc, setEsc] = useState({ medicao: false, anuncios: false });

  useEffect(() => {
    capturarOrigem();
    const c = lerConsentimento();
    if (c) { aplicar(c); setEsc(c); } else setVer(true);
    const abrir = () => { setEsc(lerConsentimento() || { medicao: false, anuncios: false }); setDetalhes(true); setVer(true); };
    window.addEventListener('ac-cookies-abrir', abrir);
    return () => window.removeEventListener('ac-cookies-abrir', abrir);
  }, []);

  const salvar = (c) => {
    try {
      localStorage.setItem(KC, JSON.stringify(c));
      localStorage.setItem(K, c.medicao && c.anuncios ? 'sim' : !c.medicao && !c.anuncios ? 'nao' : 'parcial');
    } catch (e) {}
    aplicar(c); setVer(false); setDetalhes(false);
    // Quem aceita já dentro da página de um imóvel: registra a visualização agora que há consentimento
    const im = window.__acImovel;
    if (c.anuncios && im?.codigo) evento('imovel_view', { imovel: im.codigo, content_type: 'home_listing', valor: im.valor || null, currency: 'BRL' });
  };

  if (!ver) return null;
  return (
    <div className={`cookie${detalhes ? ' cookie-aberto' : ''}`} role="dialog" aria-label="Preferências de cookies">
      {!detalhes ? <>
        <p className="cookie-txt">Uso cookies para o site funcionar, entender o que você procura e mostrar imóveis que combinam com você. <Link href="/politica-de-privacidade/">Política de privacidade</Link>.</p>
        <div className="acoes">
          <button className="btn btn-claro" onClick={() => salvar({ medicao: true, anuncios: true })}>Aceitar e continuar</button>
          <button className="cookie-link" onClick={() => salvar({ medicao: false, anuncios: false })}>Só os necessários</button>
          <button className="cookie-link" onClick={() => setDetalhes(true)}>Personalizar</button>
        </div>
      </> : <>
        <b className="cookie-tit">Escolha os cookies</b>
        <div className="cookie-cats">
          {CATEGORIAS.map((cat) => (
            <div key={cat.id} className="cookie-cat">
              <label>
                <span><b>{cat.nome}</b><small>{cat.desc}</small></span>
                {cat.fixo ? <em>Sempre ativos</em>
                  : <input type="checkbox" role="switch" checked={!!esc[cat.id]} onChange={(e) => setEsc({ ...esc, [cat.id]: e.target.checked })} aria-label={`Permitir cookies de ${cat.nome.toLowerCase()}`} />}
              </label>
              <details><summary>Ver cookies</summary><ul>{cat.itens.map((i) => <li key={i}>{i}</li>)}</ul></details>
            </div>
          ))}
        </div>
        <div className="acoes">
          <button className="btn btn-claro" onClick={() => salvar({ medicao: true, anuncios: true })}>Aceitar todos</button>
          <button className="btn btn-borda" onClick={() => salvar(esc)}>Salvar minhas escolhas</button>
        </div>
      </>}
    </div>
  );
}

export function AbrirCookies({ className }) {
  return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event('ac-cookies-abrir'))}>Preferências de cookies</button>;
}
