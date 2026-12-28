'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buscar } from '@/lib/bairros-busca';
// Escolha de vários bairros com busca: abre a lista toda; digitar filtra (sem acento, por parte do nome e tolerando erro).
// variante "chip" (catálogo) ou "campo" (busca da home). No celular o painel abre como gaveta de baixo para cima.
const rotuloDe = (o) => o.nome + (o.mostraCidade ? ' · ' + o.cidade : '');
export default function BairrosMulti({ opcoes, escolhidos, aoMudar, variante = 'chip' }) {
  const [aberto, setAberto] = useState(false);
  const [direita, setDireita] = useState(false);
  const [busca, setBusca] = useState('');
  const caixa = useRef(null), campo = useRef(null), painel = useRef(null);
  // No celular a gaveta vai direto no body: a barra de filtros fixa do catálogo prenderia o painel dentro dela
  const [gaveta, setGaveta] = useState(false);
  useEffect(() => { const q = window.matchMedia('(max-width: 680px)'); const f = () => setGaveta(q.matches); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  useEffect(() => {
    if (!aberto) { setBusca(''); return; }
    const fora = (e) => { if (caixa.current?.contains(e.target) || painel.current?.contains(e.target)) return; setAberto(false); };
    const esc = (e) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', esc);
    campo.current?.focus({ preventScroll: true });
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  const porChave = new Map(opcoes.map((o) => [o.chave, o]));
  // Link antigo só com o bairro (?bairro=centro) vale para todas as cidades: mostra só o nome
  const nomeDe = (k) => (porChave.get(k) ? rotuloDe(porChave.get(k)) : opcoes.find((o) => o.slug === k)?.nome || 'Bairro');
  const rotulo = !escolhidos.length ? 'Todos os bairros' : escolhidos.length === 1 ? nomeDe(escolhidos[0]) : `${nomeDe(escolhidos[0])} +${escolhidos.length - 1}`;
  const visiveis = buscar(opcoes, busca);
  const alternar = (k) => {
    aoMudar(escolhidos.includes(k) ? escolhidos.filter((x) => x !== k) : [...escolhidos, k]);
    if (busca) { setBusca(''); campo.current?.focus({ preventScroll: true }); }
  };
  // Perto da borda direita da tela, o painel abre alinhado à direita do botão
  const abrir = () => { if (!aberto && caixa.current) { const r = caixa.current.getBoundingClientRect(); setDireita(r.left + 376 > window.innerWidth); } setAberto((a) => !a); };
  const teclas = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (busca && visiveis[0]) alternar(visiveis[0].chave); } };
  return (
    <div className={variante === 'campo' ? 'multi busca-campo busca-bairro' : 'multi'} ref={caixa}>
      {variante === 'campo' ? (
        <button type="button" className="busca-bairro-btn" aria-expanded={aberto} aria-haspopup="true" onClick={abrir}>
          <span>Bairro</span><b className={escolhidos.length ? '' : 'vazio'}>{rotulo}</b>
        </button>
      ) : (
        <button type="button" className={'chip chip-multi' + (escolhidos.length ? ' on' : '')} aria-expanded={aberto} aria-haspopup="true" onClick={abrir}>
          <em className="sr">Bairros: </em>{rotulo}
        </button>
      )}
      {aberto && (() => { const conteudo = (
        <>
          <div className="multi-fundo" aria-hidden="true" onClick={() => setAberto(false)} />
          <div className={'multi-painel' + (direita ? ' a-direita' : '')} ref={painel} role="dialog" aria-label="Escolha um ou mais bairros">
            <input ref={campo} className="multi-busca" type="search" inputMode="search" enterKeyHint="search" autoComplete="off" placeholder="Buscar bairro" aria-label="Buscar bairro" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={teclas} />
            {!!escolhidos.length && (
              <div className="multi-etiquetas" aria-label="Bairros escolhidos">
                {escolhidos.map((k) => <button key={k} type="button" className="multi-etiqueta" onClick={() => alternar(k)} aria-label={'Tirar ' + nomeDe(k)}>{nomeDe(k)} <i aria-hidden="true">×</i></button>)}
              </div>
            )}
            <ul className="multi-lista">
              {visiveis.map((o) => (
                <li key={o.chave}><label><input type="checkbox" checked={escolhidos.includes(o.chave)} onChange={() => alternar(o.chave)} />
                  <b className="multi-nome">{o.nome}{o.mostraCidade && <small> · {o.cidade}</small>}</b><small className="multi-total">{o.total}</small></label></li>
              ))}
              {!visiveis.length && <li className="muted multi-vazio">Nenhum bairro com esse nome. Confira a escrita ou veja todos apagando a busca.</li>}
            </ul>
            <div className="multi-rodape">
              <button type="button" className="chip-limpar" onClick={() => aoMudar([])} disabled={!escolhidos.length}>Limpar</button>
              <button type="button" className="btn-pronto" onClick={() => setAberto(false)}>{escolhidos.length ? 'Pronto' : 'Ver todos'}</button>
            </div>
          </div>
        </>
      ); return gaveta ? createPortal(conteudo, document.body) : conteudo; })()}
    </div>
  );
}
