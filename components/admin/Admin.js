'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { fone } from '@/lib/admin/ia';
import Imoveis from './Imoveis';
import Pipeline from './Pipeline';
import Agenda from './Agenda';
import Configuracoes from './Configuracoes';
import Lps from './Lps';
import Whatsapp from './Whatsapp';
import Contatos from './Contatos';
import TarefasPainel from './TarefasPainel';
import Estudio from './Estudio';
import Relatorios from './Relatorios';
import Anuncios from './Anuncios';
import Avisos from './Avisos';
import Artigos from './Artigos';
import MeuDia from './MeuDia';
import PotencialPagina from './PotencialPagina';
import RoteiroVisita from './RoteiroVisita';
import Previsao from './Previsao';
import Ajuda, { AjudaDaTela, useNovidadesNaoVistas } from './Ajuda';

export default function Admin() {
  const [sessao, setSessao] = useState(undefined);
  const [permitido, setPermitido] = useState(null);
  const [aba, setAba] = useState('dia');
  const [fila, setFila] = useState(0);
  const [abrirConversa, setAbrirConversa] = useState(null);
  const [recuperando, setRecuperando] = useState(false);
  const [abrirLead, setAbrirLead] = useState(null);
  const [pendentes, setPendentes] = useState(0);
  const [abrirContato, setAbrirContato] = useState(null);
  const [abrirImovel, setAbrirImovel] = useState(null);
  const [atrasadas, setAtrasadas] = useState(0);
  const [avisos, setAvisos] = useState(0);
  const [nonce, setNonce] = useState(0);
  const [novidades, verNovidades] = useNovidadesNaoVistas();
  const ir = (a) => { setAba(a); setNonce((n) => n + 1); };

  // App instalável: service worker e aba pedida pela notificação (?aba=tarefas)
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw-admin.js', { scope: '/admin/' }).catch(() => {});
    const q = new URLSearchParams(window.location.search).get('aba');
    if (q && ['dia', 'avisos', 'imoveis', 'pipeline', 'negocios', 'potencial', 'visita', 'contatos', 'tarefas', 'agenda', 'lps', 'estudio', 'blog', 'anuncios', 'relatorios', 'whats', 'config', 'ajuda'].includes(q)) setAba(q);
    // Link direto para um negócio (?aba=pipeline&lead=ID), usado nos lembretes e resumos da Lu
    const lead = new URLSearchParams(window.location.search).get('lead');
    if (lead && /^[0-9a-f-]{36}$/i.test(lead)) { setAbrirLead(lead); setAba('pipeline'); }
  }, []);
  useEffect(() => {
    const c = sb();
    c.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data: sub } = c.auth.onAuthStateChange((ev, s) => { setSessao(s); if (ev === 'PASSWORD_RECOVERY') setRecuperando(true); });
    return () => sub.subscription.unsubscribe();
  }, []);
  // Duplo fator: com o app autenticador ativo, a sessão precisa do código de 6 dígitos (aal2) antes de liberar o admin
  const [nivel, setNivel] = useState(null);
  useEffect(() => {
    if (!sessao) { setNivel(null); return; }
    sb().auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (data?.currentLevel === 'aal2') setNivel('ok');
      else if (data?.nextLevel === 'aal2') setNivel('desafio');
      else setNivel('ativar');
    });
  }, [sessao]);
  useEffect(() => {
    if (!sessao || nivel !== 'ok') { setPermitido(null); return; }
    sb().rpc('eh_admin').then(({ data }) => setPermitido(data === true));
  }, [sessao, nivel]);
  useEffect(() => {
    if (!permitido) return;
    sb().from('visitas').select('id', { count: 'exact', head: true }).eq('status', 'solicitada')
      .gte('inicio', new Date(Date.now() - 864e5).toISOString()).then(({ count }) => setPendentes(count || 0));
    sb().from('tarefas').select('id', { count: 'exact', head: true }).is('concluida_em', null).lt('vence_em', new Date().toISOString())
      .then(({ count }) => setAtrasadas(count || 0));
    contarAvisos();
  }, [permitido, aba]);
  const contarAvisos = () => sb().from('notificacoes').select('id', { count: 'exact', head: true }).is('lida_em', null)
    .gte('criado_em', new Date(Date.now() - 30 * 864e5).toISOString()).then(({ count }) => setAvisos(count || 0));

  if (sessao === undefined) return <div className="adm adm-centro">Carregando…</div>;
  if (!sessao) return <Login />;
  if (nivel === null) return <div className="adm adm-centro">Verificando acesso…</div>;
  if (nivel === 'desafio') return <Codigo2FA aoConcluir={() => setNivel('ok')} />;
  if (nivel === 'ativar') return <Ativar2FA aoConcluir={() => setNivel('ok')} />;
  if (recuperando) return <NovaSenha aoConcluir={() => setRecuperando(false)} />;
  if (permitido === null) return <div className="adm adm-centro">Verificando acesso…</div>;
  if (!permitido) return (
    <div className="adm adm-centro"><p>Este e-mail não tem acesso ao admin.</p><button className="adm-btn" onClick={() => sb().auth.signOut()}>Sair</button></div>
  );
  return (
    <div className="adm adm-casca">
      <Menu aba={aba} ir={ir} badges={{ dia: fila, avisos, tarefas: atrasadas, agenda: pendentes, ajuda: novidades }} />
      <main className="adm-conteudo">
      {aba === 'dia' && <Busca
        aoLead={(id) => { setAbrirLead(id); setAba('pipeline'); }}
        aoContato={(id) => { setAbrirContato(id); setAba('contatos'); }}
        aoImovel={(cod) => { setAbrirImovel(cod); setAba('imoveis'); }}
        aoTarefa={() => ir('tarefas')}
        aoNovoCliente={() => { setAbrirLead('novo'); setAba('pipeline'); }} />}
      {aba === 'dia' && <MeuDia key={nonce} aoMudar={setFila} aoIr={ir} aoAbrirNegocio={(id) => { setAbrirLead(id); setAba('pipeline'); }} aoAbrirConversa={(id) => { setAbrirConversa(id); setAba('whats'); }} />}
      {aba === 'avisos' && <Avisos key={nonce} aoIr={ir} aoMudar={contarAvisos} />}
      {aba === 'imoveis' && <Imoveis key={nonce} abrirCodigo={abrirImovel} aoAbrir={setAbrirImovel} />}
      {aba === 'pipeline' && <Pipeline key={nonce} abrirId={abrirLead} aoAbrir={setAbrirLead} aoAbrirContato={(id) => { setAbrirContato(id); setAba('contatos'); }} />}
      {aba === 'negocios' && <Previsao key={nonce} aoAbrirNegocio={(id) => { setAbrirLead(id); setAba('pipeline'); }} />}
      {aba === 'potencial' && <PotencialPagina key={nonce} aoAbrirNegocio={(id) => { setAbrirLead(id); setAba('pipeline'); }} />}
      {aba === 'visita' && <RoteiroVisita key={nonce} />}
      {aba === 'contatos' && <Contatos key={nonce} abrirId={abrirContato} aoAbrirNegocio={(id) => { setAbrirLead(id); setAbrirContato(null); setAba('pipeline'); }} />}
      {aba === 'tarefas' && <TarefasPainel key={nonce} aoAbrirContato={(id) => { setAbrirContato(id); setAba('contatos'); }} aoAbrirNegocio={(id) => { setAbrirLead(id); setAba('pipeline'); }} />}
      {aba === 'agenda' && <Agenda key={nonce} aoAbrirLead={(id) => { setAbrirLead(id); setAba('pipeline'); }} />}
      {aba === 'lps' && <Lps key={nonce} />}
      {aba === 'estudio' && <Estudio key={nonce} />}
      {aba === 'blog' && <Artigos key={nonce} />}
      {aba === 'anuncios' && <Anuncios key={nonce} />}
      {aba === 'relatorios' && <Relatorios key={nonce} />}
      {aba === 'whats' && <Whatsapp key={nonce} abrirId={abrirConversa} aoAbrir={() => setAbrirConversa(null)} aoAbrirNegocio={(id) => { setAbrirLead(id); setAba('pipeline'); }} />}
      {aba === 'config' && <Configuracoes key={nonce} />}
      {aba === 'ajuda' && <Ajuda key={nonce} aoVerNovidades={verNovidades} />}
      </main>
      <AjudaDaTela aba={aba} />
    </div>
  );
}

