'use client';
import { useMemo, useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Card from './Card';
import { digitos, deFaixa, noIntervalo } from '@/lib/valor';
import CampoValor from './CampoValor';
import BairrosMulti from './BairrosMulti';
import { opcoesBairros, casaBairro } from '@/lib/bairros-busca';
import { COMODIDADES, temTodas } from '@/lib/comodidades';
// Tipo e bairro aceitam vários valores, separados por vírgula na URL (?tipo=casa,geminado&bairro=amizade,centro)
const varios = (v) => (v ? String(v).split(',').filter(Boolean) : []);
const CHAVES = ['bairro', 'tipo', 'de', 'ate', 'quartos', 'com', 'ordem'];
const selecionado = (i) => (i.destaque || /^AC-/.test(i.codigo) ? 1 : 0);
export default function Catalogo({ lista, inicial = {}, curadoria = true }) {
  const [f, setF] = useState({ bairro: '', tipo: '', de: '', ate: '', quartos: '', com: '', ordem: 'selecionados', ...inicial });
  const [mais, setMais] = useState(false);
  // Mostra de 24 em 24: com os 349 de uma vez o celular (Safari, Chrome e Brave) travava ou recarregava a página
  const PASSO = 24;
  const [qtd, setQtd] = useState(PASSO);
  const fim = useRef(null);
  useEffect(() => { setQtd(PASSO); }, [f]);
  // Carrega o próximo bloco sozinho quando o botão chega perto da tela
  useEffect(() => {
    const el = fim.current; if (!el || !('IntersectionObserver' in window)) return;
    const o = new IntersectionObserver((e) => { if (e[0].isIntersecting) setQtd((q) => q + PASSO); }, { rootMargin: '600px 0px' });
    o.observe(el); return () => o.disconnect();
  }, [qtd, f]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const n = {}; CHAVES.forEach((k) => p.get(k) && (n[k] = p.get(k)));
    if (n.de) n.de = digitos(n.de); if (n.ate) n.ate = digitos(n.ate);
    const antiga = deFaixa(p.get('faixa')); if (antiga && !n.de && !n.ate) { [n.de, n.ate] = antiga; }
    if (Object.keys(n).length) setF((x) => ({ ...x, ...n }));
    if (n.com) setMais(true);
  }, []);
  const mudar = (k, valor) => {
    const v = { ...f, [k]: valor }; setF(v);
    const p = new URLSearchParams(); CHAVES.forEach((x) => v[x] && !(x === 'ordem' && v[x] === 'selecionados') && !(inicial[x] && inicial[x] === v[x]) && p.set(x, v[x]));
    window.history.replaceState(null, '', p.toString() ? '?' + p : window.location.pathname);
  };
  const alternar = (k, valor) => mudar(k, f[k] === valor ? '' : valor);
  const alternarVarios = (k, valor) => { const a = varios(f[k]); mudar(k, (a.includes(valor) ? a.filter((x) => x !== valor) : [...a, valor]).join(',')); };
  const tiposSel = varios(f.tipo), bairrosSel = varios(f.bairro);
  const bairros = useMemo(() => opcoesBairros(lista), [lista]);
  const contaTipo = lista.reduce((m, i) => m.set(i.tipoSlug, (m.get(i.tipoSlug) || 0) + 1), new Map());
  const tipos = [...new Map(lista.map((i) => [i.tipoSlug, i.tipo])).entries()].sort((a, b) => (contaTipo.get(b[0]) || 0) - (contaTipo.get(a[0]) || 0));
  const res = useMemo(() => lista
    .filter((i) => casaBairro(i, varios(f.bairro)))
    .filter((i) => { const t = varios(f.tipo); return !t.length || t.includes(i.tipoSlug); })
    .filter((i) => noIntervalo(i, f.de, f.ate))
    .filter((i) => !f.quartos || i.quartos >= +f.quartos)
    .filter((i) => temTodas(i, varios(f.com)))
    .sort((a, b) => {
      if (f.ordem === 'menor') return (a.preco || 9e12) - (b.preco || 9e12);
      if (f.ordem === 'novos') return String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')) || (b.preco || 0) - (a.preco || 0);
      if (f.ordem === 'selecionados') return selecionado(b) - selecionado(a) || (b.preco || 0) - (a.preco || 0);
      return (b.preco || 0) - (a.preco || 0);
    }), [f, lista]);
  const chip = (k, valor, rotulo) => <button key={k + valor} type="button" className={'chip' + (f[k] === valor ? ' on' : '')} aria-pressed={f[k] === valor} onClick={() => alternar(k, valor)}>{rotulo}</button>;
  const limpo = !f.bairro && !f.tipo && !f.de && !f.ate && !f.quartos && !f.com;
  const comSel = varios(f.com);
  // Só mostra comodidade que existe em pelo menos 1 imóvel da lista; conta quantos têm
  const contaCom = useMemo(() => { const m = new Map(); lista.forEach((i) => (i.comodidades || []).forEach((c) => m.set(c, (m.get(c) || 0) + 1))); return m; }, [lista]);
  const comDisp = COMODIDADES.filter(([k]) => contaCom.get(k));
  const nome = tiposSel.length === 1 ? (tipos.find(([s]) => s === tiposSel[0])?.[1] || null) : null;
  const chipTipo = (s, n) => { const on = tiposSel.includes(s); return <button key={'tipo' + s} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => alternarVarios('tipo', s)}>{n}</button>; };
  const itens = res.slice(0, qtd);
  return (
    <>
      <div className="filtros2">
        <div className="chips" role="group" aria-label="Filtros">
          {!inicial.tipo && tipos.map(([s, n]) => chipTipo(s, n))}
          {!inicial.tipo && <span className="chips-sep" aria-hidden="true" />}
          <div className={'chip chip-valor' + (f.de || f.ate ? ' on' : '')} role="group" aria-label="Valor">
            <CampoValor valor={f.de} aoMudar={(v) => mudar('de', v)} rotulo="Valor de, em milhares de reais" dica="De" />
            <i aria-hidden="true">a</i>
            <CampoValor valor={f.ate} aoMudar={(v) => mudar('ate', v)} rotulo="Valor até, em milhares de reais" dica="Até" />
          </div>
          <span className="chips-sep" aria-hidden="true" />
          {chip('quartos', '3', '3+ quartos')}
          {comDisp.length > 0 && <button type="button" className={'chip chip-mais' + (comSel.length ? ' on' : '')} aria-expanded={mais} onClick={() => setMais(!mais)}>Mais filtros{comSel.length ? ` (${comSel.length})` : ''}</button>}
          {!inicial.bairro && (
            <BairrosMulti opcoes={bairros} escolhidos={bairrosSel} aoMudar={(a) => mudar('bairro', a.join(','))} />
          )}
          {!limpo && <button type="button" className="chip-limpar" onClick={() => { setF({ ...f, bairro: inicial.bairro || '', tipo: inicial.tipo || '', de: '', ate: '', quartos: '', com: '' }); window.history.replaceState(null, '', window.location.pathname); }}>Limpar</button>}
        </div>
        {mais && comDisp.length > 0 && (
          <div className="chips chips-com" role="group" aria-label="Comodidades">
            {comDisp.map(([k, n]) => { const on = comSel.includes(k); return <button key={'com' + k} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => alternarVarios('com', k)}>{n}</button>; })}
            <small className="chips-nota">Conferido na ficha do imóvel e no anúncio. Na dúvida, me pergunte antes da visita.</small>
          </div>
        )}
        <div className="filtros2-base">
          <span className="num">{res.length} {res.length === 1 ? 'imóvel' : 'imóveis'}{nome && !inicial.tipo ? ` · ${nome}` : ''}</span>
          <label className="ordem">Ordenar por
            <select value={f.ordem} onChange={(e) => mudar('ordem', e.target.value)}>
              <option value="selecionados">Selecionados por mim</option>
              <option value="maior">Maior preço</option>
              <option value="menor">Menor preço</option>
              <option value="novos">Mais novos</option>
            </select>
          </label>
        </div>
      </div>
      {res.length ? <>
        <h2 className="sr">Resultados</h2>
        <div className="grade3">
          {itens.slice(0, 6).map((i, k) => <Card key={i.codigo} i={i} prioridade={k < 2} />)}
          {curadoria && itens.length > 6 && (
            <div className="faixa-curadoria">
              <div><b>{res.length} imóveis é muita coisa. Quer que eu escolha os 3 que fazem sentido para você?</b><span>Me conta sua rotina e o que não pode faltar. A curadoria é gratuita.</span></div>
              <Link href="/curadoria/" className="btn btn-claro">Quero minha curadoria</Link>
            </div>
          )}
          {itens.slice(6).map((i) => <Card key={i.codigo} i={i} />)}
        </div>
        {qtd < res.length && <p ref={fim} style={{ marginTop: 48, textAlign: 'center' }}><button type="button" className="btn btn-borda" onClick={() => setQtd((q) => q + PASSO)}>Mostrar mais ({res.length - qtd})</button></p>}
      </> : <p className="muted" style={{ padding: '40px 0' }}>Nenhum imóvel com esses filtros. <Link href="/curadoria/">Peça uma curadoria</Link> e eu procuro para você, inclusive fora do site.</p>}
    </>
  );
}
