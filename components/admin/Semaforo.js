'use client';
// Semáforo do Meu dia: separa a fila em vermelho (fazer agora), amarelo (resolver hoje) e verde (em dia).
// Não busca nada sozinho: recebe a fila da função assistente e é recalculado a cada "Checar agora".
import { useState } from 'react';
import { fone, hora } from '@/lib/admin/ia';

const haQuanto = (d) => { const h = Math.round((Date.now() - Date.parse(d)) / 36e5); return h < 1 ? 'há pouco' : h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dia${h >= 48 ? 's' : ''}`; };
const nome = (l) => l?.nome || fone(l?.whatsapp) || 'Cliente';

export function classificar(f) {
  const r = [], y = [], g = [];
  // Vermelho: cliente esperando resposta, tarefa atrasada ou de prioridade alta, visita sem confirmar
  for (const c of f.conversas.filter((c) => c.esperando)) {
    r.push({ k: `c${c.id}`, quem: nome(c.lead), oque: `Esperando sua resposta ${haQuanto(c.ultima)}`, trecho: c.trecho, conversa: c.id, lead: c.lead });
  }
  for (const x of f.agora) {
    const urgente = x.atrasada || x.alta || (x.tipo === 'visita' && x.status === 'solicitada');
    (urgente ? r : y).push({ k: `t${x.id}`, quem: x.lead ? nome(x.lead) : x.titulo, oque: x.lead ? x.titulo : '', quando: x.atrasada ? 'atrasada' : hora(x.quando), lead: x.lead, visita: x.tipo === 'visita' });
  }
  // Amarelo: curadorias para validar, perguntas sobre imóveis, leads esfriando
  for (const c of f.curadorias || []) y.push({ k: `cu${c.lead?.id}`, quem: nome(c.lead), oque: `Validar curadoria: ${c.imoveis.map((i) => i.codigo).join(', ')}`, lead: c.lead, ir: 'dia-cur' });
  for (const p of f.perguntas) y.push({ k: `p${p.codigo}`, quem: p.codigo, oque: `${p.itens.length} cliente${p.itens.length > 1 ? 's' : ''} esperando resposta sobre o imóvel`, ir: 'dia-perg' });
  for (const e of f.esfriando) y.push({ k: `e${e.id}`, quem: nome(e.lead), oque: `Esfriando, sem contato ${haQuanto(e.ultima)}${e.imovel ? ` · ${e.imovel}` : ''}`, lead: { ...e.lead, id: e.id } });
  // Verde: o que tem horário mais tarde hoje e ainda está no prazo
  for (const x of f.hoje) g.push({ k: `h${x.id}`, quem: x.lead ? nome(x.lead) : x.titulo, oque: x.lead ? x.titulo : '', quando: hora(x.quando), lead: x.lead, visita: x.tipo === 'visita' });
  return { r, y, g };
}

const LUZES = [
  ['r', 'Vermelho', 'fazer agora'],
  ['y', 'Amarelo', 'resolver hoje'],
  ['g', 'Verde', 'em dia'],
];

export default function Semaforo({ f, aoAbrirNegocio, aoAbrirConversa, aoIr }) {
  const grupos = classificar(f);
  const padrao = grupos.r.length ? 'r' : grupos.y.length ? 'y' : 'g';
  const [cor, setCor] = useState(null);
  const ativa = cor || padrao;
  const lista = grupos[ativa];
  const ir = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="sem">
      <div className="sem-luzes" role="tablist" aria-label="Semáforo do dia">
        {LUZES.map(([k, t, sub]) => (
          <button key={k} role="tab" aria-selected={ativa === k} className={`sem-luz sem-${k}${ativa === k ? ' on' : ''}`} onClick={() => setCor(k)}>
            <i aria-hidden="true" /><b>{grupos[k].length}</b><span>{t}</span><small>{sub}</small>
          </button>
        ))}
      </div>
      <div className={`sem-lista sem-${ativa}`}>
        {!lista.length && <p className="adm-sub">{ativa === 'g' ? 'Nada com horário mais tarde hoje.' : 'Nada aqui. Bom trabalho.'}</p>}
        {lista.map((x) => (
          <div key={x.k} className="sem-item">
            <i aria-hidden="true" />
            <div className="dia-txt">
              <b>{x.quem}{x.quando && <small className="sem-q"> · {x.quando}</small>}</b>
              {x.oque && <small>{x.oque}</small>}
              {x.trecho && <small className="sem-trecho">“{x.trecho}”</small>}
            </div>
            <div className="dia-acoes">
              {x.conversa && <button className="adm-btn adm-primario" onClick={() => aoAbrirConversa?.(x.conversa)}>Responder</button>}
              {!x.conversa && x.lead?.whatsapp && <a className="adm-btn adm-whats" href={`https://wa.me/${x.lead.whatsapp}`} target="_blank" rel="noopener">WhatsApp</a>}
              {x.lead?.id && <button className="adm-btn" onClick={() => aoAbrirNegocio?.(x.lead.id)}>Abrir</button>}
              {x.visita && <button className="adm-link" onClick={() => aoIr?.('agenda')}>agenda</button>}
              {x.ir && <button className="adm-link" onClick={() => ir(x.ir)}>ver</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