// Ícones de traço simples, no padrão do protótipo AC CRM 2.0
const IC = {
  dia: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  pipeline: <><rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="11" rx="1" /><rect x="17" y="4" width="4" height="7" rx="1" /></>,
  agenda: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></>,
  whats: <path d="M21 12a8.5 8.5 0 0 1-12.4 7.6L3 21l1.4-5.4A8.5 8.5 0 1 1 21 12z" />,
  tarefas: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12l3 3 5-6" /></>,
  contatos: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3" /></>,
  avisos: <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  imoveis: <path d="M3 11l9-7 9 7M5 10v10h14V10" />,
  potencial: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  visita: <><path d="M9 11l2 2 4-4" /><rect x="4" y="4" width="16" height="16" rx="2" /></>,
  lps: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 13h8M8 16h5" /></>,
  estudio: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3" /></>,
  blog: <path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" />,
  anuncios: <path d="M3 10v4l12 5V5zM15 9a3 3 0 0 1 0 6M6 14v5h3" />,
  relatorios: <path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6" />,
  negocios: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  ajuda: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01" /></>,
  config: <><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" /></>,
  mais: <path d="M4 6h16M4 12h16M4 18h16" />,
};
const Icone = ({ n }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[n]}</svg>;

const GRUPOS = [
  ['Rotina', [['dia', 'Meu dia'], ['pipeline', 'Pipeline'], ['negocios', 'Negócios'], ['agenda', 'Agenda'], ['whats', 'WhatsApp'], ['tarefas', 'Tarefas'], ['contatos', 'Contatos'], ['avisos', 'Avisos']]],
  ['Imóveis', [['imoveis', 'Imóveis'], ['potencial', 'Potencial'], ['visita', 'Roteiro de visita']]],
  ['Marketing', [['lps', 'Páginas'], ['estudio', 'Estúdio'], ['blog', 'Blog'], ['anuncios', 'Anúncios'], ['relatorios', 'Relatórios']]],
];
const FIXOS = ['dia', 'pipeline', 'agenda', 'whats'];

