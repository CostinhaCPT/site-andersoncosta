'use client';
// Semáforo do Meu dia: substitui o "Decidir agora". Vermelho = fazer agora, amarelo = resolver hoje, verde = em dia.
// Só organiza: os cartões vêm do Meu dia (render), e o que já tem bloco próprio abaixo aparece como atalho (extras).
import { useState } from 'react';

const LUZES = [
  ['r', 'Vermelho', 'fazer agora'],
  ['y', 'Amarelo', 'resolver hoje'],
  ['g', 'Verde', 'em dia'],
];

export default function Semaforo({ grupos, extras = [], render }) {
  const total = { r: grupos.r.length, y: grupos.y.length + extras.reduce((n, e) => n + e.n, 0), g: grupos.g.length };
  const padrao = total.r ? 'r' : total.y ? 'y' : 'g';
  const [cor, setCor] = useState(null);
  const ativa = cor || padrao;
  const ir = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="sem">
      <div className="sem-luzes" role="tablist" aria-label="Semáforo do dia">
        {LUZES.map(([k, t, sub]) => (
          <button key={k} role="tab" aria-selected={ativa === k} className={`sem-luz sem-${k}${ativa === k ? ' on' : ''}`} onClick={() => setCor(k)}>
            <i aria-hidden="true" /><b>{total[k]}</b><span>{t}</span><small>{sub}</small>
          </button>
        ))}
      </div>
      <div className={`sem-lista sem-${ativa}`}>
        {!total[ativa] && <p className="adm-sub">{ativa === 'g' ? 'Nada com horário mais tarde hoje.' : 'Nada aqui. Bom trabalho.'}</p>}
        {grupos[ativa].map((x) => render(x, ativa))}
        {ativa === 'y' && extras.length > 0 && (
          <div className="sem-extras">
            {extras.map((e) => <button key={e.id} className="adm-link" onClick={() => ir(e.id)}>{e.n} {e.t}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}
