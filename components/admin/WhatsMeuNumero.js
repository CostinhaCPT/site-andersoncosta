'use client';
// Central do WhatsApp do Anderson (número da campanha, em coexistência com o app WhatsApp Business via Telnyx).
// Lista as conversas que chegam ao número dele, a classificação de cada contato e a chave "Lu pode atender".
// Ele responde daqui mesmo (sai pelo número dele e fica gravado) ou pelo celular; áudios chegam transcritos.
import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { dataHora, fone } from '@/lib/admin/ia';
import ResponderWhats from './ResponderWhats';

const STATUS = {
  lead: { nome: 'Lead', cls: 't-lead' },
  pendente: { nome: 'Sem origem', cls: 't-alerta' },
  conhecido: { nome: 'Conhecido', cls: 't-conhecido' },
  bloqueado: { nome: 'Bloqueado', cls: 't-bloq' },
};
const FILTROS = [['todos', 'Todas'], ['lead', 'Leads'], ['pendente', 'Sem origem'], ['conhecido', 'Conhecidos']];
const MODOS = {
  desligado: 'Desligada. Nada é registrado nem respondido.',
  observar: 'Observando. A Lu registra e classifica, mas não responde ninguém.',
  atender: 'Atendendo. Se um lead espera 5 min sem resposta sua (ou fora das 8h às 20h), a Lu adianta o atendimento e sai quando você responde.',
};
const ORIGEM = (o) => {
  if (!o?.canal) return '';
  if (o.canal === 'anúncio') return `Anúncio${o.titulo ? `: ${o.titulo}` : ''}`;
  if (o.canal === 'site') return `Site${o.codigo ? ` · ${o.codigo}` : ''}`;
  if (o.canal === 'cadastro') return 'Já estava no pipeline';
  return o.canal;
};
const nomeDe = (c) => c.nome || c.leads?.nome || fone(c.telefone) || c.telefone;
const telLink = (t) => `https://wa.me/${t}`;