function Menu({ aba, ir, badges }) {
  const [mais, setMais] = useState(false);
  const todos = GRUPOS.flatMap(([, it]) => it);
  const rotulo = Object.fromEntries([...todos, ['config', 'Ajustes'], ['ajuda', 'Ajuda']]);
  const Item = ({ id }) => (
    <button className={aba === id ? 'on' : ''} aria-current={aba === id ? 'page' : undefined} onClick={() => { ir(id); setMais(false); }}>
      <Icone n={id} /><span>{rotulo[id]}</span>{badges[id] > 0 && <span className="adm-badge">{badges[id]}</span>}
    </button>
  );
  return (
    <>
      <nav className="adm-lateral" aria-label="Menu principal">
        <div className="adm-marca"><span className="adm-mono">AC</span><span><b>ANDERSON COSTA</b><small>Negócios Imobiliários</small></span></div>
        {GRUPOS.map(([g, it]) => (
          <div key={g} className="adm-grupo"><span className="adm-grupo-t">{g}</span>{it.map(([id]) => <Item key={id} id={id} />)}</div>
        ))}
        <LuStatus />
        <div className="adm-grupo adm-rodape"><Item id="ajuda" /><Item id="config" /><button onClick={() => sb().auth.signOut()}><Icone n="mais" /><span>Sair</span></button></div>
      </nav>
      <nav className="adm-abas" aria-label="Menu">
        {FIXOS.map((id) => <Item key={id} id={id} />)}
        <button className={!FIXOS.includes(aba) ? 'on' : ''} aria-expanded={mais} onClick={() => setMais(!mais)}><Icone n="mais" /><span>Mais</span>
          {['tarefas', 'avisos', 'ajuda'].some((k) => badges[k] > 0) && <span className="adm-ponto" />}</button>
      </nav>
      {mais && (
        <div className="adm-mais" onClick={() => setMais(false)}>
          <div className="adm-mais-caixa" onClick={(e) => e.stopPropagation()}>
            {GRUPOS.map(([g, it]) => (
              <div key={g} className="adm-grupo"><span className="adm-grupo-t">{g}</span>
                <div className="adm-mais-grade">{it.filter(([id]) => !FIXOS.includes(id)).map(([id]) => <Item key={id} id={id} />)}</div></div>
            ))}
            <div className="adm-mais-grade"><Item id="ajuda" /><Item id="config" /><button onClick={() => sb().auth.signOut()}><Icone n="mais" /><span>Sair</span></button></div>
          </div>
        </div>
      )}
    </>
  );
}

