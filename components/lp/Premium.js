'use client';
// Blocos premium do construtor de páginas (AC CRM 2.0): abertura manchete, letreiro, números, ambientes em abas,
// bairro com foto no texto, análise em 30 segundos, HTML livre e chamada final. Movimento só com CSS e respeitando
// "reduzir movimento". Fontes do Google servidas pelo próprio site (pacotes @fontsource), sem mandar o IP ao Google.
import { useState } from 'react';
import '@fontsource/anton/latin-400.css';
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/oswald/latin-500.css';
import '@fontsource/oswald/latin-700.css';
import '@fontsource/playfair-display/latin-400.css';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/dm-serif-display/latin-400.css';
import '@fontsource/fraunces/latin-400.css';
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/montserrat/latin-400.css';
import '@fontsource/montserrat/latin-600.css';
import '@fontsource/montserrat/latin-700.css';
import { SITE } from '@/lib/site';
import { brl } from '@/lib/format';
import { abrirWhats, evento } from '@/lib/whats';
import { FONTES } from '@/lib/lp';

const familia = (n) => (n ? `'${n}', system-ui, sans-serif` : undefined);
export function estiloTema(tema = {}) {
  const f = FONTES[tema.fonte] || null;
  if (!f) return {};
  return { '--lp-titulo': tema.fonte === 'marca' ? 'var(--titulo)' : familia(f.titulo), '--lp-corpo': familia(f.corpo), '--lp-rotulo': familia(f.rotulo || f.corpo) };
}
const paragrafos = (t) => String(t || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

// Imóvel principal da página: o primeiro bloco que aponta para um código
export function imovelPrincipal(lp, imoveis) {
  // O imóvel escolhido para o banner manda; sem ele, vale o primeiro bloco de um imóvel só
  const h = lp.hero?.codigo && imoveis[String(lp.hero.codigo).toUpperCase()];
  if (h) return h;
  for (const b of lp.blocos || []) {
    const c = b.dados?.codigo;
    if (c && imoveis[String(c).toUpperCase()]) return imoveis[String(c).toUpperCase()];
  }
  return null;
}

export function HeroManchete({ lp, h, imagem, principal, titulo, eyebrow, subtitulo, acaoHero, temForm }) {
  return (
    <section className="lp-hm">
      {imagem && <img className="lp-hm-foto" src={imagem} alt={principal?.titulo || titulo} fetchPriority="high" />}
      <div className="lp-hm-veu" />
      <header className="lp-hm-topo">
        <span className="lp-hm-marca"><b>AC</b>ANDERSON COSTA</span>
        {h.cta_texto && <a className="lp-hm-pilula" href={h.cta_acao === 'formulario' && temForm ? '#lp-form' : '#lp-conteudo'} onClick={acaoHero}>{h.cta_texto} <span aria-hidden="true">→</span></a>}
      </header>
      {h.card !== false && principal && (
        <div className="lp-hm-card">
          {principal.fotos?.[1] && <img src={principal.fotos[1]} alt="" aria-hidden="true" />}
          <div>
            <span className="lp-rot"><i aria-hidden="true">●</i> {principal.codigo} · {principal.status === 'reservado' ? 'RESERVADO' : 'DISPONÍVEL'}</span>
            <b>{principal.precoVisivel && principal.preco ? brl(principal.preco) : 'Sob consulta'}</b>
            <span className="lp-rot">VISITAS COM HORA MARCADA</span>
          </div>
        </div>
      )}
      <div className="lp-hm-base">
        <div>
          {eyebrow && <p className="lp-rot lp-hm-eyebrow">{eyebrow}</p>}
          <h1>{titulo || 'Título da página'}</h1>
          {subtitulo && <p className="lp-hm-sub">{subtitulo}</p>}
        </div>
        {h.cta_texto && <a className="lp-bt lp-bt-claro" href={h.cta_acao === 'formulario' && temForm ? '#lp-form' : '#lp-conteudo'} onClick={acaoHero}>{h.cta_texto} <span aria-hidden="true">→</span></a>}
      </div>
    </section>
  );
}

export function Letreiro({ d }) {
  const itens = (d.itens || []).filter(Boolean);
  if (!itens.length) return null;
  const linha = itens.flatMap((x, k) => [<span key={`t${k}`}>{x}</span>, <span key={`s${k}`} className="lp-let-sep" aria-hidden="true">▲</span>]);
  return (
    <div className={`lp-let ${d.fundo === 'claro' ? 'claro' : ''}`} aria-label={itens.join(', ')}>
      <div className="lp-let-trilho" aria-hidden="true">{linha}{linha}</div>
    </div>
  );
}

export function Numeros({ d, im }) {
  const auto = im ? [
    im.area ? [im.area, 'M² DE CASA'] : null,
    im.terreno ? [im.terreno, 'M² DE TERRENO'] : null,
    im.quartos ? [im.quartos, im.suites ? `QUARTOS, ${im.suites} SUÍTE${im.suites > 1 ? 'S' : ''}` : 'QUARTOS'] : null,
    im.vagas ? [im.vagas, 'VAGAS DE GARAGEM'] : null,
  ].filter(Boolean) : [];
  const itens = (d.itens || []).filter((x) => x?.valor).map((x) => [x.valor, String(x.rotulo || '').toUpperCase()]);
  const lista = (itens.length ? itens : auto).slice(0, 4);
  if (!lista.length) return null;
  return (
    <section className="lp-num">
      <div className="lp-larga">{lista.map(([v, r], k) => <div key={k} className="lp-rv"><b>{v}</b><span className="lp-rot">{r}</span></div>)}</div>
    </section>
  );
}

export function Ambientes({ d, nome }) {
  const itens = (d.itens || []).filter((x) => x.titulo || x.foto);
  const [i, setI] = useState(0);
  if (!itens.length) return null;
  const a = itens[Math.min(i, itens.length - 1)];
  return (
    <section className="lp-amb">
      <div className="lp-larga">
        <div className="lp-amb-txt">
          {d.titulo && <span className="lp-rot lp-acento">{String(d.titulo).toUpperCase()}</span>}
          <span className="lp-rot">{String(i + 1).padStart(2, '0')} / {String(itens.length).padStart(2, '0')}</span>
          <h2>{a.titulo}</h2>
          {paragrafos(a.texto).map((p, k) => <p key={k}>{p}</p>)}
          {itens.length > 1 && (
            <div className="lp-amb-abas" role="tablist" aria-label="Ambientes">
              {itens.map((x, k) => <button key={k} role="tab" aria-selected={k === i} aria-label={x.titulo || `Ambiente ${k + 1}`} className={k === i ? 'on' : ''} onClick={() => setI(k)} />)}
            </div>
          )}
        </div>
        {a.foto && <div className="lp-amb-foto"><img src={a.foto} alt={a.titulo || ''} loading="lazy" /></div>}
      </div>
    </section>
  );
}

export function Bairro({ d, im }) {
  const nome = d.nome || im?.bairro || '';
  const foto = d.foto || im?.fotos?.[0];
  const dist = (d.distancias || []).filter((x) => x.lugar && x.minutos);
  if (!nome) return null;
  return (
    <section className="lp-bai">
      <div className="lp-larga">
        <span className="lp-rot lp-acento">ONDE FICA</span>
        <span className="lp-bai-nome" style={foto ? { backgroundImage: `url("${foto}")` } : undefined}>{nome}</span>
        <div className="lp-bai-info">
          {d.texto && <div className="lp-rv">{paragrafos(d.texto).map((p, k) => <p key={k}>{p}</p>)}</div>}
          {dist.length > 0 && <ul className="lp-rv">{dist.map((x, k) => <li key={k}><span>{x.lugar}</span><span>{x.minutos} min de carro</span></li>)}</ul>}
        </div>
      </div>
    </section>
  );
}

const FAIXAS_RENDA = [['', 'Escolha uma faixa'], ['ate-8', 'Até R$ 8.000'], ['8-15', 'R$ 8.000 a R$ 15.000'], ['15-25', 'R$ 15.000 a R$ 25.000'], ['25+', 'Acima de R$ 25.000']];
const FAIXAS_ENTRADA = [['', 'Escolha uma faixa'], ['ate-100', 'Até R$ 100.000'], ['100-300', 'R$ 100.000 a R$ 300.000'], ['300-600', 'R$ 300.000 a R$ 600.000'], ['600+', 'Acima de R$ 600.000']];

export function AnaliseRapida({ d, lp, im, previa, aoEvento }) {
  const [f, setF] = useState({ nome: '', whats: '', renda: '', entrada: '' });
  const [estado, setEstado] = useState('');
  const enviar = async (e) => {
    e.preventDefault();
    const fone = f.whats.replace(/\D/g, '');
    if (f.nome.trim().length < 2 || fone.length < 10) { setEstado('erro'); return; }
    if (previa) { setEstado('ok'); return; }
    setEstado('enviando');
    // "ref" leva as faixas até o CRM (um gatilho no banco preenche o Potencial do lead)
    const ref = `potencial:renda=${f.renda || '?'};entrada=${f.entrada || '?'};imovel=${im?.codigo || ''}`;
    const ok = await aoEvento('lead', { nome: f.nome.trim(), whatsapp: fone, ref });
    evento('form_lp', { lp: lp.id, formulario: 'analise', faixa_renda: f.renda || null, faixa_entrada: f.entrada || null, imovel: im?.codigo || null }, { nome: f.nome.trim(), telefone: fone });
    setEstado(ok === false ? 'falha' : 'ok');
  };
  return (
    <section className="lp-ana" id="lp-form">
      <div className="lp-larga">
        <div className="lp-ana-txt">
          <span className="lp-rot">ANTES DE VISITAR</span>
          <h2>{d.titulo}</h2>
          {d.texto && <p>{d.texto}</p>}
        </div>
        {estado === 'ok' ? (
          <div className="lp-ana-form"><p><b>Recebi, {f.nome.split(' ')[0]}.</b> Te mando a análise no WhatsApp.</p>
            <button className="lp-bt lp-bt-claro" onClick={() => !previa && abrirWhats(`Oi, Anderson! Sou ${f.nome}, pedi a análise de compra${im?.codigo ? ` do ${im.codigo}` : ''}.`, { local: 'lp_analise', imovel: im?.codigo })}>Adiantar pelo WhatsApp</button></div>
        ) : (
          <form className="lp-ana-form" onSubmit={enviar}>
            <label>SEU NOME<input autoComplete="name" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required /></label>
            <label>RENDA DA FAMÍLIA<select value={f.renda} onChange={(e) => setF({ ...f, renda: e.target.value })}>{FAIXAS_RENDA.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
            <label>ENTRADA DISPONÍVEL<select value={f.entrada} onChange={(e) => setF({ ...f, entrada: e.target.value })}>{FAIXAS_ENTRADA.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
            <label>SEU WHATSAPP<input inputMode="tel" autoComplete="tel" placeholder="(47) 9 0000-0000" value={f.whats} onChange={(e) => setF({ ...f, whats: e.target.value })} required /></label>
            {estado === 'erro' && <p className="lp-ana-erro">Confira o nome e o WhatsApp com DDD.</p>}
            {estado === 'falha' && <p className="lp-ana-erro">Não consegui enviar agora. Tente de novo ou fale no WhatsApp.</p>}
            <button className="lp-bt lp-bt-claro" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : `${d.botao || 'Receber minha análise'} →`}</button>
            <small>Os dados vão direto para o meu atendimento. Não compartilho com ninguém.</small>
          </form>
        )}
      </div>
    </section>
  );
}

export function HtmlLivre({ d, previa }) {
  if (!d.codigo) return previa ? <section className="lp-sec"><div className="wrap muted">Cole o código do HTML livre.</div></section> : null;
  const altura = Math.max(80, Math.min(2000, Number(d.altura) || 480));
  return (
    <section className="lp-html">
      <iframe title={d.titulo || 'Conteúdo incorporado'} srcDoc={d.codigo} sandbox="allow-scripts allow-popups allow-forms" loading="lazy" style={{ height: altura }} />
    </section>
  );
}

export function Final({ d, im, nome, previa, aoEvento }) {
  const foto = d.foto || im?.fotos?.[2] || im?.fotos?.[0];
  return (
    <section className="lp-fim">
      {foto && <img src={foto} alt="" aria-hidden="true" loading="lazy" />}
      <div className="lp-larga">
        <h2>{d.titulo}</h2>
        <button className="lp-bt lp-bt-whats" onClick={() => { if (previa) return; aoEvento('clique', { onde: 'final' }); abrirWhats(d.mensagem || 'Oi, Anderson!', { local: 'lp_final', imovel: im?.codigo }); }}>{d.botao || 'Falar no WhatsApp'}</button>
        <footer className="lp-rot"><span>ANDERSON COSTA · NEGÓCIOS IMOBILIÁRIOS</span><span>{SITE.creci}</span><span>JARAGUÁ DO SUL E REGIÃO</span></footer>
      </div>
    </section>
  );
}
