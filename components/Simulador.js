'use client';
// Simulador de compra (Crédito Expresso Online): jornada fechada em etapas.
// Os números exibidos são os calculados pelo servidor (função "simulador"), com o mesmo motor do PRO.
// Nada de dado pessoal em URL, localStorage, cookie ou analytics: o estado fica só na memória da página.
import { useEffect, useMemo, useRef, useState } from 'react';
import { parsePhoneNumberFromString, AsYouType } from 'libphonenumber-js/mobile';
import { evento, origem } from '@/lib/whats';
import { SITE } from '@/lib/site';
import * as M from '@/supabase/functions/_shared/simulador-motor.js';

const FIN = `${SITE.supabaseUrl}/functions/v1/api-financeira`;
const IMO = `${SITE.supabaseUrl}/functions/v1/api-imoveis`;
const FUNCAO = `${SITE.supabaseUrl}/functions/v1/simulador`;
const HOSTS_FOTO = ['ngvnlaxtstjqmsoillne.supabase.co', 'fotos.anderson-ebc.workers.dev', 'andersoncostaimoveis.com.br', 'www.andersoncostaimoveis.com.br'];
const HOSTS_SITE = ['andersoncostaimoveis.com.br', 'www.andersoncostaimoveis.com.br'];
const CIDADES_PADRAO = ['Jaraguá do Sul', 'Guaramirim', 'Schroeder', 'Corupá', 'Massaranduba', 'Pomerode'];
const TOTAL = 4;

const brl = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) : '');
const brlCentavos = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: n % 1 ? 2 : 0 }) : '');
function seguro(url, hosts) {
  try { const u = new URL(url); return u.protocol === 'https:' && hosts.includes(u.hostname) && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}

/**
 * Lê valor em reais digitado no padrão brasileiro sem confundir milhar com decimal.
 * "8.500" = 8500; "8500,50" = 8500.5; "1.234.567,8" = 1234567.8; "8500.5" = 8500.5; "R$ 3 mil" não é aceito (pede número).
 */
export function lerReais(txt) {
  let s = String(txt ?? '').replace(/R\$|\s/gi, '');
  if (!s) return null;
  if (!/^[\d.,]+$/.test(s)) return NaN;
  if (s.includes(',')) {
    const [inteiro, dec, ...resto] = s.split(',');
    if (resto.length || !/^\d{0,2}$/.test(dec) || (inteiro.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(inteiro))) return NaN;
    s = inteiro.replace(/\./g, '') + '.' + (dec || '0');
  } else if (s.includes('.')) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (!/^\d+\.\d{1,2}$/.test(s)) return NaN;
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

async function getJson(url, tentativas = 2) {
  for (let i = 0; i <= tentativas; i++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 10000);
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: ac.signal });
      if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      if (i === tentativas) throw e;
      await new Promise((ok) => setTimeout(ok, 500 * 2 ** i));
    } finally { clearTimeout(t); }
  }
}
async function chamar(corpo) {
  const r = await fetch(FUNCAO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || 'Não foi possível concluir agora.'); e.campos = j.campos; e.status = r.status; throw e; }
  return j;
}

// Cache por sessão de página (memória), sem storage
const cache = {};
const configuracao = async () => (cache.cfg ??= (await getJson(`${FIN}/v1/configuracao`))?.dados);
const filtros = async () => (cache.filtros ??= (await getJson(`${IMO}/v1/imoveis/filtros`))?.dados);

