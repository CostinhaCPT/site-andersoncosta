'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { miniatura } from '@/lib/format';

// Escolha visual de imóvel no construtor: cartão do imóvel atual com foto, e "Trocar" abre a busca
// (código, título, bairro ou tipo) com miniatura, bairro e preço. Usado no topo, na lista e nos blocos de um imóvel.
const brl = (v) => (v ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) : 'sem preço');
const sem = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function CartaoImovel({ i, codigo, children }) {
  if (!i) return <div className="adm-esc-cartao vazio"><span>{codigo ? `${codigo} não está mais disponível` : 'Nenhum imóvel escolhido'}</span>{children}</div>;
  const foto = i.fotos?.[0];
  return (
    <div className="adm-esc-cartao">
      {foto ? <img src={miniatura(foto)} alt="" loading="lazy" /> : <span className="adm-esc-semfoto" />}
      <span className="adm-esc-info"><b>{i.titulo}</b><small>{i.codigo} · {i.bairro} · {brl(i.preco)}{i.rascunho ? ' · fora do site' : ''}</small></span>
      {children}
    </div>
  );
}

export default function EscolherImovel({ im, valor, aoMudar, rotulo = 'Imóvel', abrirJa = false, aoFechar }) {
  const [aberto, setAberto] = useState(abrirJa);
  const [busca, setBusca] = useState('');
  const campo = useRef(null);
  useEffect(() => { if (aberto) campo.current?.focus(); }, [aberto]);
  const atual = valor ? im.mapa[String(valor).toUpperCase()] : null;
  const lista = useMemo(() => {
    const q = sem(busca).split(' ').filter(Boolean);
    return Object.values(im.mapa).filter((i) => !q.length || q.every((p) => sem(`${i.codigo} ${i.titulo} ${i.bairro} ${i.tipo} ${i.cidade}`).includes(p))).slice(0, 60);
  }, [busca, im.mapa]);
  const fechar = () => { setAberto(false); setBusca(''); aoFechar?.(); };
  const escolher = (c) => { aoMudar(c); fechar(); };
  return (
    <div className="adm-esc">
      {rotulo && <span className="adm-esc-rotulo">{rotulo}</span>}
      {!aberto && <CartaoImovel i={atual} codigo={valor}><button type="button" className="adm-btn" onClick={() => setAberto(true)}>{valor ? 'Trocar' : 'Escolher'}</button></CartaoImovel>}
      {aberto && (
        <div className="adm-esc-painel">
          <div className="adm-esc-busca">
            <input ref={campo} type="search" placeholder="Buscar por bairro, tipo, código ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') fechar(); if (e.key === 'Enter' && lista[0]) { e.preventDefault(); escolher(lista[0].codigo); } }} />
            <button type="button" className="adm-link" onClick={fechar}>Cancelar</button>
          </div>
          <ul className="adm-esc-lista">
            {lista.map((i) => (
              <li key={i.codigo}>
                <button type="button" className={i.codigo === valor ? 'on' : ''} onClick={() => escolher(i.codigo)}>
                  {i.fotos?.[0] ? <img src={miniatura(i.fotos[0])} alt="" loading="lazy" /> : <span className="adm-esc-semfoto" />}
                  <span className="adm-esc-info"><b>{i.titulo}</b><small>{i.bairro} · {brl(i.preco)} · {i.codigo}</small></span>
                </button>
              </li>
            ))}
            {!lista.length && <li className="adm-sub">Nenhum imóvel com essa busca.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

// Fotos do imóvel do topo: toque para escolher qual aparece no banner
export function FotosDoImovel({ i, valor, aoMudar }) {
  const fotos = i?.fotos || [];
  if (!fotos.length) return null;
  return (
    <div className="adm-esc-fotos" role="group" aria-label="Foto do topo">
      {fotos.slice(0, 24).map((f) => (
        <button key={f} type="button" className={f === valor ? 'on' : ''} onClick={() => aoMudar(f)} aria-pressed={f === valor}><img src={miniatura(f)} alt="" loading="lazy" /></button>
      ))}
    </div>
  );
}
