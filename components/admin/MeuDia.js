'use client';
// Meu dia: uma fila só, em ordem, com o que fazer agora. Mesma fila do resumo das 7h30 e do fechamento das 18h (função assistente).
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { chamarFuncao, fone, hora } from '@/lib/admin/ia';
import { rotuloEtapa } from '@/lib/admin/crm';
import PreVenda from './PreVenda';

const amanha8 = () => { const d = new Date(Date.now() + 864e5); const ymd = d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); return new Date(`${ymd}T08:00:00-03:00`).toISOString(); };
const haQuanto = (d) => { const h = Math.round((Date.now() - Date.parse(d)) / 36e5); return h < 1 ? 'agora há pouco' : h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dia${h >= 48 ? 's' : ''}`; };
const TETO_DECISOES = 5;
const quando = (x) =>(x.atrasada ? `atrasada desde ${new Date(x.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : hora(x.quando));

export default function MeuDia({ aoAbrirNegocio, aoAbrirConversa, aoIr, aoMudar }) {
  const [f, setF] = useState(null);
  const [erro, setErro] = useState('');
  const [feitasHoje, setFeitasHoje] = useState(0);
  const carregar = useCallback(async () => {
    setErro('');
    try {
      const r = await chamarFuncao('assistente', { acao: 'fila' });
      setF(r); aoMudar?.(r.total);
    } catch (e) { setErro('Não carregou a fila: ' + e.message); }
    const ini = new Date(); ini.setHours(0, 0, 0, 0);
    const { count } = await sb().from('tarefas').select('id', { count: 'exact', head: true }).gte('concluida_em', ini.toISOString());
    setFeitasHoje(count || 0);
  }, [aoMudar]);
  useEffect(() => { carregar(); }, [carregar]);
  // Atualizar: arruma a fila antes de recarregar (uma ação por lead, sem follow-up repetido nem cadastro duplicado)
  const [arrumado, setArrumado] = useState('');
  const [arrumando, setArrumando] = useState(false);
  const atualizar = async () => {
    setArrumando(true); setArrumado('');
    try {
      const { data } = await sb().rpc('meu_dia_reconciliar');
      const n = (data?.tarefas_unificadas || 0) + (data?.followups_retirados || 0) + (data?.cadastros_juntados || 0);
      setArrumado(n ? `Arrumei ${n} item(s) repetido(s): ${data.tarefas_unificadas || 0} tarefa(s) unificada(s), ${data.followups_retirados || 0} follow-up(s) retirado(s), ${data.cadastros_juntados || 0} cadastro(s) juntado(s).` : 'Fila conferida: nada repetido.');
    } catch { setArrumado(''); }
    await carregar(); setArrumando(false);
  };

  const concluir = async (id) => { await sb().from('tarefas').update({ concluida_em: new Date().toISOString() }).eq('id', id); carregar(); };
  const adiar = async (id, iso) => { await sb().from('tarefas').update({ vence_em: iso }).eq('id', id); carregar(); };
  const devolver = async (id) => { await sb().from('conversas').update({ status: 'bot', atualizado_em: new Date().toISOString() }).eq('id', id); carregar(); };

  if (!f) return <section className="adm-pagina"><h1>Meu dia</h1><p className="adm-sub">{erro || 'Montando sua fila…'}</p></section>;
  const esperando = f.conversas.filter((c) => c.esperando);
  const outras = f.conversas.filter((c) => !c.esperando);
  const pct = f.total + feitasHoje ? Math.round((feitasHoje / (f.total + feitasHoje)) * 100) : 100;
  const tz = { timeZone: 'America/Sao_Paulo' };
  const hojeYmd = new Date().toLocaleDateString('en-CA', tz);
  const h = Number(new Date().toLocaleString('en-US', { ...tz, hour: 'numeric', hour12: false }));
  const saudacao = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const dataLonga = new Date().toLocaleDateString('pt-BR', { ...tz, weekday: 'long', day: 'numeric', month: 'long' });
  const agenda = [...f.agora, ...f.hoje].filter((x) => x.quando && new Date(x.quando).toLocaleDateString('en-CA', tz) === hojeYmd)
    .sort((x, y) => String(x.quando).localeCompare(String(y.quando)));
  const atrasadas = f.agora.filter((x) => x.atrasada).length;
  // Teto de decisões por vez: atrasadas primeiro, depois as de prioridade alta, depois por horário.
  const decisoes = [...f.agora]
    .sort((a, b) => (Number(!!b.atrasada) - Number(!!a.atrasada)) || (Number(!!b.alta) - Number(!!a.alta)) || String(a.quando).localeCompare(String(b.quando)))
    .slice(0, TETO_DECISOES);
  const ir = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const kpis = [
    ['dia-agora', 'Para agora', f.agora.length, atrasadas ? `${atrasadas} atrasada${atrasadas > 1 ? 's' : ''}` : 'nada atrasado'],
    ['dia-cur', 'Curadorias para validar', (f.curadorias || []).length, 'a Lu espera seu ok'],
    ['dia-perg', 'Perguntas sobre imóveis', f.perguntas.reduce((n, g) => n + g.itens.length, 0), 'clientes aguardando'],
    ['dia-esf', 'Esfriando', f.esfriando.length, 'sem contato há 2+ dias'],
  ];
  return (
    <section className="adm-pagina adm-dia">
      <div className="dia-topo">
        <div>
          <p className="dia-data">{dataLonga}</p>
          <h1>{saudacao}, Anderson</h1>
          <p className="adm-sub">{f.total ? `Faltam ${f.total} para zerar o dia` : 'Dia zerado. Excelente!'}{feitasHoje ? ` · ${feitasHoje} feita${feitasHoje > 1 ? 's' : ''} hoje` : ''}</p>
        </div>
        <button className="adm-btn" onClick={atualizar} disabled={arrumando}>{arrumando ? 'Conferindo…' : 'Atualizar'}</button>
      </div>
      <div className="dia-barra"><span style={{ width: `${pct}%` }} /></div>
      {arrumado && <p className="adm-msg" role="status">{arrumado}</p>}
      {erro && <p className="adm-erro">{erro}</p>}

      {decisoes.length > 0 && (
        <div className="dia-decisoes">
          <div className="dia-dec-t">
            <h2>Decidir agora</h2>
            <span className="adm-sub">{decisoes.length} de {f.agora.length} · o resto fica na fila abaixo</span>
          </div>
          {decisoes.map((x) => <Decisao key={x.id} x={x} aoConcluir={concluir} aoAdiar={adiar} aoAbrirNegocio={aoAbrirNegocio} aoIr={aoIr} />)}
        </div>
      )}

      <PreVenda aoAbrirNegocio={aoAbrirNegocio} />

      <div className="dia-kpis">
        {kpis.map(([id, t, n, sub], i) => (
          <button key={id} className={i === 0 ? 'escuro' : ''} disabled={!n} onClick={() => ir(id)}>
            <span>{t}</span><b>{n}</b><small>{sub}</small>
          </button>
        ))}
      </div>

      <div className="dia-grade">
        <div className="dia-principal">
          <Bloco id="dia-agora" titulo="Agora" sub="Atrasadas, próximas 2 horas e visitas para confirmar" n={f.agora.length}>
            {f.agora.map((x) => <Item key={x.id} x={x} aoConcluir={concluir} aoAdiar={adiar} aoAbrirNegocio={aoAbrirNegocio} aoIr={aoIr} />)}
          </Bloco>

          <Bloco id="dia-cur" titulo="Curadorias para validar" sub="A Lu montou com o que o cliente contou. Troque o que quiser e aprove: ela envia e a sua mensagem pessoal fica pronta." n={(f.curadorias || []).length}>
            {(f.curadorias || []).map((c) => <Curadoria key={c.lead?.id} c={c} aoFeito={carregar} aoAbrirNegocio={aoAbrirNegocio} />)}
            {f.curadorias_guardadas > 0 && <p className="adm-sub">Mais {f.curadorias_guardadas} guardada{f.curadorias_guardadas > 1 ? 's' : ''}. Sobem para cá conforme você aprova ou descarta.</p>}
          </Bloco>

          <Bloco id="dia-perg" titulo="Perguntas que só você responde" sub="Uma resposta vale para todos os clientes do mesmo imóvel. A Lu repassa com as palavras dela e guarda no imóvel." n={f.perguntas.length}>
            {f.perguntas.map((g) => <Perguntas key={g.codigo} g={g} aoConcluir={concluir} aoFeito={carregar} />)}
          </Bloco>

          <Bloco titulo="Clientes esperando você" sub="Conversas que estão com você e o cliente foi o último a escrever" n={esperando.length}>
            {esperando.map((c) => <Conversa key={c.id} c={c} aoAbrir={aoAbrirConversa} aoDevolver={devolver} />)}
          </Bloco>

          <FilaCelular />
          <Reaquecer />

          <Bloco titulo="Mais tarde hoje" n={f.hoje.length}>
            {f.hoje.map((x) => <Item key={x.id} x={x} aoConcluir={concluir} aoAdiar={adiar} aoAbrirNegocio={aoAbrirNegocio} aoIr={aoIr} />)}
          </Bloco>
          {!f.total && <div className="adm-bloco"><h2>Tudo em dia</h2><p className="adm-sub">Bom momento para revisar o Pipeline ou gravar conteúdo.</p></div>}
        </div>

        <aside className="dia-lado">
          <div className="adm-bloco">
            <div className="dia-lado-t"><h2>Agenda de hoje</h2><button className="adm-link" onClick={() => aoIr?.('agenda')}>abrir</button></div>
            {agenda.length ? <ol className="dia-agenda">{agenda.map((x) => (
              <li key={x.id} className={x.tipo === 'visita' ? 'visita' : x.atrasada ? 'atrasada' : ''}>
                <span>{hora(x.quando)}</span>
                <div><b>{x.titulo}</b>{x.lead?.nome && <small>{x.lead.nome}</small>}</div>
              </li>
            ))}</ol> : <p className="adm-sub">Nada com horário marcado hoje.</p>}
          </div>

          <Bloco id="dia-esf" titulo="Esfriando" sub="Qualificados ou com visita, sem contato há mais de 2 dias" n={f.esfriando.length}>
            {f.esfriando.map((x) => (
              <div key={x.id} className="dia-mini">
                <div className="dia-txt"><b>{x.lead?.nome || fone(x.lead?.whatsapp) || 'Lead'}</b><small>{rotuloEtapa(x.etapa)} · {haQuanto(x.ultima)}{x.imovel ? ` · ${x.imovel}` : ''}</small></div>
                <div className="dia-acoes">
                  <button className="adm-link" onClick={() => aoAbrirNegocio?.(x.id)}>Abrir</button>
                  {x.lead?.whatsapp && <a className="adm-link" href={`https://wa.me/${x.lead.whatsapp}`} target="_blank" rel="noopener">Retomar</a>}
                </div>
              </div>
            ))}
          </Bloco>

          {outras.length > 0 && <Bloco titulo="Outras conversas com você" sub="A Lu está pausada nelas. Devolva as que ela pode seguir." n={outras.length}>
            {outras.map((c) => <Conversa key={c.id} c={c} aoAbrir={aoAbrirConversa} aoDevolver={devolver} compacta />)}
          </Bloco>}

          {f.revisar > 0 && <p className="adm-sub">Também há {f.revisar} imóve{f.revisar > 1 ? 'is' : 'l'} para revisar (pente fino). <button className="adm-link" onClick={() => aoIr?.('tarefas')}>Ver em Tarefas</button></p>}
          <p className="adm-nota">Às 7h30 a Lu manda esta lista no seu WhatsApp e por e-mail. Às 18h chega o fechamento, e o que ficou atrasado passa para o dia seguinte às 8h.</p>
        </aside>
      </div>
    </section>
  );
}

// Reaquecer: leads que pararam de responder. A Lu lê a conversa e escreve a retomada; o Anderson confere e envia do WhatsApp dele.
function Reaquecer() {
  const [itens, setItens] = useState(null);
  const [gerando, setGerando] = useState(false);
  const [msg, setMsg] = useState('');
  const carregar = useCallback(async () => {
    const { data } = await sb().from('reaquecer_fila').select('id, lead_id, nome, telefone, canal, motivo, mensagem, toque, tipo, criado_em').eq('status', 'sugerido').order('criado_em', { ascending: true }).limit(30);
    // Follow-ups de conversas recentes primeiro; leads parados há mais tempo depois
    setItens((data || []).sort((a, b) => (a.tipo === 'followup' ? 0 : 1) - (b.tipo === 'followup' ? 0 : 1)));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const gerar = async () => {
    setGerando(true); setMsg('');
    try { const r = await chamarFuncao('assistente', { acao: 'reaquecer_gerar', limite: 6 }); setMsg(r?.gerados ? `${r.gerados} nova${r.gerados > 1 ? 's' : ''} para revisar.` : r?.analisados ? 'Analisei, mas nenhum valia retomar agora.' : 'Nenhum lead parado para retomar agora.'); }
    catch (e) { setMsg('Não deu para gerar: ' + e.message); }
    setGerando(false); carregar();
  };
  const marcar = async (id, status) => { await sb().from('reaquecer_fila').update({ status, ...(status === 'enviado' ? { enviado_em: new Date().toISOString() } : {}) }).eq('id', id); setItens((l) => (l || []).filter((x) => x.id !== id)); };
  if (itens === null) return null;
  return (
    <div className="adm-bloco" id="dia-reaq">
      <h2>Follow-ups e retomadas {itens.length > 0 && <span className="adm-badge">{itens.length}</span>}</h2>
      <p className="adm-sub">Cada mensagem foi escrita a partir da conversa. Follow-up: o cliente sumiu há algumas horas (toques em 4 h, 1 dia e 3 dias). Retomada: lead parado há mais tempo. Confira, ajuste se quiser e envie: nada sai sem o seu toque.</p>
      <div className="dia-lista">{itens.map((x) => <ReaquecerItem key={x.id} x={x} aoMarcar={marcar} />)}</div>
      <div className="dia-acoes"><button className="adm-link" disabled={gerando} onClick={gerar}>{gerando ? 'A Lu está lendo as conversas…' : 'Preparar mais agora'}</button>{msg && <small className="adm-sub">{msg}</small>}</div>
    </div>
  );
}
function ReaquecerItem({ x, aoMarcar }) {
  const [texto, setTexto] = useState(x.mensagem || '');
  const [abriu, setAbriu] = useState(false);
  const fone = String(x.telefone || '').replace(/\D/g, '');
  return (
    <div className="dia-dec">
      <div className="dia-dec-corpo">
        <b>{x.nome || fone || 'Lead'}{x.tipo === 'followup' ? <span className="adm-tag">Follow-up {x.toque}/3</span> : x.toque > 1 && <span className="adm-tag">{x.toque}º toque</span>}</b>
        <small>{String(x.motivo || '').replace(/^Follow-up \d\/3 · /, '')}{x.canal === 'whatsapp' ? ' · veio pelo número do site' : ''}</small>
        <textarea className="dia-dec-texto" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Mensagem de retomada" />
      </div>
      <div className="dia-dec-acoes">
        {fone && <EnviarDireto texto={texto} telefone={fone} leadId={x.lead_id} reaquecerId={x.id} aoEnviado={() => aoMarcar(x.id, 'enviado', true)} aoAbrirFora={() => setAbriu(true)} />}
        {abriu ? <button className="adm-btn" onClick={() => aoMarcar(x.id, 'enviado')}>Enviei</button> : <button className="adm-link" onClick={() => aoMarcar(x.id, 'enviado')}>já mandei</button>}
        <button className="adm-link" onClick={() => aoMarcar(x.id, 'pulado')}>pular</button>
      </div>
    </div>
  );
}

function Bloco({ id, titulo, sub, n, children }) {
  if (!n) return null;
  return (
    <div className="adm-bloco" id={id}>
      <h2>{titulo} <span className="adm-badge">{n}</span></h2>
      {sub && <p className="adm-sub">{sub}</p>}
      <div className="dia-lista">{children}</div>
    </div>
  );
}

// Card de decisão: o contexto e a ação principal ficam no próprio card, sem abrir outra tela.
function Decisao({ x, aoConcluir, aoAdiar, aoAbrirNegocio, aoIr }) {
  const visita = x.tipo === 'visita';
  // Sugestão de resposta: a Lu escreve a mensagem a partir da conversa; o Anderson revisa e envia do WhatsApp dele.
  const [texto, setTexto] = useState(x.texto || '');
  const [gerando, setGerando] = useState(false);
  const [falha, setFalha] = useState('');
  const [contexto, setContexto] = useState('');
  const [verContexto, setVerContexto] = useState(false);
  const podeSugerir = !visita && x.tipo === 'tarefa' && !!x.lead?.whatsapp;
  const sugerir = async () => {
    setGerando(true); setFalha('');
    try {
      const r = await chamarFuncao('assistente', { acao: 'sugerir', tarefa_id: x.id, contexto: contexto.trim() || undefined });
      if (r?.mensagem) setTexto(r.mensagem); else setFalha('A Lu não conseguiu escrever agora.');
    } catch (e) { setFalha('A Lu não conseguiu escrever agora: ' + e.message); }
    setGerando(false);
  };
  return (
    <div className={`dia-dec${x.atrasada ? ' atrasada' : ''}`}>
      <div className="dia-dec-corpo">
        <b>{x.titulo}{x.alta && <span className="adm-tag t-bloq">alta</span>}</b>
        <small>{quando(x)}{x.lead?.nome ? ` · ${x.lead.nome}` : ''}{x.lead?.whatsapp ? ` · ${fone(x.lead.whatsapp)}` : ''}</small>
        {texto && <textarea className="dia-dec-texto" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Mensagem para o cliente" />}
        {verContexto && <div className="dia-ctx">
          <textarea rows={2} value={contexto} onChange={(e) => setContexto(e.target.value)} placeholder="Contexto para a Lu (ex.: o DM-474 foi vendido, oferecer o DM-512 e o DM-530; ela prefere ligação)" aria-label="Contexto para a sugestão" />
          <button className="adm-btn" disabled={gerando || !contexto.trim()} onClick={sugerir}>{gerando ? 'Reescrevendo…' : 'Reescrever com esse contexto'}</button>
        </div>}
        {falha && <small className="adm-erro">{falha}</small>}
      </div>
      <div className="dia-dec-acoes">
        {podeSugerir && !texto && <button className="adm-btn adm-whats" disabled={gerando} onClick={sugerir}>{gerando ? 'A Lu está escrevendo…' : 'Sugerir resposta'}</button>}
        {x.lead?.whatsapp && texto && <EnviarDireto texto={texto} tarefaId={x.id} leadId={x.lead?.id} telefone={x.lead.whatsapp} aoEnviado={() => aoConcluir(x.id)} />}
        {x.lead?.whatsapp && !texto && !podeSugerir && <a className="adm-btn adm-whats" href={`https://wa.me/${x.lead.whatsapp}`} target="_blank" rel="noopener">WhatsApp</a>}
        {podeSugerir && !texto && <button className="adm-link" onClick={() => setTexto(' ')}>escrever eu mesmo</button>}
        {podeSugerir && texto && !gerando && <button className="adm-link" onClick={sugerir}>outra versão</button>}
        {podeSugerir && !verContexto && <button className="adm-link" onClick={() => setVerContexto(true)}>dar contexto</button>}
        {visita
          ? <button className="adm-btn" onClick={() => aoIr?.('agenda')}>{x.status === 'solicitada' ? 'Confirmar visita' : 'Ver agenda'}</button>
          : <button className="adm-btn" onClick={() => aoConcluir(x.id)}>Feito</button>}
        {!visita && <>
          <button className="adm-link" onClick={() => aoAdiar(x.id, new Date(Date.now() + 2 * 36e5).toISOString())}>+2 h</button>
          <button className="adm-link" onClick={() => aoAdiar(x.id, amanha8())}>amanhã 8h</button>
        </>}
        {x.lead?.id && <button className="adm-link" onClick={() => aoAbrirNegocio?.(x.lead.id)}>Abrir</button>}
      </div>
    </div>
  );
}

function Item({ x, aoConcluir, aoAdiar, aoAbrirNegocio, aoIr }) {
  const visita = x.tipo === 'visita';
  return (
    <div className={`dia-item${x.atrasada ? ' atrasada' : ''}`}>
      {!visita && <input type="checkbox" className="dia-check" title="Feito" onChange={() => aoConcluir(x.id)} />}
      <div className="dia-txt">
        <b>{x.titulo}{x.alta && <span className="adm-tag t-bloq">alta</span>}</b>
        <small>{quando(x)}{x.lead?.nome ? ` · ${x.lead.nome}` : ''}{x.lead?.whatsapp ? ` · ${fone(x.lead.whatsapp)}` : ''}</small>
        {x.texto && <p className="dia-msg">“{x.texto}”</p>}
      </div>
      <div className="dia-acoes">
        {x.lead?.whatsapp && x.texto && <EnviarDireto texto={x.texto} tarefaId={x.id} leadId={x.lead?.id} telefone={x.lead.whatsapp} aoEnviado={() => aoConcluir(x.id)} />}
        {x.lead?.whatsapp && !x.texto && <a className="adm-btn adm-whats" href={`https://wa.me/${x.lead.whatsapp}`} target="_blank" rel="noopener">WhatsApp</a>}
        {x.lead?.id && <button className="adm-btn" onClick={() => aoAbrirNegocio?.(x.lead.id)}>Abrir</button>}
        {visita ? <button className="adm-btn" onClick={() => aoIr?.('agenda')}>{x.status === 'solicitada' ? 'Confirmar' : 'Agenda'}</button> : <>
          <button className="adm-link" onClick={() => aoAdiar(x.id, new Date(Date.now() + 2 * 36e5).toISOString())}>+2 h</button>
          <button className="adm-link" onClick={() => aoAdiar(x.id, amanha8())}>amanhã 8h</button>
        </>}
      </div>
    </div>
  );
}

const brl = (v) => (v ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) : '');

function Curadoria({ c, aoFeito, aoAbrirNegocio }) {
  const [cods, setCods] = useState(c.imoveis.map((i) => i.codigo));
  const [novo, setNovo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [res, setRes] = useState(null);
  const [erro, setErro] = useState('');
  const chamar = async (acao, extra = {}) => {
    setOcupado(true); setErro('');
    try { const r = await chamarFuncao('assistente', { acao, lead_id: c.lead.id, ...extra }); setOcupado(false); return r; }
    catch (e) { setErro(e.message); setOcupado(false); return null; }
  };
  const trocar = async (lista) => { const r = await chamar('curadoria_trocar', { codigos: lista }); if (r) setCods(r.codigos); };
  const aprovar = async () => { const r = await chamar('curadoria_aprovar', { codigos: cods }); if (r) setRes(r); };
  const descartar = async () => { if (await chamar('curadoria_descartar')) aoFeito?.(); };
  const [dados, setDados] = useState({});
  useEffect(() => {
    const falta = cods.filter((k) => !dados[k]);
    if (!falta.length) return;
    sb().from('imoveis').select('codigo,titulo,bairro,preco,slug,tipo,fotos').in('codigo', falta)
      .then(({ data }) => setDados((d) => ({ ...d, ...Object.fromEntries((data || []).map((i) => [i.codigo, i])) })));
  }, [cods.join(',')]);
  // Endereço privado (só admin): ajuda a montar a curadoria e a rota de visitas
  const [ends, setEnds] = useState({});
  useEffect(() => {
    const falta = cods.filter((k) => !(k in ends));
    if (!falta.length) return;
    sb().from('imovel_endereco_privado').select('codigo, endereco').in('codigo', falta)
      .then(({ data }) => setEnds((e) => ({ ...e, ...Object.fromEntries(falta.map((k) => [k, null])), ...Object.fromEntries((data || []).map((x) => [x.codigo, x.endereco])) })));
  }, [cods.join(',')]);
  const im = (cod) => ({ codigo: cod, ...(c.imoveis.find((i) => i.codigo === cod) || {}), ...(dados[cod] || {}), endereco: ends[cod] || null });
  return (
    <div className="dia-perg">
      <div className="dia-item" style={{ border: 0, padding: 0, background: 'none' }}>
        <div className="dia-txt"><b>{c.lead?.nome || fone(c.lead?.whatsapp) || 'Cliente'}</b>
          <small>{c.motivo}{c.renda ? ` · renda da família ${brl(c.renda)}` : ''}</small></div>
        <div className="dia-acoes"><button className="adm-link" onClick={() => aoAbrirNegocio?.(c.lead.id)}>abrir negócio</button></div>
      </div>
      {!res ? <>
        <div className="cur-cards">{cods.map((cod) => { const i = im(cod); const foto = Array.isArray(i.fotos) ? i.fotos[0] : null; return (
          <div key={cod} className="cur-card">
            <a className="cur-foto" href={i.slug ? `/imovel/${i.slug}/` : '#'} target="_blank" rel="noopener" style={foto ? { backgroundImage: `url("${foto}")` } : undefined}><span>{cod}</span></a>
            <div className="cur-info"><b>{i.titulo || cod}</b><small>{[i.tipo && i.tipo.replace('-', ' '), i.bairro].filter(Boolean).join(' · ')}</small>{i.endereco && <small className="cur-end" title="Só você vê">{i.endereco}</small>}<strong>{brl(i.preco)}</strong></div>
            <button className="adm-link" disabled={ocupado} onClick={() => trocar(cods.filter((x) => x !== cod))}>tirar</button>
          </div>
        ); })}</div>
        {cods.length < 3 && <div className="dia-acoes"><input placeholder="Colocar outro código (ex.: DM-409)" value={novo} onChange={(e) => setNovo(e.target.value.toUpperCase())} /><button className="adm-btn" disabled={ocupado || !novo.trim()} onClick={() => { trocar([...cods, novo.trim()]); setNovo(''); }}>Adicionar</button></div>}
        <div className="dia-acoes">
          <button className="adm-btn adm-primario" disabled={ocupado || !cods.length} onClick={aprovar}>{ocupado ? 'Preparando…' : 'Aprovar e enviar'}</button>
          <button className="adm-btn" disabled={ocupado} onClick={descartar}>Descartar</button>
        </div>
      </> : (
        <div className="dia-res">
          {res.enviado ? <p>A Lu enviou: “{res.mensagem_lu}”</p> : <p>A Lu não pôde enviar ({res.motivo}). Texto dela, se quiser usar: “{res.mensagem_lu}”</p>}
          <p><b>Sua mensagem pessoal, pronta:</b> “{res.mensagem_anderson}”</p>
          <div className="dia-acoes">
            {res.whatsapp && <EnviarDireto texto={res.enviado ? res.mensagem_anderson : [res.mensagem_anderson, res.mensagem_lu].filter(Boolean).join('\n\n')} leadId={c.lead?.id} telefone={res.whatsapp} aoEnviado={aoFeito} />}
            <button className="adm-link" onClick={aoFeito}>Atualizar a fila</button>
          </div>
        </div>
      )}
      {erro && <p className="adm-erro">{erro}</p>}
    </div>
  );
}

function Perguntas({ g, aoConcluir, aoFeito }) {
  const [texto, setTexto] = useState('');
  const [fora, setFora] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [res, setRes] = useState(null);
  const [erro, setErro] = useState('');
  const ids = g.itens.map((i) => i.tarefa_id).filter((id) => !fora.includes(id));
  const enviar = async () => {
    if (!texto.trim() || !ids.length) return;
    setOcupado(true); setErro('');
    try { setRes(await chamarFuncao('assistente', { acao: 'responder', tarefa_ids: ids, texto })); }
    catch (e) { setErro(e.message); }
    setOcupado(false);
  };
  return (
    <div className="dia-perg">
      <b className="dia-cod">{g.codigo}</b>
      <ul>{g.itens.map((i) => (
        <li key={i.tarefa_id} className={fora.includes(i.tarefa_id) ? 'fora' : ''}>
          <label><input type="checkbox" checked={!fora.includes(i.tarefa_id)} onChange={(e) => setFora(e.target.checked ? fora.filter((x) => x !== i.tarefa_id) : [...fora, i.tarefa_id])} /> <b>{i.cliente}</b>: {i.pedido}</label>
        </li>
      ))}</ul>
      {!res ? <>
        <textarea rows={2} placeholder={`Sua resposta sobre o ${g.codigo} (vale para ${ids.length} cliente${ids.length > 1 ? 's' : ''})`} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="dia-acoes"><button className="adm-btn adm-primario" disabled={ocupado || !texto.trim() || !ids.length} onClick={enviar}>{ocupado ? 'A Lu está respondendo…' : `Responder ${ids.length > 1 ? `os ${ids.length}` : ''}`}</button></div>
      </> : (
        <div className="dia-res">
          {res.guardado && <p className="adm-msg">{res.guardado}</p>}
          {res.resultados.map((r) => (
            <div key={r.tarefa_id} className="dia-res-item">
              {r.enviado ? <p>Enviado para <b>{r.nome}</b>: “{r.mensagem}”</p> : <>
                <p>Não deu para a Lu mandar para <b>{r.nome}</b> ({r.motivo}). Sugestão de texto: “{r.mensagem}”</p>
                <div className="dia-acoes">
                  {r.whatsapp && <EnviarDireto texto={r.mensagem} tarefaId={r.tarefa_id} telefone={r.whatsapp} aoEnviado={() => aoConcluir(r.tarefa_id)} />}
                  <button className="adm-btn" onClick={() => aoConcluir(r.tarefa_id)}>Já mandei</button>
                </div>
              </>}
            </div>
          ))}
          <button className="adm-link" onClick={aoFeito}>Atualizar a fila</button>
        </div>
      )}
      {erro && <p className="adm-erro">{erro}</p>}
    </div>
  );
}

function Conversa({ c, aoAbrir, aoDevolver, compacta }) {
  if (compacta) return (
    <div className="dia-mini">
      <div className="dia-txt"><b>{c.lead?.nome || fone(c.lead?.whatsapp) || 'Sem nome'}</b><small>{haQuanto(c.ultima)}</small></div>
      <div className="dia-acoes"><button className="adm-link" onClick={() => aoAbrir?.(c.id)}>Abrir</button>{c.lu_pode !== false && <button className="adm-link" onClick={() => aoDevolver(c.id)}>Devolver à Lu</button>}</div>
    </div>
  );
  return (
    <div className="dia-item">
      <div className="dia-txt">
        <b>{c.lead?.nome || fone(c.lead?.whatsapp) || 'Sem nome'}</b>
        <small>{c.esperando ? `esperando você ${haQuanto(c.ultima)}` : `última mensagem ${haQuanto(c.ultima)}`}{c.trecho ? ` · “${c.trecho}”` : ''}</small>
      </div>
      <div className="dia-acoes">
        <button className="adm-btn adm-primario" onClick={() => aoAbrir?.(c.id)}>Abrir conversa</button>
        {c.lu_pode !== false && <button className="adm-btn" onClick={() => aoDevolver(c.id)}>Devolver à Lu</button>}
      </div>
    </div>
  );
}

// Envia a mensagem do Anderson direto do painel, pelo número dele (98913). Fora da janela de 24 h usa o modelo aprovado;
// se nada der, oferece abrir o WhatsApp como último recurso.
function EnviarDireto({ texto, tarefaId, leadId, telefone, reaquecerId, aoEnviado, aoAbrirFora }) {
  const [estado, setEstado] = useState('');
  const [msg, setMsg] = useState('');
  const enviar = async () => {
    if (!String(texto || '').trim()) return;
    setEstado('enviando'); setMsg('');
    try {
      const r = await chamarFuncao('assistente', { acao: 'enviar_lead', texto: String(texto).trim(), tarefa_id: tarefaId || undefined, lead_id: leadId || undefined, telefone, reaquecer_id: reaquecerId || undefined });
      if (r?.ok) { setEstado('ok'); setMsg(r.via === 'agendado' ? 'Na fila: o cliente não escreve há mais de 24 h, então a mensagem sai sozinha pelo seu número assim que a Meta liberar o modelo de retomada.' : r.via === '98913-modelo' ? 'Enviado pelo seu número (modelo de retomada).' : r.via === '9545' ? 'Enviado pelo número do site.' : 'Enviado pelo seu número.'); setTimeout(() => aoEnviado?.(), r.via === 'agendado' ? 4000 : 1200); return; }
      setEstado('fora');
      setMsg(r?.erro || 'Não consegui enviar.');
    } catch (e) { setEstado('fora'); setMsg('Não consegui enviar: ' + e.message); }
  };
  if (estado === 'ok') return <small className="dia-env-ok">✓ {msg}</small>;
  return (
    <>
      <button className="adm-btn adm-whats" disabled={estado === 'enviando'} onClick={enviar}>{estado === 'enviando' ? 'Enviando…' : 'Enviar agora'}</button>
      {estado === 'fora' && <small className="adm-erro">{msg} <a className="adm-link" href={`https://wa.me/${String(telefone).replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener" onClick={() => aoAbrirFora?.()}>abrir no WhatsApp</a></small>}
    </>
  );
}

// Mensagens suas que esperam a Meta liberar o modelo (cliente sem escrever há mais de 24 h).
// Pelo app do WhatsApp Business no celular não existe essa trava: toque, envie e marque como enviada.
function FilaCelular() {
  const [itens, setItens] = useState(null);
  const carregar = useCallback(async () => {
    const { data } = await sb().from('envios_pendentes').select('id,telefone,texto,criado_em,lead_id,tarefa_id,leads(nome,termometro)').is('enviado_em', null).lt('tentativas', 60).order('criado_em').limit(80);
    setItens((data || []).sort((a, b) => (b.leads?.termometro ?? -1) - (a.leads?.termometro ?? -1)));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const enviei = async (x) => {
    const agora = new Date().toISOString();
    await sb().from('envios_pendentes').update({ enviado_em: agora, via: 'celular' }).eq('id', x.id);
    if (x.lead_id) await sb().from('leads').update({ ultima_atividade: agora }).eq('id', x.lead_id);
    setItens((l) => (l || []).filter((y) => y.id !== x.id));
  };
  const tirar = async (x) => {
    await sb().from('envios_pendentes').update({ tentativas: 60, erro: 'retirado da fila pelo Anderson' }).eq('id', x.id);
    setItens((l) => (l || []).filter((y) => y.id !== x.id));
  };
  if (!itens || !itens.length) return null;
  return (
    <div className="adm-bloco" id="dia-fila-cel">
      <h2>Esperando a Meta <span className="adm-badge">{itens.length}</span></h2>
      <p className="adm-sub">Estas mensagens saem sozinhas quando a Meta aprovar o modelo. Se não quiser esperar, envie pelo WhatsApp Business do celular (lá não existe a trava de 24 h) e toque em "Enviei". Os mais quentes estão no topo.</p>
      <div className="dia-lista">{itens.map((x) => (
        <div key={x.id} className="dia-dec">
          <div className="dia-dec-corpo">
            <b>{x.leads?.nome || fone(x.telefone)}{x.leads?.termometro != null && <span className="adm-tag">{x.leads.termometro}</span>}</b>
            <small>{fone(x.telefone)} · na fila desde {new Date(x.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
            <p className="dia-msg">{x.texto}</p>
          </div>
          <div className="dia-dec-acoes">
            <a className="adm-btn adm-whats" href={`https://wa.me/${String(x.telefone).replace(/\D/g, '')}?text=${encodeURIComponent(x.texto)}`} target="_blank" rel="noopener">Abrir no celular</a>
            <button className="adm-btn" onClick={() => enviei(x)}>Enviei</button>
            <button className="adm-link" onClick={() => tirar(x)}>tirar da fila</button>
          </div>
        </div>
      ))}</div>
    </div>
  );
}
