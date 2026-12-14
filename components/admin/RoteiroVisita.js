'use client';
// Roteiro de visita: acha o cliente pelo WhatsApp ou pelo nome, mostra as curadorias que já foram enviadas
// e grava a visita em três lugares: na ficha do lead (campos.roteiro_visita e colunas de qualificação),
// na jornada do cliente (atividades) e em tarefas (próximo passo com data).
import { useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { fone, soNumeros } from '@/lib/admin/ia';
import { rotuloEtapa } from '@/lib/admin/crm';
import { SITE } from '@/lib/site';

const VAZIO = {
  imovel: '', dataVisita: '', decisores: '', faixa: '', pagamento: '', prazo: '', credito: '', outroCorretor: '',
  decisoresOk: false, motivacaoForte: false, dependeVenda: false,
  criterios: '', bloqueio: '', nota: '', falta: '', pacto: false, forte: '', objecao: '',
  tarefa: '', retorno: '', entrega: '',
};

// Mesma regra de link usada na tela de Páginas: curadorias da busca têm /curadoria/nome-xxxx
const linkDe = (slug, tipo) => `${SITE.dominio}/${tipo === 'curadoria' && /^[a-z0-9]+-[a-z0-9]{4}$/.test(slug || '') ? 'curadoria' : 'lp'}/${slug}`;

const dataBr = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');

function montarResumo(f, lead, curadorias) {
  const linhas = [
    `Visita: ${f.imovel || '[imóvel]'} em ${f.dataVisita ? dataBr(f.dataVisita + 'T12:00:00') : '[data]'}`,
    `Cliente: ${lead?.nome || '[nome]'}`,
    `Decisores: ${f.decisores || '[não informado]'}`,
    `Faixa e pagamento: ${f.faixa || '[não informado]'}, ${f.pagamento || '[não informado]'}`,
    `Prazo: ${f.prazo || '[não informado]'}. Crédito: ${f.credito || '[não informado]'}`,
    `Outro corretor: ${f.outroCorretor || '[não informado]'}`,
    `Critérios delas: ${f.criterios || '[não informado]'}`,
    `Bloqueio informado: ${f.bloqueio || '[não informado]'}`,
    `Nota (0 a 10): ${f.nota || '[não informada]'}. O que falta para 10: ${f.falta || '[não informado]'}`,
    `Pacto de abertura feito: ${f.pacto ? 'sim' : 'não'}`,
    `Ponto forte percebido: ${f.forte || '[não informado]'}`,
    `Objeção percebida: ${f.objecao || '[não informada]'}`,
    `Próximo passo: cliente fica de ${f.tarefa || '[tarefa]'} até ${f.retorno ? dataBr(f.retorno + 'T12:00:00') : '[data]'}. Eu entrego ${f.entrega || '[entrega e horário]'}.`,
    curadorias.length ? `Curadorias enviadas: ${curadorias.map((c) => linkDe(c.slug, c.tipo)).join(', ')}` : 'Curadorias enviadas: nenhuma encontrada',
  ];
  return linhas.join('\n');
}

export default function RoteiroVisita() {
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState([]);
  const [lead, setLead] = useState(null);
  const [curadorias, setCuradorias] = useState([]);
  const [f, setF] = useState(VAZIO);
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [historico, setHistorico] = useState([]);

  useEffect(() => {
    const q = busca.trim();
    const d = q.replace(/\D/g, '');
    if (q.length < 2) { setAchados([]); return; }
    const t = setTimeout(() => {
      const filtros = [`nome.ilike.%${q.replace(/[%,()]/g, '')}%`];
      if (d.length >= 8) filtros.push(`whatsapp.ilike.%${d.slice(-8)}%`);
      sb().from('leads').select('id,nome,whatsapp,etapa')
        .or(filtros.join(',')).order('atualizado_em', { ascending: false }).limit(6)
        .then(({ data }) => setAchados(data || []));
    }, 250);
    return () => clearTimeout(t);
  }, [busca]);

  const abrir = async (id) => {
    setMsg('');
    const { data: l } = await sb().from('leads').select('*').eq('id', id).single();
    if (!l) return setMsg('Não achei esse cliente.');
    const { data: lps } = await sb().from('lps').select('nome,slug,tipo,status,criado_em')
      .eq('lead_id', id).eq('tipo', 'curadoria').neq('status', 'arquivada').order('criado_em', { ascending: false });
    setLead(l);
    setCuradorias(lps || []);
    setHistorico(l.campos?.roteiro_visita || []);
    setF({
      ...VAZIO,
      dataVisita: new Date().toISOString().slice(0, 10),
      decisores: l.decisores || '', faixa: l.faixa_investimento || '', pagamento: l.pagamento || '',
      prazo: l.prazo || '', credito: l.credito || '', outroCorretor: l.outro_corretor || '',
      decisoresOk: !!l.decisores_alinhados, motivacaoForte: !!l.motivacao_forte, dependeVenda: !!l.depende_venda,
      imovel: l.imovel_codigo || '',
    });
    setBusca(''); setAchados([]);
  };

  const set = (k) => (e) => setF({ ...f, [k]: e.target && e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const resumo = useMemo(() => montarResumo(f, lead, curadorias), [f, lead, curadorias]);

  const salvar = async () => {
    if (!lead) return setMsg('Escolha o cliente antes de salvar.');
    setSalvando(true); setMsg('');
    const agora = new Date().toISOString();
    const entrada = {
      em: agora, imovel: f.imovel, data: f.dataVisita, criterios: f.criterios, bloqueio: f.bloqueio,
      nota: f.nota, falta: f.falta, pacto: f.pacto, forte: f.forte, objecao: f.objecao,
      tarefa: f.tarefa, retorno: f.retorno, entrega: f.entrega,
      curadorias: curadorias.map((c) => c.slug),
    };
    const campos = { ...(lead.campos || {}), roteiro_visita: [...(lead.campos?.roteiro_visita || []), entrada] };
    const colunas = {
      decisores: f.decisores || null, faixa_investimento: f.faixa || null, pagamento: f.pagamento || null,
      prazo: f.prazo || null, credito: f.credito || null, outro_corretor: f.outroCorretor || null,
      decisores_alinhados: f.decisoresOk, motivacao_forte: f.motivacaoForte, depende_venda: f.dependeVenda,
      proxima_acao: f.tarefa || null, proxima_acao_em: f.retorno ? `${f.retorno}T09:00:00-03:00` : null,
      campos, ultima_atividade: agora, atualizado_em: agora,
    };
    const { error: e1 } = await sb().from('leads').update(colunas).eq('id', lead.id);
    if (e1) { setSalvando(false); return setMsg('Não salvou o lead: ' + e1.message); }

    const { error: e2 } = await sb().from('atividades').insert({
      negocio_id: lead.id, contato_id: lead.contato_id || null, tipo: 'nota', titulo: 'Visita: roteiro preenchido',
      corpo: resumo, quando: agora, meta: { origem: 'roteiro_visita', nota: f.nota || null, imovel: f.imovel || null },
    });
    if (e2) { setSalvando(false); return setMsg('Salvou o lead, mas não registrou na jornada: ' + e2.message); }

    if (f.entrega || f.retorno) {
      await sb().from('tarefas').insert({
        titulo: `Entregar para ${lead.nome || 'cliente'}: ${f.entrega || 'próximo passo da visita'}`,
        descricao: resumo, tipo: 'tarefa', prioridade: 'normal',
        vence_em: f.retorno ? `${f.retorno}T09:00:00-03:00` : null,
        negocio_id: lead.id, contato_id: lead.contato_id || null, imovel_codigo: f.imovel || null, origem: 'roteiro_visita',
      });
    }
    setSalvando(false);
    setMsg('Visita salva na ficha, na jornada e nas tarefas.');
    setHistorico([...historico, entrada]);
    setLead({ ...lead, ...colunas });
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(resumo); setMsg('Resumo copiado.'); }
    catch (e) { setMsg('Não consegui copiar. Selecione o texto abaixo e copie.'); }
  };

  if (!lead) {
    return (
      <section className="adm-pagina">
        <div className="adm-cabeca">
          <div><h1>Roteiro de visita</h1><p className="adm-sub">Digite o WhatsApp ou o nome do cliente. A visita fica registrada na ficha dele, na jornada e nas tarefas.</p></div>
        </div>
        <div className="adm-bloco">
          <label className="adm-campo"><span>WhatsApp ou nome</span>
            <input inputMode="tel" placeholder="(47) 99999-9999 ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
          </label>
          {achados.map((a) => (
            <button key={a.id} className="adm-link" style={{ textAlign: 'left' }} onClick={() => abrir(a.id)}>
              {a.nome || 'Sem nome'} · {fone(a.whatsapp)} · {rotuloEtapa(a.etapa)}
            </button>
          ))}
          {busca.trim().length >= 2 && !achados.length && <p className="adm-sub" style={{ margin: 0 }}>Nenhum cliente encontrado com esse dado.</p>}
        </div>
      </section>
    );
  }

  return (
    <section className="adm-pagina adm-editor">
      <button className="adm-link" onClick={() => { setLead(null); setMsg(''); }}>← Roteiro de visita</button>
      <div className="adm-cabeca">
        <div>
          <h1>{lead.nome || fone(lead.whatsapp) || 'Cliente'}</h1>
          <p className="adm-sub">{fone(lead.whatsapp)} · {rotuloEtapa(lead.etapa)}</p>
        </div>
        <button className="adm-btn adm-primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar visita'}</button>
      </div>
      {msg && <p className="adm-msg">{msg}</p>}

      <div className="adm-bloco">
        <h2 style={{ margin: 0, fontSize: '1rem' }}>Curadorias enviadas</h2>
        {!curadorias.length && <p className="adm-sub" style={{ margin: 0 }}>Nenhuma curadoria encontrada para este cliente.</p>}
        {curadorias.map((c) => (
          <div key={c.slug} className="adm-sub" style={{ margin: 0, wordBreak: 'break-all' }}>
            {c.nome || 'Curadoria'} · {c.status} · <a href={linkDe(c.slug, c.tipo)} target="_blank" rel="noopener">{linkDe(c.slug, c.tipo)}</a>
          </div>
        ))}
      </div>

      <div className="adm-bloco">
        <h2 style={{ margin: 0, fontSize: '1rem' }}>Antes e durante a visita</h2>
        <div className="adm-grade2">
          <label className="adm-campo"><span>Imóvel visitado (código)</span><input placeholder="DM-409" value={f.imovel} onChange={set('imovel')} /></label>
          <label className="adm-campo"><span>Data da visita</span><input type="date" value={f.dataVisita} onChange={set('dataVisita')} /></label>
          <label className="adm-campo"><span>Quem decide junto</span><input value={f.decisores} onChange={set('decisores')} /></label>
          <label className="adm-campo"><span>Faixa de investimento</span><input value={f.faixa} onChange={set('faixa')} /></label>
          <label className="adm-campo"><span>Forma de pagamento</span><input value={f.pagamento} onChange={set('pagamento')} /></label>
          <label className="adm-campo"><span>Prazo (quando querem se mudar)</span><input value={f.prazo} onChange={set('prazo')} /></label>
          <label className="adm-campo"><span>Crédito</span><input placeholder="aprovado, em análise, não tem" value={f.credito} onChange={set('credito')} /></label>
          <label className="adm-campo"><span>Outro corretor</span><input value={f.outroCorretor} onChange={set('outroCorretor')} /></label>
        </div>
        <div className="adm-grade2">
          <label className="adm-check"><input type="checkbox" checked={f.decisoresOk} onChange={set('decisoresOk')} /> Decisores alinhados</label>
          <label className="adm-check"><input type="checkbox" checked={f.motivacaoForte} onChange={set('motivacaoForte')} /> Motivação forte e prazo real</label>
          <label className="adm-check"><input type="checkbox" checked={f.dependeVenda} onChange={set('dependeVenda')} /> Depende de vender outro imóvel</label>
          <label className="adm-check"><input type="checkbox" checked={f.pacto} onChange={set('pacto')} /> Fiz o pacto de abertura</label>
        </div>
        <label className="adm-campo"><span>Critérios delas (com as palavras delas)</span><textarea value={f.criterios} onChange={set('criterios')} /></label>
        <label className="adm-campo"><span>Bloqueio: "o que precisaria estar resolvido para fazerem a proposta?"</span><textarea value={f.bloqueio} onChange={set('bloqueio')} /></label>
        <div className="adm-grade2">
          <label className="adm-campo"><span>Nota de 0 a 10</span><input inputMode="numeric" value={f.nota} onChange={set('nota')} /></label>
          <label className="adm-campo"><span>O que falta para 10</span><input value={f.falta} onChange={set('falta')} /></label>
        </div>
      </div>

      <div className="adm-bloco">
        <h2 style={{ margin: 0, fontSize: '1rem' }}>Próximo passo e depois da visita</h2>
        <div className="adm-grade2">
          <label className="adm-campo"><span>Cliente fica de</span><input value={f.tarefa} onChange={set('tarefa')} /></label>
          <label className="adm-campo"><span>Data de retorno</span><input type="date" value={f.retorno} onChange={set('retorno')} /></label>
          <label className="adm-campo"><span>Eu entrego</span><input value={f.entrega} onChange={set('entrega')} /></label>
          <label className="adm-campo"><span>Ponto forte percebido</span><input value={f.forte} onChange={set('forte')} /></label>
        </div>
        <label className="adm-campo"><span>Objeção percebida (nomeie, mesmo que não tenha sido dita)</span><input value={f.objecao} onChange={set('objecao')} /></label>
      </div>

      <div className="adm-bloco">
        <h2 style={{ margin: 0, fontSize: '1rem' }}>Resumo da visita</h2>
        <pre className="adm-msg" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{resumo}</pre>
        <div><button className="adm-btn" onClick={copiar}>Copiar resumo</button></div>
      </div>

      {historico.length > 0 && (
        <div className="adm-bloco">
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Visitas anteriores</h2>
          {[...historico].reverse().map((h, i) => (
            <p key={i} className="adm-sub" style={{ margin: 0 }}>{dataBr(h.em)} · {h.imovel || 'imóvel não informado'} · nota {h.nota || '-'} · {h.bloqueio || 'sem bloqueio registrado'}</p>
          ))}
        </div>
      )}
    </section>
  );
}
