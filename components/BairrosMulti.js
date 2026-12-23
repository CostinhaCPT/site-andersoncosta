'use client';
import { useEffect, useRef, useState } from 'react';
// Escolha de vários bairros: botão no estilo dos chips que abre uma lista com caixas de seleção e busca.
export default function BairrosMulti({ bairros, escolhidos, aoMudar }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const caixa = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  const nomes = new Map(bairros);
  const rotulo = !escolhidos.length ? 'Todos os bairros'
    : escolhidos.length === 1 ? nomes.get(escolhidos[0]) || 'Bairro'
    : `${nomes.get(escolhidos[0]) || 'Bairro'} +${escolhidos.length - 1}`;
  const sem = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const visiveis = busca ? bairros.filter(([, n]) => sem(n).includes(sem(busca))) : bairros;
  const alternar = (s) => aoMudar(escolhidos.includes(s) ? escolhidos.filter((x) => x !== s) : [...escolhidos, s]);
  return (
    <div className="multi" ref={caixa}>
      <button type="button" className={'chip chip-multi' + (escolhidos.length ? ' on' : '')} aria-expanded={aberto} aria-haspopup="true" onClick={() => setAberto((a) => !a)}>
        <span className="sr">Bairros: </span>{rotulo}
      </button>
      {aberto && (
        <div className="multi-painel" role="group" aria-label="Escolha um ou mais bairros">
          <input className="multi-busca" type="search" placeholder="Buscar bairro" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus={typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches} />
          <ul className="multi-lista">
            {visiveis.map(([s, n]) => (
              <li key={s}><label><input type="checkbox" checked={escolhidos.includes(s)} onChange={() => alternar(s)} /><span>{n}</span></label></li>
            ))}
            {!visiveis.length && <li className="muted multi-vazio">Nenhum bairro com esse nome.</li>}
          </ul>
          <div className="multi-rodape">
            <button type="button" className="chip-limpar" onClick={() => aoMudar([])} disabled={!escolhidos.length}>Limpar</button>
            <button type="button" className="btn-pronto" onClick={() => setAberto(false)}>Ver {escolhidos.length ? 'imóveis' : 'todos'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
