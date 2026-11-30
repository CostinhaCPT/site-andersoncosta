'use client';
// Meu dia: uma fila só, em ordem, com o que fazer agora. Mesma fila do resumo das 7h30 e do fechamento das 18h (função assistente).
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { chamarFuncao, fone, hora } from '@/lib/admin/ia';
import { rotuloEtapa } from '@/lib/admin/crm';

const amanha8 = () => { const d = new Date(Date.now() + 864e5); const ymd = d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); return new Date(`${ymd}T08:00:00-03:00`).toISOString(); };
const haQuanto = (d) => { const h = Math.round((Date.now() - Date.parse(d)) / 36e5); return h < 1 ? 'agora há pouco' : h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dia${h >= 48 ? 's' : ''}`; };
const quando = (x) => (x.atrasada ? `atrasada desde ${new Date(x.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : hora(x.quando));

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

  const concluir = async (id) => { await sb().from('tarefas').update({ concluida_em: new Date().toISOString() }).eq('id', id); carregar(); };
  const adiar = async (id, iso) => { await sb().from('tarefas').update({ vence_em: iso }).eq('id', id); carregar(); };
  const devolver = async (id) => { await sb().from('conversas').update({ status: 'bot', atualizado_em: new Date().toISOString() }).eq('id', id); carregar(); };

  if (!f) return <section className="adm-pagina"><h1>Meu dia</h1><p className="adm-sub">{erro || 'Montando sua fila…'}</p></section>;
  const esperando = f.conversas.filter((c) => c.esperando);
  const outras = f.conversas.filter((c) => !c.esperando);
  const pct = f.total + feitasHoje ? Math.round((feitasHoje / (f.total + feitasHoje)) * 100) : 100;
  return (
    <section className="adm-pagina adm-dia">
      <div className="adm-cabeca">
        <div>
          <h1>Meu dia</h1>
          <p className="adm-sub">{f.total ? `Faltam ${f.total} para zerar o dia` : 'Dia zerado. Excelente!'}{feitasHoje ? ` · ${feitasHoje} feita${feitasHoje > 1 ? 's' : ''} hoje` : ''}</p>
        </div>
        <button className="adm-btn" onClick={carregar}>Atualizar</button>
      </div>
      <div className="dia-barra"><span style={{ width: `${pct}%` }} /></div>
      {erro && <p className="adm-erro">{erro}</p>}

      <Bloco titulo="Agora" sub="Atrasadas, próximas 2 horas e visitas para confirmar" n={f.agora.length}>
        {f.agora.map((x) => <Item key={x.id} x={x} aoConcluir={concluir} aoAdiar={adiar} aoAbrirNegocio={aoAbrirNegocio} aoIr={aoIr} />)}
      </Bloco>

      <Bloco titulo="Perguntas de clientes" sub="Uma resposta vale para todos os clientes do mesmo imóvel. A Lu repassa com as palavras dela e guarda no imóvel." n={f.perguntas.length}>
        {f.perguntas.map((g) => <Perguntas key={g.codigo} g={g} aoConcluir={concluir} aoFeito={carregar} />)}
      </Bloco>

      <Bloco titulo="Clientes esperando você" sub="Conversas que estão com você e o cliente foi o último a escrever" n={esperando.length}>
        {esperando.map((c) => <Conversa key={c.id} c={c} aoAbrir={aoAbrirConversa} aoDevolver={devolver} />)}
      </Bloco>

      <Bloco titulo="Mais tarde hoje" n={f.hoje.length}>
        {f.hoje.map((x) => <Item key={x.id} x={x} aoConcluir={concluir} aoAdiar={adiar} aoAbrirNegocio={aoAbrirNegocio} aoIr={aoIr} />)}
      </Bloco>

      <Bloco titulo="Leads quentes esfriando" sub="Qualificados ou com visita, sem contato há mais de 2 dias" n={f.esfriando.length}>
        {f.esfriando.map((x) => (
          <div key={x.id} className="dia-item">
            <div className="dia-txt"><b>{x.lead?.nome || fone(x.lead?.whatsapp) || 'Lead'}</b><small>{rotuloEtapa(x.etapa)} · último contato {haQuanto(x.ultima)}{x.imovel ? ` · ${x.imovel}` : ''}</small></div>
            <div className="dia-acoes">
              <button className="adm-btn" onClick={() => aoAbrirNegocio?.(x.id)}>Abrir</button>
              {x.lead?.whatsapp && <a className="adm-btn adm-whats" href={`https://wa.me/${x.lead.whatsapp}`} target="_blank" rel="noopener">WhatsApp</a>}
            </div>
          </div>
        ))}
      </Bloco>

      {outras.length > 0 && <Bloco titulo="Outras conversas com você" sub="A Lu está pausada nelas. Devolva as que ela pode seguir." n={outras.length}>
        {outras.map((c) => <Conversa key={c.id} c={c} aoAbrir={aoAbrirConversa} aoDevolver={devolver} />)}
      </Bloco>}

      {f.revisar > 0 && <p className="adm-sub">Também há {f.revisar} imóve{f.revisar > 1 ? 'is' : 'l'} para revisar (pente fino). <button className="adm-link" onClick={() => aoIr?.('tarefas')}>Ver em Tarefas</button></p>}
      <p className="adm-nota">Às 7h30 a Lu manda esta lista no seu WhatsApp e por e-mail. Às 18h chega o fechamento, e o que ficou atrasado passa para o dia seguinte às 8h.</p>
    </section>
  );
}

function Bloco({ titulo, sub, n, children }) {
  if (!n) return null;
  return (
    <div className="adm-bloco">
      <h2>{titulo} <span className="adm-badge">{n}</span></h2>
      {sub && <p className="adm-sub">{sub}</p>}
      <div className="dia-lista">{children}</div>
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
      </div>
      <div className="dia-acoes">
        {x.lead?.whatsapp && <a className="adm-btn adm-whats" href={`https://wa.me/${x.lead.whatsapp}`} target="_blank" rel="noopener">WhatsApp</a>}
        {x.lead?.id && <button className="adm-btn" onClick={() => aoAbrirNegocio?.(x.lead.id)}>Abrir</button>}
        {visita ? <button className="adm-btn" onClick={() => aoIr?.('agenda')}>{x.status === 'solicitada' ? 'Confirmar' : 'Agenda'}</button> : <>
          <button className="adm-link" onClick={() => aoAdiar(x.id, new Date(Date.now() + 2 * 36e5).toISOString())}>+2 h</button>
          <button className="adm-link" onClick={() => aoAdiar(x.id, amanha8())}>amanhã 8h</button>
        </>}
      </div>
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
                  {r.whatsapp && <a className="adm-btn adm-whats" href={`https://wa.me/${r.whatsapp}?text=${encodeURIComponent(r.mensagem)}`} target="_blank" rel="noopener">Mandar pelo meu WhatsApp</a>}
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

function Conversa({ c, aoAbrir, aoDevolver }) {
  return (
    <div className="dia-item">
      <div className="dia-txt">
        <b>{c.lead?.nome || fone(c.lead?.whatsapp) || 'Sem nome'}</b>
        <small>{c.esperando ? `esperando você ${haQuanto(c.ultima)}` : `última mensagem ${haQuanto(c.ultima)}`}{c.trecho ? ` · “${c.trecho}”` : ''}</small>
      </div>
      <div className="dia-acoes">
        <button className="adm-btn adm-primario" onClick={() => aoAbrir?.(c.id)}>Abrir conversa</button>
        <button className="adm-btn" onClick={() => aoDevolver(c.id)}>Devolver à Lu</button>
      </div>
    </div>
  );
}