// Busca única do topo (AC CRM 2.0): cliente, contato, imóvel ou código, mais atalhos de tarefa e cliente novo.
function Busca({ aoLead, aoContato, aoImovel, aoTarefa, aoNovoCliente }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); return; }
    const id = setTimeout(async () => {
      const like = `%${t.replace(/[%,()]/g, ' ')}%`;
      const dig = t.replace(/\D/g, '');
      const ehCod = /^(dm|ac)-?\d+$/i.test(t.replace(/\s/g, ''));
      const cod = ehCod ? t.toUpperCase().replace(/\s/g, '').replace(/^(DM|AC)-?/, (m, p) => `${p}-`) : null;
      const filtroPessoa = dig.length >= 4 ? `nome.ilike.${like},whatsapp.ilike.%${dig}%` : `nome.ilike.${like}`;
      const [l, c, i] = await Promise.all([
        sb().from('leads').select('id,nome,whatsapp,etapa,imovel_codigo').or(filtroPessoa).order('atualizado_em', { ascending: false, nullsFirst: false }).limit(6),
        sb().from('contatos').select('id,nome,whatsapp').or(filtroPessoa).limit(4),
        cod ? sb().from('imoveis').select('codigo,titulo,bairro,status').ilike('codigo', `${cod}%`).limit(6)
          : sb().from('imoveis').select('codigo,titulo,bairro,status').or(`titulo.ilike.${like},bairro.ilike.${like}`).limit(6),
      ]);
      setRes({ leads: l.data || [], contatos: c.data || [], imoveis: i.data || [] });
    }, 250);
    return () => clearTimeout(id);
  }, [q]);
  const limpar = () => { setQ(''); setRes(null); };
  const vazio = res && !res.leads.length && !res.contatos.length && !res.imoveis.length;
  return (
    <div className="busca-topo">
      <div className="busca-linha">
        <label className="adm-busca-campo">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <span className="sr">Buscar</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && limpar()} placeholder="Buscar cliente, imóvel ou código (DM-409)" />
        </label>
        <button className="adm-btn" onClick={aoTarefa}>+ Tarefa</button>
        <button className="adm-btn adm-primario" onClick={aoNovoCliente}>+ Novo cliente</button>
      </div>
      {res && (
        <div className="busca-res" role="listbox">
          {vazio && <p className="adm-sub">Nada encontrado para “{q.trim()}”.</p>}
          {res.leads.length > 0 && <><span className="busca-t">Clientes</span>{res.leads.map((x) => (
            <button key={x.id} onClick={() => { limpar(); aoLead(x.id); }}><b>{x.nome || fone(x.whatsapp) || 'Cliente'}</b><small>{[x.etapa, x.imovel_codigo].filter(Boolean).join(' · ')}</small></button>))}</>}
          {res.contatos.length > 0 && <><span className="busca-t">Contatos</span>{res.contatos.map((x) => (
            <button key={x.id} onClick={() => { limpar(); aoContato(x.id); }}><b>{x.nome || fone(x.whatsapp)}</b><small>{fone(x.whatsapp)}</small></button>))}</>}
          {res.imoveis.length > 0 && <><span className="busca-t">Imóveis</span>{res.imoveis.map((x) => (
            <button key={x.codigo} onClick={() => { limpar(); aoImovel(x.codigo); }}><b>{x.codigo} · {x.titulo}</b><small>{x.bairro} · {x.status}</small></button>))}</>}
        </div>
      )}
    </div>
  );
}

// Cartão "Lu está atendendo": conversas com a Lu que tiveram mensagem na última meia hora.
function LuStatus() {
  const [n, setN] = useState(null);
  useEffect(() => {
    const ler = () => sb().from('conversas').select('id', { count: 'exact', head: true }).eq('status', 'bot')
      .gte('atualizado_em', new Date(Date.now() - 30 * 6e4).toISOString()).then(({ count }) => setN(count ?? 0));
    ler(); const t = setInterval(ler, 60e3); return () => clearInterval(t);
  }, []);
  if (n === null) return null;
  return (
    <div className="adm-lu">
      <b><span className={n ? 'on' : ''} />{n ? 'Lu está atendendo' : 'Lu de prontidão'}</b>
      <small>{n ? `${n} conversa${n > 1 ? 's' : ''} agora` : 'nenhuma conversa na última meia hora'}</small>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const entrar = async (e) => {
    e.preventDefault(); setOcupado(true); setMsg('');
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) setMsg('E-mail ou senha incorretos.');
    setOcupado(false);
  };
  const esqueci = async () => {
    if (!email.trim()) { setMsg('Digite seu e-mail e toque em "Esqueci a senha" de novo.'); return; }
    await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/admin/' });
    setMsg('Se o e-mail tiver acesso, chega um link para criar uma nova senha.');
  };
  return (
    <div className="adm adm-centro">
      <form className="adm-login" onSubmit={entrar}>
        <img src="/marca/anderson-costa-horizontal-preto.svg" alt="Anderson Costa" height="26" />
        <h1>Admin do site</h1>
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        <button className="adm-btn adm-primario" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" className="adm-link" onClick={esqueci}>Esqueci a senha</button>
        {msg && <p className="adm-msg">{msg}</p>}
      </form>
    </div>
  );
}