export default function WhatsMeuNumero({ aoAbrirNegocio, abrirConversaId, aoAbrir }) {
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('todos');
  const [aberto, setAberto] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    sb().from('wa_contatos')
      .select('telefone,nome,status,lu_pode,motivo,origem,lead_id,conversa_id,ultima_entrada,ultima_resposta_anderson,nao_lidas,atualizado_em,leads(nome,etapa)')
      .order('atualizado_em', { ascending: false }).limit(200)
      .then(({ data, error }) => { if (error) setErro(error.message); setLista(data || []); });
  }, []);
  useEffect(() => {
    carregar();
    sb().from('wa_config').select('*').eq('id', 1).maybeSingle().then(({ data }) => setCfg(data));
    const t = setInterval(carregar, 15000);
    return () => clearInterval(t);
  }, [carregar]);

  const atualizar = async (telefone, campos) => {
    setErro('');
    const { error } = await sb().from('wa_contatos').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('telefone', telefone);
    if (error) { setErro(error.message); return false; }
    setLista((l) => l.map((c) => (c.telefone === telefone ? { ...c, ...campos } : c)));
    setAberto((a) => (a?.telefone === telefone ? { ...a, ...campos } : a));
    return true;
  };

  // Pedido do Meu dia: abre o contato dono da conversa, mesmo fora da lista carregada
  useEffect(() => {
    if (!abrirConversaId || !lista) return;
    const c = lista.find((x) => x.conversa_id === abrirConversaId);
    if (c) { setAberto(c); aoAbrir?.(); return; }
    sb().from('wa_contatos')
      .select('telefone,nome,status,lu_pode,motivo,origem,lead_id,conversa_id,ultima_entrada,ultima_resposta_anderson,nao_lidas,atualizado_em,leads(nome,etapa)')
      .eq('conversa_id', abrirConversaId).maybeSingle()
      .then(({ data }) => { if (data) setAberto(data); else setErro('Não achei essa conversa no seu número.'); aoAbrir?.(); });
  }, [abrirConversaId, lista]);

  const mudarModo = async (modo) => {
    const { error } = await sb().from('wa_config').update({ modo, atualizado_em: new Date().toISOString() }).eq('id', 1);
    if (error) setErro(error.message); else setCfg((c) => ({ ...c, modo }));
  };

  if (!lista) return <p className="adm-sub">Carregando…</p>;
  const contagem = (s) => lista.filter((c) => c.status === s).length;
  const visiveis = filtro === 'todos' ? lista.filter((c) => c.status !== 'bloqueado') : lista.filter((c) => c.status === filtro);
  const semResposta = lista.filter((c) => c.status === 'lead' && c.ultima_entrada && (!c.ultima_resposta_anderson || c.ultima_resposta_anderson < c.ultima_entrada)).length;

  return (
    <div className="wn">
      <div className="wn-topo">
        <div className="wn-kpis">
          <div><b>{contagem('lead')}</b><small>leads</small></div>
          <div className={semResposta ? 'wn-quente' : ''}><b>{semResposta}</b><small>leads esperando você</small></div>
          <div><b>{contagem('pendente')}</b><small>sem origem</small></div>
          <div><b>{contagem('conhecido')}</b><small>conhecidos</small></div>
        </div>
        {cfg && (
          <div className="wn-modo">
            <span className={`wn-ponto m-${cfg.modo}`} />
            <div><b>Lu neste número</b><small>{MODOS[cfg.modo]}</small></div>
            <select value={cfg.modo} onChange={(e) => mudarModo(e.target.value)} aria-label="Modo da Lu">
              <option value="observar">Observar</option>
              <option value="atender">Atender</option>
              <option value="desligado">Desligar</option>
            </select>
          </div>
        )}
      </div>
      {erro && <p className="adm-erro">{erro}</p>}

      <div className={`wn-grade${aberto ? ' wn-com-aberto' : ''}`}>
        <div className="wn-lista">
          <div className="adm-subabas wn-filtros">
            {FILTROS.map(([k, n]) => (
              <button key={k} className={filtro === k ? 'on' : ''} onClick={() => setFiltro(k)}>
                {n}{k !== 'todos' && contagem(k) ? ` ${contagem(k)}` : ''}
              </button>
            ))}
          </div>
          {!visiveis.length && (
            <p className="adm-sub wn-vazio">
              {lista.length ? 'Nenhuma conversa neste filtro.' : 'Nenhuma conversa ainda. Assim que alguém escrever para o seu número, ela aparece aqui.'}
            </p>
          )}
          <ul>
            {visiveis.map((c) => {
              const esperando = c.status === 'lead' && c.ultima_entrada && (!c.ultima_resposta_anderson || c.ultima_resposta_anderson < c.ultima_entrada);
              return (
                <li key={c.telefone}>
                  <button className={`wn-item${aberto?.telefone === c.telefone ? ' on' : ''}`} onClick={() => { setAberto(c); if (c.nao_lidas) atualizar(c.telefone, { nao_lidas: 0 }); }}>
                    <span className="wn-avatar">{c.nome || c.leads?.nome ? String(c.nome || c.leads.nome).slice(0, 1).toUpperCase() : '#'}</span>
                    <span className="wn-txt">
                      <b>{nomeDe(c)}<span className={`adm-tag ${STATUS[c.status]?.cls}`}>{STATUS[c.status]?.nome}</span></b>
                      <small>{ORIGEM(c.origem) || c.motivo || fone(c.telefone)}</small>
                    </span>
                    <span className="wn-dir">
                      <small>{c.ultima_entrada ? dataHora(c.ultima_entrada).replace(/^\w+\.?,?\s*/, '') : ''}</small>
                      {c.nao_lidas > 0 ? <em className="wn-badge">{c.nao_lidas}</em> : esperando ? <em className="wn-badge wn-esp">!</em> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {aberto ? (
          <Conversa key={aberto.telefone} c={aberto} aoVoltar={() => { setAberto(null); carregar(); }} atualizar={atualizar}
            aoAbrirNegocio={aoAbrirNegocio} aoCriarFicha={(lead_id) => { setAberto((a) => ({ ...a, lead_id })); carregar(); }} />
        ) : (
          <div className="wn-placeholder">
            <p><b>Escolha uma conversa</b></p>
            <p className="adm-sub">Você continua respondendo pelo celular. Aqui você vê tudo, marca quem é lead e decide com quem a Lu pode falar.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Conversa({ c, aoVoltar, atualizar, aoAbrirNegocio, aoCriarFicha }) {
  const [msgs, setMsgs] = useState([]);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState('');
  const fim = useRef(null);

  const carregar = useCallback(() => {
    if (!c.conversa_id) return;
    sb().from('mensagens').select('id,papel,conteudo,criado_em').eq('conversa_id', c.conversa_id)
      .in('papel', ['usuario', 'assistente', 'anderson']).order('criado_em').limit(300)
      .then(({ data }) => setMsgs(data || []));
  }, [c.conversa_id]);
  useEffect(() => { carregar(); const t = setInterval(carregar, 8000); return () => clearInterval(t); }, [carregar]);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const criarFicha = async () => {
    setCriando(true); setErro('');
    const { data, error } = await sb().from('leads').insert({
      nome: c.nome || null, whatsapp: c.telefone, etapa: 'novo', canal: 'WhatsApp',
      origem: { ...(c.origem || {}), canal: c.origem?.canal || 'whatsapp do Anderson' },
      imovel_codigo: c.origem?.codigo || null,
    }).select('id').single();
    if (error) { setErro(error.message); setCriando(false); return; }
    await atualizar(c.telefone, { lead_id: data.id, status: 'lead' });
    if (c.conversa_id) await sb().from('conversas').update({ lead_id: data.id }).eq('id', c.conversa_id);
    setCriando(false);
    aoCriarFicha?.(data.id);
  };

  const ultEntrada = [...msgs].reverse().find((m) => m.papel === 'usuario');
  const restaH = ultEntrada ? 24 - (Date.now() - new Date(ultEntrada.criado_em)) / 36e5 : -1;

  return (
    <div className="wn-conversa">
      <button className="adm-link wn-voltar" onClick={aoVoltar}>← Conversas</button>
      <div className="wn-cab">
        <div>
          <b>{nomeDe(c)}</b>
          <small>{fone(c.telefone)}{ORIGEM(c.origem) ? ` · ${ORIGEM(c.origem)}` : ''}</small>
        </div>
        <a className="adm-link" href={telLink(c.telefone)} target="_blank" rel="noopener">Abrir no celular</a>
      </div>

      <div className="wn-corpo">
        <div className="wn-col">
        <div className="adm-wa-msgs wn-msgs">
          {!msgs.length && <p className="adm-sub">Sem mensagens registradas.</p>}
          {msgs.map((m) => (
            <div key={m.id} className={`adm-wa-msg p-${m.papel}`}>
              <span>{m.conteudo}</span>
              <small>{m.papel === 'assistente' ? 'Lu · ' : m.papel === 'anderson' ? 'Você · ' : ''}{dataHora(m.criado_em)}</small>
            </div>
          ))}
          <div ref={fim} />
        </div>
        {c.status === 'bloqueado'
          ? <p className="adm-sub">Contato bloqueado: desbloqueie para responder por aqui.</p>
          : <ResponderWhats telefone={c.telefone} leadId={c.lead_id} ultimaEntrada={ultEntrada?.criado_em || c.ultima_entrada} aoEnviado={carregar} />}
        </div>

        <aside className="wn-lado">
          <div className="wn-bloco">
            <span className="wn-rot">Quem é</span>
            <div className="wn-opcoes">
              {['lead', 'conhecido', 'pendente', 'bloqueado'].map((s) => (
                <button key={s} className={c.status === s ? 'on' : ''}
                  onClick={() => atualizar(c.telefone, { status: s, lu_pode: s === 'lead' ? c.lu_pode : false })}>
                  {STATUS[s].nome}
                </button>
              ))}
            </div>
            <small className="adm-sub">Conhecidos e bloqueados nunca recebem mensagem da Lu.</small>
          </div>

          <div className="wn-bloco">
            <label className="wn-chave">
              <span><b>Lu pode atender</b><small>{c.status !== 'lead' ? 'Só para quem está marcado como lead.' : c.lu_pode ? 'Ela entra se você demorar.' : 'Ela fica quieta nesta conversa.'}</small></span>
              <input type="checkbox" role="switch" checked={!!c.lu_pode} disabled={c.status !== 'lead'}
                onChange={(e) => atualizar(c.telefone, { lu_pode: e.target.checked })} />
            </label>
          </div>

          <div className="wn-bloco">
            <span className="wn-rot">Ficha</span>
            {c.lead_id ? (
              <button className="adm-btn" onClick={() => aoAbrirNegocio?.(c.lead_id)}>Abrir ficha no pipeline</button>
            ) : (
              <button className="adm-btn adm-primario" onClick={criarFicha} disabled={criando}>{criando ? 'Criando…' : 'Criar ficha no pipeline'}</button>
            )}
            {erro && <p className="adm-erro">{erro}</p>}
          </div>

          <div className="wn-bloco wn-info">
            <span className="wn-rot">Situação</span>
            <small>Última mensagem dele(a): {c.ultima_entrada ? dataHora(c.ultima_entrada) : 'nenhuma'}</small>
            <small>Sua última resposta: {c.ultima_resposta_anderson ? dataHora(c.ultima_resposta_anderson) : 'ainda não respondeu'}</small>
            <small>{restaH > 0 ? `Janela de 24h aberta por mais ${Math.floor(restaH)}h${String(Math.round((restaH % 1) * 60)).padStart(2, '0')}.` : 'Janela de 24h fechada.'}</small>
            {c.motivo && <small>Classificação: {c.motivo}</small>}
          </div>
        </aside>
      </div>
    </div>
  );
}
