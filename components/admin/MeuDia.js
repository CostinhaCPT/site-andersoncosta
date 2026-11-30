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

      <Bloco titulo="Curadorias para validar" sub="A Lu montou com o que o cliente contou. Troque o que quiser e aprove: ela envia e a sua mensagem pessoal fica pronta." n={(f.curadorias || []).length}>
        {(f.curadorias || []).map((c) => <Curadoria key={c.lead?.id} c={c} aoFeito={carregar} aoAbrirNegocio={aoAbrirNegocio} />)}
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
        {x.texto && <p className="dia-msg">“{x.texto}”</p>}
      </div>
      <div className="dia-acoes">
        {x.lead?.whatsapp && <a className="adm-btn adm-whats" href={`https://wa.me/${x.lead.whatsapp}${x.texto ? `?text=${encodeURIComponent(x.texto)}` : ''}`} target="_blank" rel="noopener">{x.texto ? 'Enviar pelo meu WhatsApp' : 'WhatsApp'}</a>}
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
  const im = (cod) => c.imoveis.find((i) => i.codigo === cod) || { codigo: cod };
  return (
    <div className="dia-perg">
      <div className="dia-item" style={{ border: 0, padding: 0, background: 'none' }}>
        <div className="dia-txt"><b>{c.lead?.nome || fone(c.lead?.whatsapp) || 'Cliente'}</b>
          <small>{c.motivo}{c.renda ? ` · renda da família ${brl(c.renda)}` : ''}</small></div>
        <div className="dia-acoes"><button className="adm-link" onClick={() => aoAbrirNegocio?.(c.lead.id)}>abrir negócio</button></div>
      </div>
      {!res ? <>
        <ul>{cods.map((cod) => { const i = im(cod); return (
          <li key={cod}><a href={i.slug ? `/imovel/${i.slug}/` : '#'} target="_blank" rel="noopener"><b>{cod}</b></a> {i.titulo || ''}{i.bairro ? ` · ${i.bairro}` : ''}{i.preco ? ` · ${brl(i.preco)}` : ''} <button className="adm-link" disabled={ocupado} onClick={() => trocar(cods.filter((x) => x !== cod))}>tirar</button></li>
        ); })}</ul>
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
            {res.whatsapp && <a className="adm-btn adm-whats" href={`https://wa.me/${res.whatsapp}?text=${encodeURIComponent(res.mensagem_anderson)}`} target="_blank" rel="noopener">Enviar pelo meu WhatsApp</a>}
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