// Código de 6 dígitos do app autenticador (Google Authenticator, Microsoft Authenticator, 1Password etc.)
function Codigo2FA({ aoConcluir }) {
  const [codigo, setCodigo] = useState('');
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const confirmar = async (e) => {
    e.preventDefault(); setOcupado(true); setMsg('');
    const { data: f } = await sb().auth.mfa.listFactors();
    const fator = (f?.totp || []).find((x) => x.status === 'verified');
    if (!fator) { setMsg('Nenhum autenticador ativo nesta conta.'); setOcupado(false); return; }
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo.replace(/\D/g, '') });
    setOcupado(false);
    if (error) { setMsg('Código inválido ou vencido. Confira o app e tente de novo.'); setCodigo(''); return; }
    aoConcluir();
  };
  return (
    <div className="adm adm-centro">
      <form className="adm-login" onSubmit={confirmar}>
        <img src="/marca/anderson-costa-horizontal-preto.svg" alt="Anderson Costa" height="26" />
        <h1>Confirme que é você</h1>
        <p className="adm-msg">Abra o app autenticador e digite o código de 6 dígitos do Admin Anderson Costa.</p>
        <label>Código<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value)} required /></label>
        <button className="adm-btn adm-primario" disabled={ocupado}>{ocupado ? 'Conferindo…' : 'Entrar'}</button>
        <button type="button" className="adm-link" onClick={() => sb().auth.signOut()}>Sair</button>
        {msg && <p className="adm-msg">{msg}</p>}
      </form>
    </div>
  );
}

// Primeiro acesso depois da mudança: cadastra o app autenticador (QR code) e confirma com o primeiro código
function Ativar2FA({ aoConcluir }) {
  const [fator, setFator] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    (async () => {
      const { data: f } = await sb().auth.mfa.listFactors();
      for (const x of (f?.all || []).filter((y) => y.status !== 'verified')) await sb().auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await sb().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Admin Anderson Costa ' + new Date().toISOString().slice(0, 10) });
      if (error) setMsg('Não consegui gerar o QR code: ' + error.message); else setFator(data);
    })();
  }, []);
  const confirmar = async (e) => {
    e.preventDefault(); setOcupado(true); setMsg('');
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo.replace(/\D/g, '') });
    setOcupado(false);
    if (error) { setMsg('Código inválido. Espere o próximo código no app e tente de novo.'); setCodigo(''); return; }
    aoConcluir();
  };
  return (
    <div className="adm adm-centro">
      <form className="adm-login" onSubmit={confirmar}>
        <h1>Proteja o admin com o duplo fator</h1>
        <p className="adm-msg">1. Abra o Google Authenticator (ou Microsoft Authenticator, 1Password) e toque em adicionar.<br />2. Leia o QR code abaixo.<br />3. Digite o código de 6 dígitos que aparecer.</p>
        {fator ? <img src={fator.totp.qr_code} alt="QR code do autenticador" width="200" height="200" style={{ background: '#fff', padding: 8, margin: '0 auto' }} /> : <p>Gerando o QR code…</p>}
        {fator && <details><summary>Não consigo ler o QR code</summary><p className="adm-msg">Digite esta chave no app: <code style={{ wordBreak: 'break-all' }}>{fator.totp.secret}</code></p></details>}
        <label>Código<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} value={codigo} onChange={(e) => setCodigo(e.target.value)} required /></label>
        <button className="adm-btn adm-primario" disabled={ocupado || !fator}>{ocupado ? 'Conferindo…' : 'Ativar e entrar'}</button>
        <button type="button" className="adm-link" onClick={() => sb().auth.signOut()}>Sair</button>
        {msg && <p className="adm-msg">{msg}</p>}
      </form>
    </div>
  );
}

function NovaSenha({ aoConcluir }) {
  const [s, setS] = useState('');
  const [msg, setMsg] = useState('');
  const salvar = async (e) => {
    e.preventDefault();
    const { error } = await sb().auth.updateUser({ password: s });
    if (error) setMsg('Não deu certo: ' + error.message); else aoConcluir();
  };
  return (
    <div className="adm adm-centro">
      <form className="adm-login" onSubmit={salvar}>
        <h1>Nova senha</h1>
        <label>Senha nova (mínimo 8 caracteres)<input type="password" autoComplete="new-password" minLength={8} value={s} onChange={(e) => setS(e.target.value)} required /></label>
        <button className="adm-btn adm-primario">Salvar senha</button>
        {msg && <p className="adm-msg">{msg}</p>}
      </form>
    </div>
  );
}
