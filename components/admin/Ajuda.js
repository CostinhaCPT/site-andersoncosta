'use client';
// Ajuda do admin: manual por tela, perguntas frequentes, Novidades (o que mudou em cada publicação)
// e a IA "Pergunte ao admin", que responde com base no mesmo manual (lib/admin/manual.js) e nas Novidades.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { chamarFuncao } from '@/lib/admin/ia';
import { MANUAL, manualTexto } from '@/lib/admin/manual';

const TIPO = { novo: 'Novo', melhoria: 'Melhoria', correcao: 'Correção' };
const VISTO = 'adm-novidades-visto';
const dataBr = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

// Quantas novidades você ainda não viu (para o selo no menu)
export function useNovidadesNaoVistas() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let visto = '';
    try { visto = localStorage.getItem(VISTO) || ''; } catch { /* navegador sem armazenamento */ }
    let q = sb().from('novidades').select('id', { count: 'exact', head: true });
    if (visto) q = q.gt('publicado_em', visto);
    q.then(({ count }) => setN(count || 0));
  }, []);
  return [n, () => { try { localStorage.setItem(VISTO, new Date().toISOString()); } catch { /* idem */ } setN(0); }];
}

function Secao({ s, aberta }) {
  return (
    <details className="aj-secao" open={aberta}>
      <summary><b>{s.titulo}</b><small>{s.resumo}</small></summary>
      {s.passos.length > 0 && <><h3>Como usar</h3><ol>{s.passos.map((p, i) => <li key={i}>{p}</li>)}</ol></>}
      {s.dicas.length > 0 && <><h3>Boas práticas</h3><ul className="aj-dicas">{s.dicas.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
      {s.faq.length > 0 && <><h3>Perguntas frequentes</h3>{s.faq.map(([p, r], i) => <details key={i} className="aj-faq"><summary>{p}</summary><p>{r}</p></details>)}</>}
    </details>
  );
}

export function Pergunte({ aba, compacta }) {
  const [hist, setHist] = useState([]);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const fim = useRef(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }); }, [hist.length, carregando]);
  const perguntar = async (e, q) => {
    e?.preventDefault();
    const pergunta = (q ?? texto).trim();
    if (!pergunta || carregando) return;
    const novo = [...hist, { papel: 'eu', texto: pergunta }];
    setHist(novo); setTexto(''); setCarregando(true);
    try {
      const r = await chamarFuncao('ajuda', { pergunta, aba, manual: manualTexto(), historico: hist });
      setHist([...novo, { papel: 'ia', texto: r.resposta }]);
    } catch (err) {
      setHist([...novo, { papel: 'ia', texto: 'Não consegui responder agora: ' + err.message }]);
    }
    setCarregando(false);
  };
  const sugestoes = ['Como respondo um lead pelo meu número?', 'O que roda sozinho e quando?', 'Como funciona o follow-up?'];
  return (
    <div className={`aj-chat${compacta ? ' compacta' : ''}`}>
      <div className="aj-msgs" aria-live="polite">
        {!hist.length && (
          <div className="aj-vazio">
            <p className="adm-sub">Pergunte qualquer coisa sobre o uso do admin.</p>
            <div className="aj-sug">{sugestoes.map((s) => <button key={s} className="adm-link" onClick={() => perguntar(null, s)}>{s}</button>)}</div>
          </div>
        )}
        {hist.map((m, i) => <div key={i} className={`aj-msg ${m.papel}`}>{m.texto}</div>)}
        {carregando && <div className="aj-msg ia">Pensando…</div>}
        <div ref={fim} />
      </div>
      <form className="aj-form" onSubmit={perguntar}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: como marco uma visita?" aria-label="Sua pergunta" />
        <button className="adm-btn adm-primario" disabled={!texto.trim() || carregando}>Perguntar</button>
      </form>
    </div>
  );
}

function Novidades({ aoVer }) {
  const [itens, setItens] = useState(null);
  useEffect(() => {
    sb().from('novidades').select('id, publicado_em, tipo, titulo, texto, aba').order('publicado_em', { ascending: false }).limit(60)
      .then(({ data }) => { setItens(data || []); aoVer?.(); });
  }, [aoVer]);
  if (itens === null) return <p className="adm-sub">Carregando…</p>;
  if (!itens.length) return <p className="adm-sub">Nenhuma novidade registrada ainda.</p>;
  return (
    <ul className="aj-novidades">
      {itens.map((n) => (
        <li key={n.id}>
          <span className={`aj-tipo t-${n.tipo}`}>{TIPO[n.tipo] || n.tipo}</span>
          <div><b>{n.titulo}</b><small>{dataBr(n.publicado_em)}</small><p>{n.texto}</p></div>
        </li>
      ))}
    </ul>
  );
}

// Aba Ajuda: manual completo com busca, Novidades e a IA
export default function Ajuda({ aoVerNovidades }) {
  const [sub, setSub] = useState('manual');
  const [q, setQ] = useState('');
  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return MANUAL;
    return MANUAL.filter((s) => JSON.stringify(s).toLowerCase().includes(t));
  }, [q]);
  const verNov = useCallback(() => aoVerNovidades?.(), [aoVerNovidades]);
  return (
    <div className="aj">
      <div className="adm-cabeca"><div><h1>Ajuda</h1><p className="adm-sub">Manual do admin, perguntas frequentes, o que mudou e uma IA que conhece o sistema.</p></div></div>
      <div className="aj-abas" role="tablist">
        {[['manual', 'Manual'], ['pergunte', 'Pergunte ao admin'], ['novidades', 'Novidades']].map(([id, n]) => (
          <button key={id} role="tab" aria-selected={sub === id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}>{n}</button>
        ))}
      </div>
      {sub === 'manual' && (
        <>
          <label className="adm-busca-campo aj-busca"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no manual (ex.: follow-up, visita, fotos)" /></label>
          {!filtradas.length && <p className="adm-sub">Nada no manual sobre isso. Tente a aba "Pergunte ao admin".</p>}
          {filtradas.map((s) => <Secao key={s.id} s={s} aberta={!!q.trim()} />)}
        </>
      )}
      {sub === 'pergunte' && <Pergunte aba="ajuda" />}
      {sub === 'novidades' && <Novidades aoVer={verNov} />}
    </div>
  );
}

// Botão "?" de cada tela: abre a seção daquela tela e a IA, sem sair do lugar
export function AjudaDaTela({ aba }) {
  const [aberto, setAberto] = useState(false);
  const s = MANUAL.find((x) => x.id === aba);
  if (aba === 'ajuda') return null;
  return (
    <>
      <button className="aj-fab" onClick={() => setAberto(true)} aria-label="Ajuda desta tela">?</button>
      {aberto && (
        <div className="aj-gaveta-fundo" onClick={() => setAberto(false)}>
          <aside className="aj-gaveta" role="dialog" aria-label="Ajuda desta tela" onClick={(e) => e.stopPropagation()}>
            <div className="aj-gaveta-topo"><b>Ajuda{s ? `: ${s.titulo}` : ''}</b><button className="adm-link" onClick={() => setAberto(false)}>Fechar</button></div>
            {s && <Secao s={s} aberta />}
            <h3>Pergunte ao admin</h3>
            <Pergunte aba={aba} compacta />
          </aside>
        </div>
      )}
    </>
  );
}
