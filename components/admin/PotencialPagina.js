'use client';
// Tela "Potencial": análise de crédito e potencial de compra, para um lead do CRM ou avulsa.
// Uso interno. A Lu só pergunta e guarda; quem analisa e decide é o Anderson.
import { useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { fone, soNumeros } from '@/lib/admin/ia';
import { rotuloEtapa } from '@/lib/admin/crm';
import { calcular, interesse, brl } from '@/lib/admin/potencial';
import Potencial from './Potencial';

const VAZIO = { id: null, nome: '', whatsTxt: '', imovel_codigo: '', valorTxt: '', etapa: 'novo', campos: { potencial: {} } };

export default function PotencialPagina({ aoAbrirNegocio }) {
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState([]);
  const [carteira, setCarteira] = useState(null);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregarCarteira = () => sb().from('leads').select('id,nome,whatsapp,etapa,imovel_codigo,valor,campos,prazo_compra,ultima_atividade,atualizado_em,criado_em,motivacao_forte,decisores_alinhados')
    .not('etapa', 'in', '(venda,perdido)').not('campos->potencial->>renda', 'is', null).order('atualizado_em', { ascending: false }).limit(100)
    .then(({ data }) => setCarteira(data || []));
  useEffect(() => { carregarCarteira(); }, []);
  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2) { setAchados([]); return; }
    const t = setTimeout(() => {
      const d = q.replace(/\D/g, '');
      sb().from('leads').select('id,nome,whatsapp,etapa,imovel_codigo').or(`nome.ilike.%${q.replace(/[%,()]/g, '')}%${d.length >= 4 ? `,whatsapp.ilike.%${d}%` : ''}`)
        .order('atualizado_em', { ascending: false }).limit(8).then(({ data }) => setAchados(data || []));
    }, 250);
    return () => clearTimeout(t);
  }, [busca]);

  const abrir = async (id) => {
    setMsg('');
    const { data } = await sb().from('leads').select('*').eq('id', id).single();
    if (data) setF({ ...data, whatsTxt: fone(data.whatsapp), valorTxt: data.valor ?? '', campos: { ...(data.campos || {}), potencial: data.campos?.potencial || {} } });
    setBusca(''); setAchados([]);
  };

  const salvar = async () => {
    setSalvando(true); setMsg('');
    const campos = f.campos || {};
    const base = { campos, imovel_codigo: String(f.imovel_codigo || '').trim().toUpperCase() || null, faixa_max: f.faixa_max || null, atualizado_em: new Date().toISOString() };
    const valor = Number(String(f.valorTxt ?? '').replace(/\D/g, '')) || null;
    let r;
    if (f.id) r = await sb().from('leads').update({ ...base, ...(valor ? { valor } : {}) }).eq('id', f.id).select('id').single();
    else {
      if (!f.nome.trim() && !soNumeros(f.whatsTxt)) { setSalvando(false); return setMsg('Para guardar a análise, coloque o nome ou o WhatsApp do cliente. Ou só use a análise sem salvar.'); }
      r = await sb().from('leads').insert({ ...base, nome: f.nome.trim() || null, whatsapp: soNumeros(f.whatsTxt) || null, etapa: 'em_conversa', funil: 'compra', valor, ultima_atividade: new Date().toISOString() }).select('id').single();
    }
    setSalvando(false);
    if (r.error) return setMsg('Não salvou: ' + r.error.message);
    setF({ ...f, id: r.data.id });
    setMsg(f.id ? 'Análise salva no negócio.' : 'Negócio criado no Pipeline com esta análise.');
    carregarCarteira();
  };

  const ranking = useMemo(() => (carteira || []).map((l) => {
    const r = calcular(l.campos?.potencial || {}, { alvo: l.valor ? { preco: Number(l.valor) } : null });
    return { l, r, int: interesse(l) };
  }).sort((a, b) => (b.r.nota ?? -1) - (a.r.nota ?? -1)), [carteira]);

  if (f) {
    const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
    return (
      <section className="adm-pagina adm-editor">
        <button className="adm-link" onClick={() => { setF(null); setMsg(''); }}>← Potencial de compra</button>
        <div className="adm-cabeca">
          <div>
            <h1>{f.id ? f.nome || fone(f.whatsapp) || 'Cliente' : 'Nova análise'}</h1>
            <p className="adm-sub">{f.id ? <>{rotuloEtapa(f.etapa)} · <button className="adm-link" onClick={() => aoAbrirNegocio?.(f.id)}>abrir no Pipeline</button></> : 'Análise avulsa. Se salvar, vira um negócio no Pipeline.'}</p>
          </div>
          <button className="adm-btn adm-primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : f.id ? 'Salvar análise' : 'Salvar e criar negócio'}</button>
        </div>
        {msg && <p className="adm-msg">{msg}</p>}
        <div className="adm-bloco">
          <div className="adm-grade2">
            {!f.id && <>
              <label className="adm-campo"><span>Nome do cliente</span><input value={f.nome} onChange={set('nome')} /></label>
              <label className="adm-campo"><span>WhatsApp</span><input inputMode="tel" value={f.whatsTxt} onChange={set('whatsTxt')} /></label>
            </>}
            <label className="adm-campo"><span>Imóvel que ele quer (código)</span><input placeholder="DM-409" value={f.imovel_codigo || ''} onChange={set('imovel_codigo')} /></label>
            {!String(f.imovel_codigo || '').trim() && <label className="adm-campo"><span>Ou o valor do imóvel (R$)</span><input inputMode="numeric" value={f.valorTxt ?? ''} onChange={set('valorTxt')} /></label>}
          </div>
        </div>
        <Potencial f={f} setF={setF} />
      </section>
    );
  }

  return (
    <section className="adm-pagina">
      <div className="adm-cabeca">
        <div><h1>Potencial de compra</h1><p className="adm-sub">Antes de mandar ao correspondente, veja se o cliente tem perfil e quais saídas existem. Uso interno.</p></div>
        <button className="adm-btn adm-primario" onClick={() => setF({ ...VAZIO, campos: { potencial: {} } })}>+ Nova análise</button>
      </div>
      <div className="adm-bloco">
        <label className="adm-campo"><span>Analisar um cliente do CRM</span><input placeholder="Nome ou WhatsApp" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        {achados.length > 0 && <div className="dia-lista">{achados.map((l) => (
          <button key={l.id} className="dia-item pot-achado" onClick={() => abrir(l.id)}>
            <span className="dia-txt"><b>{l.nome || fone(l.whatsapp) || 'Sem nome'}</b><small>{rotuloEtapa(l.etapa)}{l.imovel_codigo ? ` · ${l.imovel_codigo}` : ''}{l.whatsapp ? ` · ${fone(l.whatsapp)}` : ''}</small></span>
          </button>
        ))}</div>}
      </div>
      <div className="adm-bloco">
        <h2>Clientes já analisados</h2>
        {!carteira ? <p className="adm-sub">Carregando…</p> : !ranking.length ? <p className="adm-sub">Nenhuma análise ainda. Comece por um cliente que pediu simulação.</p> : (
          <div className="dia-lista">{ranking.map(({ l, r, int }) => (
            <button key={l.id} className="dia-item pot-achado" onClick={() => abrir(l.id)}>
              <span className="dia-txt"><b>{l.nome || fone(l.whatsapp) || 'Sem nome'}</b>
                <small>{r.incompleto ? 'falta a renda' : `teto ${brl(r.teto)} · ${r.faixa[1]}`}{l.imovel_codigo ? ` · ${l.imovel_codigo}` : ''}</small></span>
              <span className="pot-notas">
                <span className={`adm-termo ${r.incompleto ? 't-frio' : r.faixa[0] === 'pronto' ? 't-quente' : r.faixa[0] === 'ajuste' ? 't-morno' : 't-gelado'}`}>{r.incompleto ? '?' : r.nota} cap.</span>
                <span className="adm-termo t-frio">{int} int.</span>
              </span>
            </button>
          ))}</div>
        )}
      </div>
    </section>
  );
}