export default function Simulador() {
  const [etapa, setEtapa] = useState(0);
  const [f, setF] = useState({ renda: '', nome: '', cidade: '', outraNome: '', outraUf: 'SC', entrada: '', entradaModo: 'valor', telefone: '', email: '', site: '' });
  const [erro, setErro] = useState('');
  const [campos, setCampos] = useState({});
  const [previa, setPrevia] = useState(null);
  const [res, setRes] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [cidades, setCidades] = useState(CIDADES_PADRAO);
  const [origemImovel, setOrigemImovel] = useState(null);
  const [consent, setConsent] = useState({ atendimento: { valor: false, estado: '' }, publicidade: { valor: false, estado: '' } });
  const [gostei, setGostei] = useState({});
  const [contato, setContato] = useState('');
  const [entradaFinal, setEntradaFinal] = useState(null);
  const idem = useRef(null);
  const titulo = useRef(null);
  const iniciou = useRef(false);

  useEffect(() => {
    evento('simulator_view');
    filtros().then((d) => { if (d?.cidades?.length) setCidades([...new Set([...d.cidades.filter((c) => c.estado === 'SC').map((c) => c.nome), ...CIDADES_PADRAO])]); }).catch(() => {});
    // Contexto explícito: código público do imóvel (?imovel=AC-0013) ou cidade da campanha (?cidade=slug)
    try {
      const q = new URLSearchParams(location.search);
      const cod = (q.get('imovel') || '').toUpperCase();
      if (/^[A-Z]{2,4}-\d{1,6}$/.test(cod)) {
        getJson(`${IMO}/v1/imoveis/${encodeURIComponent(cod)}`).then((r) => {
          const p = r?.dados;
          if (p && p.status === 'disponivel') { setOrigemImovel({ codigo: p.codigo, titulo: p.titulo, cidade: p.cidade }); setF((x) => (x.cidade ? x : { ...x, cidade: p.cidade })); }
        }).catch(() => {});
      }
      const cs = q.get('cidade');
      if (cs && /^[a-z-]{3,40}$/.test(cs)) filtros().then((d) => { const c = d?.cidades?.find((x) => x.slug === cs); if (c) setF((x) => (x.cidade ? x : { ...x, cidade: c.nome })); }).catch(() => {});
    } catch {}
  }, []);
  useEffect(() => { titulo.current?.focus(); }, [etapa]);

  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setCampos((c) => ({ ...c, [k]: '' })); setErro(''); };
  const renda = lerReais(f.renda);
  const entradaValor = f.entradaModo === 'zero' ? 0 : f.entradaModo === 'indefinida' ? null : lerReais(f.entrada);
  const cidadeEscolhida = f.cidade === 'outra' ? { nome: f.outraNome.trim(), uf: f.outraUf.trim().toUpperCase() } : f.cidade ? { nome: f.cidade, uf: 'SC' } : null;
  const fone = useMemo(() => {
    const p = parsePhoneNumberFromString(f.telefone || '', 'BR');
    return p && p.isValid() ? p : null;
  }, [f.telefone]);
  const emailOk = !f.email.trim() || /^[^\s@]{1,64}@([a-z0-9-]+\.)+[a-z]{2,}$/i.test(f.email.trim());
  const sugestaoEmail = useMemo(() => {
    const [a, d] = f.email.trim().toLowerCase().split('@');
    const t = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'outlok.com': 'outlook.com', 'yahoo.con': 'yahoo.com' };
    return a && t[d] ? `${a}@${t[d]}` : '';
  }, [f.email]);

  const ir = (n) => {
    if (n > etapa && etapa >= 1) evento('simulation_step_completed', { etapa });
    setErro(''); setEtapa(n); window.scrollTo({ top: document.getElementById('simulador')?.offsetTop - 80 || 0, behavior: 'auto' });
  };
  const comecar = () => { if (!iniciou.current) { iniciou.current = true; evento('simulation_started'); } ir(1); };

  // Etapa 3 -> prévia local (mesmo motor) só para a mensagem de transição; os números mostrados vêm do servidor
  async function preparar(modo) {
    const entradaValor = modo === 'zero' ? 0 : modo === 'indefinida' ? null : lerReais(f.entrada);
    if (modo === 'valor' && f.entrada !== '' && !(entradaValor >= 0)) { setCampos({ entrada: 'Confira o valor. Exemplo: 50.000' }); return; }
    setF((x) => ({ ...x, entradaModo: modo }));
    setEntradaFinal(entradaValor);
    setOcupado(true); setErro(''); setEtapa(9);
    try {
      const cfg = await configuracao();
      if (!cfg?.versao_config) throw new Error('config');
      let mun = null;
      if (cidadeEscolhida?.nome) {
        const d = (await getJson(`${FIN}/v1/municipios?busca=${encodeURIComponent(cidadeEscolhida.nome)}`).catch(() => null))?.dados;
        const lista = (Array.isArray(d) ? d : [d]).map(M.normalizarMunicipio).filter(Boolean).filter((m) => M.normalizar(m.nome) === M.normalizar(cidadeEscolhida.nome) && (!cidadeEscolhida.uf || m.uf === cidadeEscolhida.uf));
        mun = lista.length === 1 ? lista[0] : null;
      }
      const r = M.simularPublico(cfg, { renda, entrada: entradaValor }, mun);
      let tem = false;
      if (r.potencial > 0 && mun) {
        const fs = await filtros().catch(() => null);
        const c = fs?.cidades?.find((x) => M.normalizar(x.nome) === M.normalizar(mun.nome));
        if (c) {
          const qs = new URLSearchParams({ cidade: c.slug, finalidade: 'venda', disponibilidade: 'disponivel', preco_max: String(r.potencial), ordenar: 'preco_desc', por_pagina: '50', pagina: '1' });
          const d = await getJson(`${IMO}/v1/imoveis?${qs}`).catch(() => null);
          tem = M.recomendar(cfg, r, d?.dados || []).length > 0;
        }
      }
      setPrevia({ tem, municipio: mun });
      idem.current = crypto.randomUUID();
      setEtapa(4);
    } catch {
      setEtapa(3);
      setErro('Não consegui consultar as condições agora. Tente de novo em instantes ou fale comigo pelo WhatsApp.');
    } finally { setOcupado(false); }
  }

  async function revelar(e) {
    e?.preventDefault();
    if (!fone) { setCampos({ telefone: 'Informe um celular com DDD. Exemplo: (47) 99999-9999' }); return; }
    if (!emailOk) { setCampos({ email: 'Confira o e-mail ou deixe em branco.' }); return; }
    setOcupado(true); setErro('');
    try {
      const o = origem(); // só UTMs da campanha, sem dado pessoal
      const r = await chamar({
        acao: 'registrar', idem: idem.current, nome: f.nome.trim(), telefone: fone.number, email: f.email.trim(), renda, entrada: entradaFinal,
        cidade: previa?.municipio ? { ibge: previa.municipio.ibge } : cidadeEscolhida, imovel: origemImovel?.codigo || null, site: f.site,
        origem: { utm_source: o.utm_source, utm_medium: o.utm_medium, utm_campaign: o.utm_campaign, utm_content: o.utm_content, utm_term: o.utm_term },
      });
      setRes(r);
      evento('generate_lead', { content_category: 'simulador' });
      evento('simulation_completed');
      setEtapa(5);
    } catch (err) {
      if (err.campos) setCampos(err.campos);
      setErro(err.status === 429 ? err.message : `${err.message} Seus dados continuam aqui, é só tentar de novo.`);
    } finally { setOcupado(false); }
  }

  async function mudarConsentimento(finalidade, valor) {
    const anterior = consent[finalidade];
    const status = valor ? 'concedido' : anterior.estado === 'salvo' && anterior.valor ? 'revogado' : 'recusado';
    setConsent((c) => ({ ...c, [finalidade]: { valor, estado: 'salvando' } }));
    try {
      await chamar({ acao: 'consentimento', id: res.id, chave: res.chave, finalidade, status });
      setConsent((c) => ({ ...c, [finalidade]: { valor, estado: 'salvo' } }));
    } catch {
      setConsent((c) => ({ ...c, [finalidade]: { valor: anterior.valor, estado: 'erro' } }));
    }
  }

  async function marcarInteresse(codigo) {
    setGostei((g) => ({ ...g, [codigo]: 'salvando' }));
    try { await chamar({ acao: 'interesse', id: res.id, chave: res.chave, codigo }); setGostei((g) => ({ ...g, [codigo]: 'ok' })); evento('property_interest', { imovel: codigo }); }
    catch { setGostei((g) => ({ ...g, [codigo]: 'erro' })); }
  }

  async function falarComigo() {
    setContato('abrindo');
    // Abre a aba antes da chamada para o navegador não bloquear o pop-up
    const aba = window.open('', '_blank');
    try {
      const r = await chamar({ acao: 'atendimento', id: res.id, chave: res.chave });
      const msg = `Olá, Anderson! Fiz a simulação de compra no site e quero conversar.\nCódigo: ${r.codigo}`;
      const url = `https://wa.me/${r.whatsapp}?text=${encodeURIComponent(msg)}`;
      if (aba) aba.location.href = url; else window.location.href = url;
      evento('whatsapp_click', { local: 'simulador' });
      setContato('ok');
    } catch {
      aba?.close();
      setContato('erro');
    }
  }

  const progresso = etapa >= 1 && etapa <= TOTAL && (
    <div className="sim-progresso" aria-label={`Etapa ${etapa} de ${TOTAL}`}>
      <span>Etapa {etapa} de {TOTAL}</span>
      <div aria-hidden="true">{[1, 2, 3, 4].map((x) => <i key={x} className={x <= etapa ? 'on' : ''} />)}</div>
    </div>
  );
  const msgErro = <p className="sim-erro" role="alert" aria-live="assertive">{erro}</p>;
  const erroCampo = (k) => campos[k] ? <span className="sim-erro-campo" id={`erro-${k}`}>{campos[k]}</span> : null;

  return (
    <div id="simulador" className="sim">
      {etapa === 0 && (
        <div className="sim-passo">
          <h1 ref={titulo} tabIndex={-1}>Seu próximo imóvel começa com uma possibilidade</h1>
          <p className="sim-sub">Descubra uma estimativa de compra e encontre imóveis que combinam com seus planos.</p>
          {origemImovel && <p className="sim-nota">Vamos simular a compra do imóvel {origemImovel.codigo} e mostrar outras opções que combinam com você.</p>}
          <button className="btn btn-escuro sim-cta" onClick={comecar}>Descobrir minhas possibilidades</button>
          <p className="sim-mini">Gratuito, sem compromisso e sem consulta ao CPF.</p>
          <a className="sim-link" href="/imoveis/">Prefiro ver os imóveis ou vou comprar à vista</a>
        </div>
      )}

      {etapa === 1 && (
        <form className="sim-passo" onSubmit={(e) => { e.preventDefault(); if (renda > 0) ir(2); else setCampos({ renda: 'Informe um valor maior que zero. Exemplo: 8.500' }); }} noValidate>
          {progresso}
          <h1 ref={titulo} tabIndex={-1}>Qual é a sua renda mensal?</h1>
          <p className="sim-sub">Pode ser individual ou familiar: some a renda bruta de quem vai participar da compra, antes dos descontos.</p>
          <div className="campo">
            <label htmlFor="sim-renda">Renda mensal bruta (R$)</label>
            <input id="sim-renda" inputMode="decimal" autoComplete="off" placeholder="Ex.: 8.500" value={f.renda} onChange={set('renda')} aria-invalid={!!campos.renda} aria-describedby={campos.renda ? 'erro-renda' : 'sim-renda-ver'} />
            <span id="sim-renda-ver" className="sim-mini">{renda > 0 ? `Entendi: ${brlCentavos(renda)} por mês` : Number.isNaN(renda) ? 'Use só números, como 8.500 ou 8500,50' : ''}</span>
            {erroCampo('renda')}
          </div>
          <fieldset className="sim-atalhos"><legend>Ou escolha um valor próximo</legend>
            {[3000, 5000, 10000, 15000, 25000, 50000].map((v) => <button type="button" key={v} className={renda === v ? 'on' : ''} onClick={() => { setF((x) => ({ ...x, renda: v.toLocaleString('pt-BR') })); setCampos({}); }}>{brl(v)}</button>)}
          </fieldset>
          <button className="btn btn-escuro sim-cta" type="submit">Continuar</button>
          <button type="button" className="sim-voltar" onClick={() => ir(0)}>Voltar</button>
        </form>
      )}

      {etapa === 2 && (
        <form className="sim-passo" noValidate onSubmit={(e) => {
          e.preventDefault();
          const nome = f.nome.trim();
          const c = {};
          if (!/^[\p{L}][\p{L}' .-]{1,39}$/u.test(nome)) c.nome = 'Informe seu primeiro nome.';
          if (!cidadeEscolhida?.nome || cidadeEscolhida.nome.length < 2) c.cidade = 'Escolha a cidade onde quer comprar.';
          if (f.cidade === 'outra' && !/^[A-Z]{2}$/.test(cidadeEscolhida?.uf || '')) c.outraUf = 'Informe a UF com duas letras.';
          if (Object.keys(c).length) { setCampos(c); return; }
          ir(3);
        }}>
          {progresso}
          <h1 ref={titulo} tabIndex={-1}>Queremos conhecer um pouco mais sobre você</h1>
          <div className="campo"><label htmlFor="sim-nome">Como posso chamar você?</label>
            <input id="sim-nome" autoComplete="given-name" maxLength={40} placeholder="Seu primeiro nome" value={f.nome} onChange={set('nome')} aria-invalid={!!campos.nome} aria-describedby={campos.nome ? 'erro-nome' : undefined} />{erroCampo('nome')}</div>
          <div className="campo"><label htmlFor="sim-cidade">Em qual cidade você quer comprar?</label>
            <select id="sim-cidade" value={f.cidade} onChange={set('cidade')} aria-invalid={!!campos.cidade} aria-describedby={campos.cidade ? 'erro-cidade' : undefined}>
              <option value="">Selecione</option>
              {cidades.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value="outra">Outra cidade</option>
            </select>{erroCampo('cidade')}</div>
          {f.cidade === 'outra' && (
            <div className="duas">
              <div className="campo"><label htmlFor="sim-outra">Qual cidade?</label><input id="sim-outra" maxLength={60} value={f.outraNome} onChange={set('outraNome')} /></div>
              <div className="campo"><label htmlFor="sim-uf">UF</label><input id="sim-uf" maxLength={2} value={f.outraUf} onChange={set('outraUf')} aria-describedby={campos.outraUf ? 'erro-outraUf' : undefined} />{erroCampo('outraUf')}</div>
            </div>
          )}
          <button className="btn btn-escuro sim-cta" type="submit">Continuar</button>
          <button type="button" className="sim-voltar" onClick={() => ir(1)}>Voltar</button>
        </form>
      )}

      {etapa === 3 && (
        <form className="sim-passo" noValidate onSubmit={(e) => { e.preventDefault(); preparar('valor'); }}>
          {progresso}
          <h1 ref={titulo} tabIndex={-1}>{f.nome.trim()}, vamos planejar sua conquista?</h1>
          <p className="sim-sub">Se você já reservou um valor para a compra, a simulação fica mais próxima da sua realidade. Esse campo é opcional.</p>
          <div className="campo"><label htmlFor="sim-entrada">Valor disponível para entrada (R$)</label>
            <input id="sim-entrada" inputMode="decimal" autoComplete="off" placeholder="Ex.: 50.000" value={f.entrada} onChange={(e) => { set('entrada')(e); setF((x) => ({ ...x, entradaModo: 'valor' })); }} aria-invalid={!!campos.entrada} aria-describedby={campos.entrada ? 'erro-entrada' : 'sim-entrada-ver'} />
            <span id="sim-entrada-ver" className="sim-mini">{entradaValor > 0 && f.entradaModo === 'valor' ? `Entendi: ${brlCentavos(entradaValor)}` : ''}</span>{erroCampo('entrada')}</div>
          <fieldset className="sim-atalhos"><legend>Ou escolha um valor próximo</legend>
            {[20000, 50000, 100000, 200000, 500000, 1000000].map((v) => <button type="button" key={v} className={f.entradaModo === 'valor' && entradaValor === v ? 'on' : ''} onClick={() => setF((x) => ({ ...x, entrada: v.toLocaleString('pt-BR'), entradaModo: 'valor' }))}>{brl(v)}</button>)}
          </fieldset>
          <p className="sim-nota">FGTS, veículo ou outro imóvel também podem ajudar na compra, mas eu confirmo isso com você depois. Não some esses valores aqui.</p>
          {msgErro}
          <button className="btn btn-escuro sim-cta" type="submit" disabled={ocupado || (f.entrada !== '' && !(entradaValor >= 0))}>Preparar minhas possibilidades</button>
          <button type="button" className="btn btn-borda sim-cta" disabled={ocupado} onClick={() => preparar('zero')}>Ainda não tenho entrada disponível</button>
          <button type="button" className="btn btn-borda sim-cta" disabled={ocupado} onClick={() => preparar('indefinida')}>Ainda não defini esse valor</button>
          <button type="button" className="sim-voltar" onClick={() => ir(2)}>Voltar</button>
        </form>
      )}

      {etapa === 9 && (
        <div className="sim-passo" aria-busy="true">
          <h1 ref={titulo} tabIndex={-1}>Estou preparando suas possibilidades</h1>
          <p className="sim-sub" role="status">Consultando as condições de financiamento e os imóveis disponíveis…</p>
          <div className="sim-carregando" aria-hidden="true"><i /><i /><i /></div>
        </div>
      )}

      {etapa === 4 && (
        <form className="sim-passo" onSubmit={revelar} noValidate>
          {progresso}
          <h1 ref={titulo} tabIndex={-1}>{previa?.tem ? 'Encontramos oportunidades que combinam com seu perfil!' : 'Preparamos os próximos passos para sua conquista'}</h1>
          <p className="sim-sub">Falta um passo para ver seu potencial de compra{previa?.tem ? ' e os imóveis selecionados' : ''}.</p>
          <div className="campo"><label htmlFor="sim-tel">Seu WhatsApp</label>
            <input id="sim-tel" type="tel" inputMode="tel" autoComplete="tel" placeholder="(47) 99999-9999" value={f.telefone}
              onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, telefone: v.startsWith('+') ? v : new AsYouType('BR').input(v) })); setCampos((c) => ({ ...c, telefone: '' })); }}
              aria-invalid={!!campos.telefone} aria-describedby={campos.telefone ? 'erro-telefone' : 'sim-tel-ver'} required />
            <span id="sim-tel-ver" className="sim-mini" aria-live="polite">{f.telefone ? (fone ? 'Formato válido.' : 'Informe DDD e número. De outro país, comece com + e o código.') : ''}</span>{erroCampo('telefone')}</div>
          <div className="campo"><label htmlFor="sim-email">Seu e-mail (opcional)</label>
            <input id="sim-email" type="email" autoComplete="email" maxLength={254} placeholder="nome@email.com" value={f.email} onChange={set('email')} aria-invalid={!!campos.email} aria-describedby={campos.email ? 'erro-email' : 'sim-email-ver'} />
            <span id="sim-email-ver" className="sim-mini" aria-live="polite">{sugestaoEmail ? <>Você quis dizer <button type="button" className="sim-link-btn" onClick={() => setF((x) => ({ ...x, email: sugestaoEmail }))}>{sugestaoEmail}</button>?</> : !emailOk ? 'Confira o e-mail.' : ''}</span>{erroCampo('email')}</div>
          <div className="sim-hp" aria-hidden="true"><label htmlFor="sim-site">Não preencha</label><input id="sim-site" tabIndex={-1} autoComplete="off" value={f.site} onChange={set('site')} /></div>
          <p className="sim-privacidade">Uso seu nome, WhatsApp, e-mail e os valores informados para registrar esta simulação no meu atendimento e te mostrar o resultado. Eu, Anderson Costa ({SITE.creci}), sou o responsável por esses dados. Não consulto CPF, não envio mensagem automática sem a sua autorização e você pode pedir a exclusão quando quiser. Veja a <a href="/politica-de-privacidade/" target="_blank" rel="noopener">política de privacidade</a>.</p>
          {msgErro}
          <button className="btn btn-escuro sim-cta" type="submit" disabled={ocupado}>{ocupado ? 'Calculando…' : 'Descobrir meu potencial de compra'}</button>
          {erro && <a className="sim-link" href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent('Olá, Anderson! Tentei usar o simulador do site e quero conversar.')}`} target="_blank" rel="noopener">Prefiro falar direto pelo WhatsApp</a>}
          <button type="button" className="sim-voltar" onClick={() => ir(3)}>Voltar</button>
        </form>
      )}

      {etapa === 5 && res && <Resultado res={res} nome={f.nome.trim()} titulo={titulo} consent={consent} mudarConsentimento={mudarConsentimento} gostei={gostei} marcarInteresse={marcarInteresse} falarComigo={falarComigo} contato={contato}
        ajustar={() => { setRes(null); setConsent({ atendimento: { valor: false, estado: '' }, publicidade: { valor: false, estado: '' } }); setGostei({}); setContato(''); ir(1); }} />}
    </div>
  );
}

function CardImovel({ i, gostei, marcarInteresse }) {
  const url = seguro(i.url, HOSTS_SITE), foto = seguro(i.foto, HOSTS_FOTO);
  const papel = i.papel === 'folga' ? 'Com mais folga na parcela' : i.papel === 'orcamento' ? 'Aproveitando melhor seu orçamento' : 'O imóvel que você viu';
  return (
    <article className="sim-imovel">
      {foto ? <img src={foto} alt={`Foto do imóvel ${i.codigo}`} loading="lazy" /> : <div className="sim-sem-foto" aria-hidden="true">Sem foto</div>}
      <div className="sim-imovel-corpo">
        <span className="sim-tag">{papel}</span>
        <h3>{i.titulo}</h3>
        <p className="sim-mini">{[i.tipo, i.bairro, i.cidade, i.codigo].filter(Boolean).join(' · ')}</p>
        <p className="sim-preco">{brl(i.preco)}</p>
        {i.calculado === false ? <p className="sim-nota">{i.status}</p> : (
          <dl className="sim-numeros">
            <div><dt>Entrada estimada</dt><dd>{brl(i.entrada)}</dd></div>
            <div><dt>Parcela estimada</dt><dd>{brl(i.parcela)}</dd></div>
            {i.papel === 'origem' && i.complemento > 0 && <div><dt>Valor a complementar</dt><dd>{brl(i.complemento)}</dd></div>}
          </dl>
        )}
        {i.papel === 'origem' && i.calculado !== false && <p className="sim-nota">{i.compativel ? 'Cabe na simulação, sujeito à confirmação do banco.' : 'Com os dados de hoje, este imóvel pede um valor a mais. Podemos avaliar entrada, renda de mais uma pessoa ou outras opções parecidas.'}</p>}
        {i.financiamento_a_confirmar && <p className="sim-mini">Aceitação de financiamento a confirmar com o proprietário.</p>}
        <div className="sim-acoes">
          {url && <a className="btn btn-borda" href={url} target="_blank" rel="noopener">Conhecer este imóvel</a>}
          <button type="button" className="btn btn-borda" aria-pressed={gostei[i.codigo] === 'ok'} disabled={gostei[i.codigo] === 'salvando' || gostei[i.codigo] === 'ok'} onClick={() => marcarInteresse(i.codigo)}>
            {gostei[i.codigo] === 'ok' ? 'Anotei seu interesse' : gostei[i.codigo] === 'erro' ? 'Tentar de novo' : 'Gostei deste imóvel'}
          </button>
        </div>
      </div>
    </article>
  );
}

function Resultado({ res, nome, titulo, consent, mudarConsentimento, gostei, marcarInteresse, falarComigo, contato, ajustar }) {
  const temPotencial = res.potencial > 0;
  const cidade = res.municipio ? `${res.municipio.nome}/${res.municipio.uf}` : res.cidade_informada;
  const estadoTxt = (e) => (e === 'salvando' ? 'Salvando…' : e === 'salvo' ? 'Escolha salva.' : e === 'erro' ? 'Não consegui salvar. Toque de novo para tentar.' : '');
  return (
    <div className="sim-passo sim-resultado">
      <h1 ref={titulo} tabIndex={-1}>{nome}, sua simulação está pronta</h1>
      {temPotencial ? (
        <>
          <div className="sim-destaque">
            <small>Seu potencial de compra estimado{cidade ? ` em ${cidade}` : ''}</small>
            <strong>{brl(res.potencial)}</strong>
            <dl className="sim-numeros">
              <div><dt>Valor estimado da parcela</dt><dd>{brl(res.parcela)}</dd></div>
              <div><dt>{res.entrada_conhecida ? 'Entrada considerada' : 'Entrada de planejamento (20%)'}</dt><dd>{brl(res.entrada)}</dd></div>
            </dl>
          </div>
          {res.potencial_imovel_novo && <p className="sim-nota">Em imóvel novo, as regras permitem chegar a cerca de {brl(res.potencial_imovel_novo)}. Mostrei o valor menor porque ainda não sabemos se o imóvel será novo ou usado.</p>}
          {res.acima_sfh && <p className="sim-nota">Para imóveis acima do limite do Sistema Financeiro da Habitação, as condições são negociadas banco a banco. Também atendo compras à vista e permutas.</p>}
          <details className="sim-premissas"><summary>Como calculei</summary><ul>{res.premissas.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="sim-mini">Estimativa de planejamento, não é aprovação de crédito. Parâmetros de {String(res.config_gerada_em || '').slice(0, 10).split('-').reverse().join('/')}.</p></details>
        </>
      ) : (
        <div className="sim-destaque sim-destaque-claro">
          <p><strong>Ainda não dá para calcular uma compra financiada com os dados de hoje, e tudo bem.</strong></p>
          <p>{res.entrada_conhecida && res.entrada_declarada === 0 ? 'Sem um valor de entrada, os bancos não financiam 100% do imóvel. Mas existem caminhos: FGTS, subsídio do Minha Casa, Minha Vida para quem tem direito, composição de renda e um plano para juntar a entrada.' : 'Podemos avaliar juntos composição de renda, FGTS e outras alternativas.'} Eu te mostro o que vale para o seu caso, sem promessa de aprovação.</p>
        </div>
      )}

      {res.imovel_origem && <><h2>O imóvel que você viu</h2><CardImovel i={res.imovel_origem} gostei={gostei} marcarInteresse={marcarInteresse} /></>}
      {temPotencial && (
        <>
          <h2>Oportunidades selecionadas</h2>
          {res.imoveis.length ? <div className="sim-grade">{res.imoveis.map((i) => <CardImovel key={i.codigo} i={i} gostei={gostei} marcarInteresse={marcarInteresse} />)}</div>
            : <p className="sim-nota">{res.catalogo?.indisponivel ? 'O catálogo não respondeu agora. Posso te enviar as opções pelo WhatsApp.' : `Não encontrei imóveis confirmados dentro deste cenário${res.municipio ? ` em ${res.municipio.nome}` : ''} entre os anúncios consultados. Posso buscar alternativas com você.`}</p>}
        </>
      )}

      <h2>Vamos conversar?</h2>
      <p>Eu mesmo te atendo, sem robô. Te explico a simulação, confirmo FGTS, idade e condições com os bancos e te ajudo a escolher.</p>
      <button type="button" className="btn btn-whats sim-cta" onClick={falarComigo} disabled={contato === 'abrindo'}>Falar com Anderson no WhatsApp</button>
      <p className="sim-mini" aria-live="polite">{contato === 'erro' ? <>Não consegui abrir agora. <a href={`https://wa.me/${SITE.whatsapp}`} target="_blank" rel="noopener">Abrir o WhatsApp direto</a>.</> : contato === 'ok' ? 'O WhatsApp foi aberto em outra aba. É só enviar a mensagem.' : ''}</p>

      <fieldset className="sim-consent"><legend>Suas escolhas (opcionais)</legend>
        <label><input type="checkbox" checked={consent.atendimento.valor} disabled={consent.atendimento.estado === 'salvando'} onChange={(e) => mudarConsentimento('atendimento', e.target.checked)} /> Quero receber orientações e oportunidades relacionadas à minha simulação pelo WhatsApp.</label>
        <span className="sim-mini" aria-live="polite">{estadoTxt(consent.atendimento.estado)}</span>
        <label><input type="checkbox" checked={consent.publicidade.valor} disabled={consent.publicidade.estado === 'salvando'} onChange={(e) => mudarConsentimento('publicidade', e.target.checked)} /> Autorizo o uso dos meus dados de contato para publicidade personalizada, conforme a política de privacidade.</label>
        <span className="sim-mini" aria-live="polite">{estadoTxt(consent.publicidade.estado)}</span>
        <p className="sim-mini">Seu resultado não depende dessas escolhas. Você pode desmarcar quando quiser.</p>
      </fieldset>
      <button type="button" className="sim-voltar" onClick={ajustar}>Ajustar minha simulação</button>
    </div>
  );
}
