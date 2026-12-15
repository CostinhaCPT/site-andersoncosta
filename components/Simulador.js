'use client';
// Simulador de compra (Crédito Expresso Online): jornada fechada em etapas, versão 2 do layout.
// Os números exibidos são os calculados pelo servidor (função "simulador"), com o mesmo motor do PRO.
// Nada de dado pessoal em URL, localStorage, cookie ou analytics: o estado fica só na memória da página.
// Prefixo de classes "cx-" (o site já usa ".sim" na calculadora da página do imóvel).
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
// Pop-up de saída: variante C (aviso de imóvel novo) só liga quando houver a rotina de avisos no CRM
const VARIANTE_C = false;

const brl = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) : '');
const brlCentavos = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: n % 1 ? 2 : 0 }) : '');
const pct = (q) => `${Math.round(q * 100)}%`;
function seguro(url, hosts) {
  try { const u = new URL(url); return u.protocol === 'https:' && hosts.includes(u.hostname) && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}

/**
 * Lê valor em reais digitado no padrão brasileiro sem confundir milhar com decimal.
 * "8.500" = 8500; "8500,50" = 8500.5; "1.234.567,8" = 1234567.8; "8500.5" = 8500.5.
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
// Formata enquanto digita: só milhares, preservando a vírgula dos centavos
function mascararReais(v) {
  const limpo = String(v).replace(/[^\d,]/g, '');
  const [int, ...dec] = limpo.split(',');
  const i = int.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return dec.length ? `${i},${dec.join('').slice(0, 2)}` : i;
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

const Seta = () => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Check = () => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Xis = () => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>;
const Whats = () => <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z" /></svg>;

export default function Simulador() {
  const [etapa, setEtapa] = useState(0);
  const [f, setF] = useState({ renda: '', nome: '', cidade: '', outraNome: '', outraUf: 'SC', entrada: '', entradaModo: '', temImovel: '', valorImovel: '', usoImovel: '', telefone: '', email: '', site: '' });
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
  const [saida, setSaida] = useState(null);
  const [linkA, setLinkA] = useState(null); // link da análise esperando os 4 dígitos do WhatsApp // pop-up de saída: 'A' (antes do resultado), 'B' ou 'C' (depois)
  const saidaRef = useRef({ mostrado: false, inicio: 0 });
  const idem = useRef(null);
  const titulo = useRef(null);
  const topo = useRef(null);
  const iniciou = useRef(false);

  useEffect(() => {
    evento('simulator_view');
    filtros().then((d) => { if (d?.cidades?.length) setCidades([...new Set([...CIDADES_PADRAO, ...d.cidades.filter((c) => c.estado === 'SC').map((c) => c.nome)])]); }).catch(() => {});
    // Contexto explícito: código público do imóvel (?imovel=AC-0013) ou cidade da campanha (?cidade=slug)
    try {
      const q = new URLSearchParams(location.search);
      const cod = (q.get('imovel') || '').toUpperCase();
      if (/^[A-Z]{2,4}-\d{1,6}$/.test(cod)) {
        getJson(`${IMO}/v1/imoveis/${encodeURIComponent(cod)}`).then((r) => {
          const p = r?.dados;
          if (p && p.status === 'disponivel') { setOrigemImovel({ codigo: p.codigo, titulo: p.titulo, cidade: p.cidade, preco: p.valores?.venda, foto: p.imagem_principal?.url_leve }); setF((x) => (x.cidade ? x : { ...x, cidade: p.cidade })); }
        }).catch(() => {});
      }
      // Link único da análise (?a=código): o layout já tirou o código do endereço e guardou na sessão
      let a = q.get('a') || '';
      try { a = a || sessionStorage.getItem('ac_sim_a') || ''; sessionStorage.removeItem('ac_sim_a'); } catch {}
      // A análise só abre com os 4 últimos dígitos do WhatsApp informado na simulação
      if (/^[A-Za-z0-9_-]{20,64}$/.test(a)) { iniciou.current = true; setLinkA({ a, estado: 'digitos', erro: '' }); }
      const cs = q.get('cidade');
      if (cs && /^[a-z-]{3,40}$/.test(cs)) filtros().then((d) => { const c = d?.cidades?.find((x) => x.slug === cs); if (c) setF((x) => (x.cidade ? x : { ...x, cidade: c.nome })); }).catch(() => {});
    } catch {}
  }, []);
  useEffect(() => {
    if (!iniciou.current) return;
    titulo.current?.focus({ preventScroll: true });
    const y = (topo.current?.getBoundingClientRect().top ?? 0) + window.scrollY - 90;
    if (window.scrollY > y || etapa === 5) window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
  }, [etapa]);

  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setCampos((c) => ({ ...c, [k]: '' })); setErro(''); };
  const setReais = (k) => (e) => { const v = mascararReais(e.target.value); setF((x) => ({ ...x, [k]: v })); setCampos((c) => ({ ...c, [k]: '' })); setErro(''); };
  const renda = lerReais(f.renda);
  const entradaValor = lerReais(f.entrada);
  const cidadeEscolhida = f.cidade === 'outra' ? { nome: f.outraNome.trim(), uf: f.outraUf.trim().toUpperCase() } : f.cidade ? { nome: f.cidade, uf: 'SC' } : null;
  const fone = useMemo(() => { const p = parsePhoneNumberFromString(f.telefone || '', 'BR'); return p && p.isValid() ? p : null; }, [f.telefone]);
  const emailOk = !f.email.trim() || /^[^\s@]{1,64}@([a-z0-9-]+\.)+[a-z]{2,}$/i.test(f.email.trim());
  const sugestaoEmail = useMemo(() => {
    const [a, d] = f.email.trim().toLowerCase().split('@');
    const t = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'outlok.com': 'outlook.com', 'yahoo.con': 'yahoo.com' };
    return a && t[d] ? `${a}@${t[d]}` : '';
  }, [f.email]);
  // Estado dos campos enquanto digita: X vermelho com o motivo, ou check verde
  const telInfo = useMemo(() => {
    const v = f.telefone.trim();
    if (!v) return { estado: '', msg: '' };
    if (fone) return { estado: 'ok', msg: 'Número válido.' };
    const d = v.replace(/\D/g, '');
    if (v.startsWith('+')) return { estado: 'erro', msg: 'Confira o código do país e o número.' };
    if (d.length < 10) { const n = 11 - d.length; return { estado: 'erro', msg: `${n === 1 ? 'Falta 1 dígito' : `Faltam ${n} dígitos`}. Exemplo: (47) 99999-9999` }; }
    if (d.length === 10) return { estado: 'erro', msg: 'Esse parece um número fixo. Use um celular com WhatsApp, com o 9 na frente.' };
    if (d.length > 11) return { estado: 'erro', msg: 'Tem dígitos a mais. Confira o DDD e o número.' };
    return { estado: 'erro', msg: 'Confira o DDD e o número do celular.' };
  }, [f.telefone, fone]);
  const emailInfo = useMemo(() => {
    const v = f.email.trim();
    if (!v) return { estado: '', msg: '' };
    if (/\s/.test(v)) return { estado: 'erro', msg: 'Tire os espaços do e-mail.' };
    if (sugestaoEmail) return { estado: 'erro', msg: '' };
    if (emailOk) return { estado: 'ok', msg: 'E-mail válido.' };
    const partes = v.split('@');
    if (partes.length === 1) return { estado: 'erro', msg: 'Falta o @. Exemplo: nome@gmail.com' };
    if (partes.length > 2) return { estado: 'erro', msg: 'Use só um @.' };
    if (!partes[0]) return { estado: 'erro', msg: 'Falta o seu nome antes do @.' };
    if (!partes[1]) return { estado: 'erro', msg: 'Complete depois do @. Exemplo: @gmail.com' };
    if (!partes[1].includes('.')) return { estado: 'erro', msg: 'Falta o final do e-mail, como .com ou .com.br' };
    return { estado: 'erro', msg: 'Confira o e-mail. Exemplo: nome@gmail.com' };
  }, [f.email, emailOk, sugestaoEmail]);

  const ir = (n) => { if (n > etapa && etapa >= 1 && etapa <= TOTAL) evento('simulation_step_completed', { etapa }); setErro(''); setEtapa(n); };
  const comecar = () => { if (!iniciou.current) { iniciou.current = true; evento('simulation_started'); } ir(1); };

  // Etapa 3 -> prévia local (mesmo motor) só para a frase de transição; os números mostrados vêm do servidor
  async function preparar(modo) {
    const ent = modo === 'zero' ? 0 : modo === 'indefinida' ? null : entradaValor;
    if (!modo) { setCampos({ entrada: 'Escolha uma das opções.' }); return; }
    if (modo === 'valor' && !(ent > 0)) { setCampos({ entrada: 'Informe o valor. Exemplo: 50.000' }); return; }
    setEntradaFinal(ent);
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
      const r = M.simularPublico(cfg, { renda, entrada: ent }, mun);
      let tem = false;
      if (r.potencial > 0 && mun) {
        const fs = await filtros().catch(() => null);
        const c = fs?.cidades?.find((x) => M.normalizar(x.nome) === M.normalizar(mun.nome));
        if (c) {
          const qs = new URLSearchParams({ cidade: c.slug, finalidade: 'venda', disponibilidade: 'disponivel', preco_max: String(M.faixaCuradoria(r.potencial).teto), ordenar: 'preco_desc', por_pagina: '50', pagina: '1' });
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
    if (!fone) { setCampos({ telefone: telInfo.msg || 'Informe um celular com DDD. Exemplo: (47) 99999-9999' }); document.getElementById('cx-tel')?.focus(); return; }
    if (!emailOk || sugestaoEmail) { setCampos({ email: emailInfo.msg || (sugestaoEmail ? `Confira o e-mail. Você quis dizer ${sugestaoEmail}?` : 'Confira o e-mail ou deixe em branco.') }); document.getElementById('cx-email')?.focus(); return; }
    setOcupado(true); setErro('');
    try {
      const o = origem(); // só UTMs da campanha, sem dado pessoal
      const r = await chamar({
        acao: 'registrar', idem: idem.current, nome: f.nome.trim(), telefone: fone.number, email: f.email.trim(), renda, entrada: entradaFinal, tem_imovel: f.temImovel || null,
        valor_imovel: f.temImovel === 'sim' ? (lerReais(f.valorImovel) || null) : null, uso_imovel: f.temImovel === 'sim' ? (f.usoImovel || null) : null,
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
    try { await chamar({ acao: 'consentimento', id: res.id, chave: res.chave, finalidade, status }); setConsent((c) => ({ ...c, [finalidade]: { valor, estado: 'salvo' } })); }
    catch { setConsent((c) => ({ ...c, [finalidade]: { valor: anterior.valor, estado: 'erro' } })); }
  }
  async function marcarInteresse(codigo) {
    setGostei((g) => ({ ...g, [codigo]: 'salvando' }));
    try { await chamar({ acao: 'interesse', id: res.id, chave: res.chave, codigo }); setGostei((g) => ({ ...g, [codigo]: 'ok' })); evento('property_interest', { imovel: codigo }); }
    catch { setGostei((g) => ({ ...g, [codigo]: 'erro' })); }
  }
  async function falarComigo() {
    setContato('abrindo');
    const aba = window.open('', '_blank'); // aberta antes da chamada para o navegador não bloquear
    try {
      const r = await chamar({ acao: 'atendimento', id: res.id, chave: res.chave });
      const url = `https://wa.me/${r.whatsapp}?text=${encodeURIComponent(`Olá, Anderson! Fiz a simulação de compra no site e quero conversar.\nCódigo: ${r.codigo}`)}`;
      if (aba) aba.location.href = url; else window.location.href = url;
      evento('whatsapp_click', { local: 'simulador' });
      setContato('ok');
    } catch { aba?.close(); setContato('erro'); }
  }
  const ajustar = () => { setRes(null); setConsent({ atendimento: { valor: false, estado: '' }, publicidade: { valor: false, estado: '' } }); setGostei({}); setContato(''); ir(1); };

  // Pop-up de saída: uma vez por sessão, nunca antes de 20 segundos, sem cobrir a tela inteira
  useEffect(() => {
    saidaRef.current.inicio = Date.now();
    try { if (sessionStorage.getItem('cx_saida')) saidaRef.current.mostrado = true; } catch {}
  }, []);
  useEffect(() => {
    const variante = () => {
      if (saidaRef.current.mostrado || Date.now() - saidaRef.current.inicio < 20000) return null;
      if (etapa >= 1 && etapa <= 4) return 'A';
      if (etapa !== 5 || !res || contato === 'ok' || contato === 'abrindo') return null;
      if (!VARIANTE_C || consent.atendimento.valor || !(res.potencial > 0)) return 'B';
      let v = '';
      try { v = sessionStorage.getItem('cx_saida_var') || ''; if (!v) { v = Math.random() < 0.5 ? 'B' : 'C'; sessionStorage.setItem('cx_saida_var', v); } } catch { v = 'B'; }
      return v;
    };
    const abrir = (gatilho) => {
      const v = variante();
      if (!v) return;
      saidaRef.current.mostrado = true;
      try { sessionStorage.setItem('cx_saida', '1'); } catch {}
      setSaida(v);
      evento('exit_popup', { variante: v, acao: 'exibido', gatilho });
    };
    const fora = (e) => { if (!e.relatedTarget && e.clientY <= 0) abrir('mouse'); };
    let ultimoY = window.scrollY, ultimoT = performance.now(), parado;
    const reiniciar = () => { clearTimeout(parado); parado = setTimeout(() => abrir('parado'), 45000); };
    const rolar = () => {
      const y = window.scrollY, t = performance.now();
      if ((ultimoY - y) / Math.max(1, t - ultimoT) > 2.5 && y > 300) abrir('rolagem');
      ultimoY = y; ultimoT = t; reiniciar();
    };
    const toque = window.matchMedia?.('(pointer: coarse)').matches;
    if (toque) { window.addEventListener('scroll', rolar, { passive: true }); window.addEventListener('touchstart', reiniciar, { passive: true }); reiniciar(); }
    else document.addEventListener('mouseout', fora);
    return () => { document.removeEventListener('mouseout', fora); window.removeEventListener('scroll', rolar); window.removeEventListener('touchstart', reiniciar); clearTimeout(parado); };
  }, [etapa, res, contato, consent.atendimento.valor]);
  const fecharSaida = (acao) => { evento('exit_popup', { variante: saida, acao }); setSaida(null); };
  const popup = saida ? (
    <SaidaPopup v={saida} etapa={etapa} res={res} consent={consent}
      fechar={fecharSaida}
      continuar={() => { fecharSaida('continuar'); titulo.current?.focus(); }}
      falarComigo={() => { fecharSaida('whatsapp'); falarComigo(); }}
      avisar={() => { evento('exit_popup', { variante: saida, acao: 'avisar' }); mudarConsentimento('atendimento', true); }} />
  ) : null;

  const erroCampo = (k) => (campos[k] ? <p className="cx-erro-campo" id={`erro-${k}`}>{campos[k]}</p> : null);
  const msgErro = erro ? <p className="cx-erro" role="alert">{erro}</p> : null;
  const cabecalho = (voltar) => (
    <div className="cx-card-topo">
      {voltar !== undefined ? <button type="button" className="cx-voltar" onClick={() => ir(voltar)} aria-label="Voltar para a etapa anterior"><Seta /></button> : <span />}
      <span className="cx-etapa">Etapa {Math.min(etapa, TOTAL)} de {TOTAL}</span>
      <div className="cx-barra" aria-hidden="true"><i style={{ width: `${(Math.min(etapa, TOTAL) / TOTAL) * 100}%` }} /></div>
    </div>
  );

  // ---------- resultado: página inteira ----------
  async function abrirLink(e) {
    e?.preventDefault();
    const d = String(linkA?.d || '').replace(/\D/g, '');
    if (d.length !== 4) { setLinkA((x) => ({ ...x, erro: 'Digite os 4 últimos números do seu WhatsApp.' })); return; }
    setLinkA((x) => ({ ...x, estado: 'abrindo', erro: '' }));
    try {
      const r = await chamar({ acao: 'ver', a: linkA.a, d });
      setRes(r); setEtapa(5); setLinkA(null); evento('simulation_link_open');
    } catch (err) {
      const fim = err.status === 423 || err.status === 404;
      setLinkA((x) => ({ ...x, estado: fim ? 'fim' : 'digitos', erro: err.message, d: '' }));
    }
  }
  if (linkA && !res) {
    return (
      <div className="cx" ref={topo}>
        <form className="cx-link-confirma" onSubmit={abrirLink}>
          <span className="eyebrow">Sua análise de potencial de compra</span>
          <h1 className="cx-h1" ref={titulo} tabIndex={-1}>Confirme que é você</h1>
          {linkA.estado !== 'fim' ? (
            <>
              <p className="cx-lead">Para proteger os seus dados, digite os 4 últimos números do WhatsApp que você informou na simulação.</p>
              <input className="cx-digitos" inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]*" aria-label="4 últimos números do WhatsApp"
                value={linkA.d || ''} onChange={(e) => setLinkA((x) => ({ ...x, d: e.target.value.replace(/\D/g, '').slice(0, 4), erro: '' }))} autoFocus />
              {linkA.erro && <p className="cx-erro-campo" role="alert">{linkA.erro}</p>}
              <button className="cx-btn" disabled={linkA.estado === 'abrindo'}>{linkA.estado === 'abrindo' ? 'Abrindo…' : 'Ver minha análise'}</button>
            </>
          ) : <p className="cx-erro-campo" role="alert">{linkA.erro}</p>}
          <a className="cx-link" href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent('Olá, Anderson! Quero ver a minha análise de potencial de compra.')}`} target="_blank" rel="noopener">Falar com o Anderson no WhatsApp</a>
          <button type="button" className="cx-link-btn" onClick={() => { setLinkA(null); setEtapa(0); }}>Fazer uma nova simulação</button>
        </form>
      </div>
    );
  }

  if (etapa === 5 && res) {
    return (
      <div className="cx" ref={topo}>
        <Resultado res={res} nome={res.nome || f.nome.trim()} renda={res.renda || renda} titulo={titulo} consent={consent} mudarConsentimento={mudarConsentimento} gostei={gostei} marcarInteresse={marcarInteresse} falarComigo={falarComigo} contato={contato} ajustar={ajustar} />
        {popup}
      </div>
    );
  }

  return (
    <div className={`cx cx-grade${etapa > 0 ? ' cx-em-andamento' : ''}`} ref={topo}>
      <div className="cx-intro">
        <span className="eyebrow">Simulador de compra · {SITE.creci}</span>
        <h1 className="cx-h1">Simulador de financiamento imobiliário</h1>
        <p className="cx-lead">Seu próximo imóvel começa com uma possibilidade. Descubra quanto você pode investir, quanto vai de entrada e quanto fica a parcela, e veja imóveis reais que cabem no seu plano.</p>
        <ul className="cx-beneficios">
          <li><Check /> Gratuito, sem compromisso e sem consulta ao CPF</li>
          <li><Check /> Minha Casa, Minha Vida e financiamento dos bancos comparados</li>
          <li><Check /> Imóveis disponíveis no catálogo, calculados um a um</li>
        </ul>
        {origemImovel && (
          <div className="cx-origem">
            {seguro(origemImovel.foto, HOSTS_FOTO) && <img src={seguro(origemImovel.foto, HOSTS_FOTO)} alt="" />}
            <div><small>Você veio do imóvel {origemImovel.codigo}</small><b>{origemImovel.titulo}</b>{origemImovel.preco ? <span>{brl(origemImovel.preco)}</span> : null}</div>
          </div>
        )}
      </div>

      <div className="cx-card">
        {etapa === 0 && (
          <div className="cx-passo">
            <h2 className="cx-titulo" ref={titulo} tabIndex={-1}>Simule em menos de 1 minuto</h2>
            <ol className="cx-roteiro">
              <li><span>1</span>Sua renda</li>
              <li><span>2</span>Seu nome e a cidade</li>
              <li><span>3</span>Quanto tem de entrada</li>
              <li><span>4</span>Seu potencial de compra e os imóveis</li>
            </ol>
            <button className="cx-btn" onClick={comecar}>Descobrir minhas possibilidades</button>
            <a className="cx-link" href="/imoveis/">Prefiro ver os imóveis ou vou comprar à vista</a>
          </div>
        )}

        {etapa === 1 && (
          <form className="cx-passo" noValidate onSubmit={(e) => { e.preventDefault(); if (renda > 0 && renda < 1e8) ir(2); else setCampos({ renda: 'Informe um valor maior que zero. Exemplo: 8.500' }); }}>
            {cabecalho(0)}
            <h2 className="cx-titulo" ref={titulo} tabIndex={-1}>Qual é a renda mensal de quem vai comprar?</h2>
            <p className="cx-ajuda">Some a renda bruta (antes dos descontos) de todas as pessoas que vão participar da compra.</p>
            <label className="cx-label" htmlFor="cx-renda">Renda mensal bruta</label>
            <div className={`cx-moeda${campos.renda ? ' cx-invalido' : ''}`}>
              <span aria-hidden="true">R$</span>
              <input id="cx-renda" inputMode="decimal" autoComplete="off" placeholder="0" value={f.renda} onChange={setReais('renda')} aria-invalid={!!campos.renda} aria-describedby={campos.renda ? 'erro-renda' : undefined} />
            </div>
            {erroCampo('renda')}
            <div className="cx-chips" role="group" aria-label="Valores sugeridos">
              {[3000, 5000, 8000, 12000, 20000, 35000].map((v) => <button type="button" key={v} aria-pressed={renda === v} onClick={() => { setF((x) => ({ ...x, renda: v.toLocaleString('pt-BR') })); setCampos({}); }}>{brl(v)}</button>)}
            </div>
            <button className="cx-btn" type="submit">Continuar</button>
          </form>
        )}

        {etapa === 2 && (
          <form className="cx-passo" noValidate onSubmit={(e) => {
            e.preventDefault();
            const c = {};
            if (!/^[\p{L}][\p{L}' .-]{1,39}$/u.test(f.nome.trim())) c.nome = 'Informe seu primeiro nome.';
            if (!cidadeEscolhida?.nome || cidadeEscolhida.nome.length < 2) c.cidade = 'Escolha a cidade onde quer comprar.';
            if (f.cidade === 'outra' && !/^[A-Z]{2}$/.test(cidadeEscolhida?.uf || '')) c.outraUf = 'Informe a UF com duas letras.';
            if (Object.keys(c).length) { setCampos(c); return; }
            ir(3);
          }}>
            {cabecalho(1)}
            <h2 className="cx-titulo" ref={titulo} tabIndex={-1}>Como posso te chamar?</h2>
            <label className="cx-label" htmlFor="cx-nome">Primeiro nome</label>
            <input className="cx-input" id="cx-nome" autoComplete="given-name" maxLength={40} placeholder="Ex.: Mariana" value={f.nome} onChange={set('nome')} aria-invalid={!!campos.nome} aria-describedby={campos.nome ? 'erro-nome' : undefined} />
            {erroCampo('nome')}
            <label className="cx-label" htmlFor="cx-cidade">Em qual cidade você quer comprar?</label>
            <select className="cx-input" id="cx-cidade" value={f.cidade} onChange={set('cidade')} aria-invalid={!!campos.cidade} aria-describedby={campos.cidade ? 'erro-cidade' : undefined}>
              <option value="">Selecione a cidade</option>
              {cidades.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value="outra">Outra cidade</option>
            </select>
            {erroCampo('cidade')}
            {f.cidade === 'outra' && (
              <div className="cx-duas">
                <div><label className="cx-label" htmlFor="cx-outra">Cidade</label><input className="cx-input" id="cx-outra" maxLength={60} value={f.outraNome} onChange={set('outraNome')} /></div>
                <div><label className="cx-label" htmlFor="cx-uf">UF</label><input className="cx-input" id="cx-uf" maxLength={2} value={f.outraUf} onChange={set('outraUf')} aria-describedby={campos.outraUf ? 'erro-outraUf' : undefined} />{erroCampo('outraUf')}</div>
              </div>
            )}
            <button className="cx-btn" type="submit">Continuar</button>
          </form>
        )}

        {etapa === 3 && (
          <form className="cx-passo" noValidate onSubmit={(e) => { e.preventDefault(); preparar(f.entradaModo); }}>
            {cabecalho(2)}
            <h2 className="cx-titulo" ref={titulo} tabIndex={-1}>{f.nome.trim()}, quanto você tem para a entrada?</h2>
            <p className="cx-ajuda">A entrada costuma decidir o valor do imóvel tanto quanto a renda. Conte só o dinheiro disponível. Se tiver um imóvel para usar na compra, informe logo abaixo; FGTS e carro eu confirmo com você depois.</p>
            <fieldset className="cx-opcoes">
              <legend className="cx-sr">Situação da entrada</legend>
              <label className={f.entradaModo === 'valor' ? 'on' : ''}>
                <input type="radio" name="cx-modo" value="valor" checked={f.entradaModo === 'valor'} onChange={() => { setF((x) => ({ ...x, entradaModo: 'valor' })); setCampos({}); }} />
                <span><b>Tenho um valor guardado</b><small>Informe quanto</small></span>
              </label>
              {f.entradaModo === 'valor' && (
                <div className="cx-opcao-campo">
                  <div className={`cx-moeda${campos.entrada ? ' cx-invalido' : ''}`}>
                    <span aria-hidden="true">R$</span>
                    <input id="cx-entrada" aria-label="Valor disponível para entrada" inputMode="decimal" autoComplete="off" placeholder="0" value={f.entrada} onChange={setReais('entrada')} aria-invalid={!!campos.entrada} aria-describedby={campos.entrada ? 'erro-entrada' : undefined} autoFocus />
                  </div>
                  <div className="cx-chips" role="group" aria-label="Valores sugeridos">
                    {[20000, 50000, 100000, 200000].map((v) => <button type="button" key={v} aria-pressed={entradaValor === v} onClick={() => { setF((x) => ({ ...x, entrada: v.toLocaleString('pt-BR') })); setCampos({}); }}>{brl(v)}</button>)}
                  </div>
                </div>
              )}
              <label className={f.entradaModo === 'zero' ? 'on' : ''}>
                <input type="radio" name="cx-modo" value="zero" checked={f.entradaModo === 'zero'} onChange={() => { setF((x) => ({ ...x, entradaModo: 'zero' })); setCampos({}); }} />
                <span><b>Ainda não tenho entrada</b><small>Mostro os caminhos para chegar lá</small></span>
              </label>
              <label className={f.entradaModo === 'indefinida' ? 'on' : ''}>
                <input type="radio" name="cx-modo" value="indefinida" checked={f.entradaModo === 'indefinida'} onChange={() => { setF((x) => ({ ...x, entradaModo: 'indefinida' })); setCampos({}); }} />
                <span><b>Ainda não defini</b><small>Uso 20% como planejamento</small></span>
              </label>
            </fieldset>
            {erroCampo('entrada')}
            <fieldset className="cx-tem-imovel">
              <legend className="cx-label">Você tem um imóvel para dar na compra ou vender antes? <span className="cx-opcional">(opcional)</span></legend>
              <div className="cx-chips cx-chips-2" role="group">
                <button type="button" aria-pressed={f.temImovel === 'sim'} onClick={() => setF((x) => ({ ...x, temImovel: x.temImovel === 'sim' ? '' : 'sim' }))}>Sim, tenho</button>
                <button type="button" aria-pressed={f.temImovel === 'nao'} onClick={() => setF((x) => ({ ...x, temImovel: x.temImovel === 'nao' ? '' : 'nao' }))}>Não tenho</button>
              </div>
              {f.temImovel === 'sim' && (
                <div className="cx-imovel-troca">
                  <label className="cx-label" htmlFor="cx-valor-imovel">Quanto ele vale, mais ou menos? <span className="cx-opcional">(opcional)</span></label>
                  <div className="cx-moeda">
                    <span aria-hidden="true">R$</span>
                    <input id="cx-valor-imovel" inputMode="decimal" autoComplete="off" placeholder="0" value={f.valorImovel} onChange={setReais('valorImovel')} />
                  </div>
                  <p className="cx-label cx-label-menor" id="cx-uso-rotulo">Como você pensa em usar?</p>
                  <div className="cx-chips cx-chips-uso" role="group" aria-labelledby="cx-uso-rotulo">
                    {[['vender', 'Vender antes'], ['permuta', 'Dar na negociação'], ['nao_sei', 'Ainda não sei']].map(([k, t]) => <button type="button" key={k} aria-pressed={f.usoImovel === k} onClick={() => setF((x) => ({ ...x, usoImovel: x.usoImovel === k ? '' : k }))}>{t}</button>)}
                  </div>
                  <p className="cx-dica">Mostro à parte até onde você chega com ele. Não entra no valor principal porque depende de vender antes ou de o vendedor aceitar o imóvel na negociação.</p>
                </div>
              )}
            </fieldset>
            {msgErro}
            <button className="cx-btn" type="submit" disabled={ocupado}>Ver minhas possibilidades</button>
          </form>
        )}

        {etapa === 9 && (
          <div className="cx-passo cx-carregando-passo" aria-busy="true">
            <h2 className="cx-titulo" ref={titulo} tabIndex={-1}>Preparando suas possibilidades</h2>
            <p className="cx-ajuda" role="status">Consultando as regras do Minha Casa, Minha Vida, as taxas dos bancos e os imóveis disponíveis…</p>
            <div className="cx-carregando" aria-hidden="true"><i /><i /><i /></div>
          </div>
        )}

        {etapa === 4 && (
          <form className="cx-passo" onSubmit={revelar} noValidate>
            {cabecalho(3)}
            <h2 className="cx-titulo" ref={titulo} tabIndex={-1}>{previa?.tem ? 'Encontrei imóveis que combinam com você' : 'Sua simulação está pronta'}</h2>
            <ul className="cx-pronto" aria-label="O que já está pronto">
              <li><Check /> Potencial de compra calculado</li>
              <li><Check /> Entrada e parcela estimadas</li>
              <li><Check /> {previa?.tem ? 'Imóveis do catálogo selecionados' : 'Próximos passos para a sua compra'}</li>
            </ul>
            <p className="cx-ajuda">Para liberar o resultado, informe seu WhatsApp. É por ele que eu te atendo se você quiser conversar.</p>
            <label className="cx-label" htmlFor="cx-tel">WhatsApp</label>
            <div className={`cx-campo${campos.telefone || telInfo.estado === 'erro' ? ' cx-campo-erro' : telInfo.estado === 'ok' ? ' cx-campo-ok' : ''}`}>
              <input className={`cx-input${campos.telefone ? ' cx-invalido' : ''}`} id="cx-tel" type="tel" inputMode="tel" autoComplete="tel" placeholder="(47) 99999-9999" value={f.telefone} required
                onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, telefone: v.startsWith('+') ? v : new AsYouType('BR').input(v) })); setCampos((c) => ({ ...c, telefone: '' })); }}
                aria-invalid={!!campos.telefone || telInfo.estado === 'erro'} aria-describedby={campos.telefone ? 'erro-telefone' : 'cx-tel-ver'} />
              {(campos.telefone || telInfo.estado) && <span className="cx-status" aria-hidden="true">{telInfo.estado === 'ok' && !campos.telefone ? <Check /> : <Xis />}</span>}
            </div>
            {campos.telefone ? erroCampo('telefone') : <p id="cx-tel-ver" className={telInfo.estado === 'erro' ? 'cx-erro-campo' : 'cx-dica cx-dica-ok'} aria-live="polite">{telInfo.msg}</p>}
            <label className="cx-label" htmlFor="cx-email">E-mail <span className="cx-opcional">(opcional)</span></label>
            <div className={`cx-campo${campos.email || emailInfo.estado === 'erro' ? ' cx-campo-erro' : emailInfo.estado === 'ok' ? ' cx-campo-ok' : ''}`}>
              <input className={`cx-input${campos.email ? ' cx-invalido' : ''}`} id="cx-email" type="email" autoComplete="email" maxLength={254} placeholder="nome@gmail.com" value={f.email} onChange={set('email')} aria-invalid={!!campos.email || emailInfo.estado === 'erro'} aria-describedby={campos.email ? 'erro-email' : 'cx-email-ver'} />
              {(campos.email || emailInfo.estado) && <span className="cx-status" aria-hidden="true">{emailInfo.estado === 'ok' && !campos.email ? <Check /> : <Xis />}</span>}
            </div>
            {campos.email ? erroCampo('email') : <p id="cx-email-ver" className={emailInfo.estado === 'erro' ? 'cx-erro-campo' : 'cx-dica cx-dica-ok'} aria-live="polite">{sugestaoEmail ? <>Você quis dizer <button type="button" className="cx-link-btn" onClick={() => { setF((x) => ({ ...x, email: sugestaoEmail })); setCampos((c) => ({ ...c, email: '' })); }}>{sugestaoEmail}</button>?</> : emailInfo.msg}</p>}
            <div className="cx-hp" aria-hidden="true"><label htmlFor="cx-site">Não preencha</label><input id="cx-site" tabIndex={-1} autoComplete="off" value={f.site} onChange={set('site')} /></div>
            {msgErro}
            <button className="cx-btn" type="submit" disabled={ocupado}>{ocupado ? 'Calculando…' : 'Ver meu potencial de compra'}</button>
            {erro && <a className="cx-link" href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent('Olá, Anderson! Tentei usar o simulador do site e quero conversar.')}`} target="_blank" rel="noopener">Prefiro falar direto pelo WhatsApp</a>}
            <p className="cx-privacidade">Uso seu nome, WhatsApp, e-mail e os valores informados só para registrar esta simulação e te atender. Sou eu, Anderson Costa ({SITE.creci}), o responsável por esses dados. Não consulto CPF, não envio mensagem automática sem sua autorização e você pode pedir a exclusão quando quiser. <a href="/politica-de-privacidade/" target="_blank" rel="noopener">Política de privacidade</a>.</p>
          </form>
        )}
      </div>
      {popup}
    </div>
  );
}

// Pop-up de saída: convite, sem culpa e sem urgência falsa. Cartão no rodapé no celular (não cobre a tela toda).
function SaidaPopup({ v, etapa, res, consent, fechar, continuar, falarComigo, avisar }) {
  const btn = useRef(null);
  useEffect(() => {
    btn.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') fechar('fechado'); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);
  const agoraNao = <button type="button" className="cx-link-btn cx-saida-nao" onClick={() => fechar('agora_nao')}>Agora não</button>;
  let titulo, texto, acoes;
  if (v === 'A') {
    const pronto = etapa === 4;
    titulo = pronto ? 'Seu resultado já está pronto' : 'Falta pouco para ver o seu potencial';
    texto = pronto ? 'Falta só o seu WhatsApp para eu liberar. Ele serve para eu te atender se você quiser conversar. Não envio mensagem automática sem sua autorização.'
      : 'Leva menos de um minuto até o resultado, com os imóveis que combinam com você. Se preferir, faço essa conta com você pelo WhatsApp.';
    const wa = `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent('Olá, Anderson! Comecei a simulação no site e prefiro fazer a conta com você.')}`;
    acoes = (<>
      <button type="button" ref={btn} className="cx-btn" onClick={continuar}>{pronto ? 'Liberar meu resultado' : 'Continuar a simulação'}</button>
      <a className="cx-btn cx-btn-borda" href={wa} target="_blank" rel="noopener" onClick={() => { evento('whatsapp_click', { local: 'saida_simulador' }); fechar('whatsapp'); }}><Whats /> Fazer a conta com o Anderson</a>
    </>);
  } else if (v === 'C' && !consent.atendimento.valor) {
    const { piso, teto } = M.faixaCuradoria(res.potencial);
    titulo = 'Quer que eu te avise quando aparecer o imóvel certo?';
    texto = `Quando entrar um imóvel entre ${brl(piso)} e ${brl(teto)}, te mando pelo WhatsApp. Só envio o que fizer sentido para a sua simulação.`;
    acoes = (<>
      <button type="button" ref={btn} className="cx-btn" onClick={avisar} disabled={consent.atendimento.estado === 'salvando'}>Quero ser avisado</button>
      <p className="cx-dica">Ao tocar em "Quero ser avisado", você autoriza receber pelo WhatsApp orientações e oportunidades relacionadas à sua simulação. Dá para cancelar quando quiser.</p>
    </>);
  } else if (v === 'C') {
    titulo = 'Combinado';
    texto = 'Te aviso pelo WhatsApp quando entrar um imóvel no seu potencial. Se quiser adiantar, a gente conversa agora.';
    acoes = <button type="button" ref={btn} className="cx-btn cx-btn-whats" onClick={falarComigo}><Whats /> Conversar agora</button>;
  } else {
    titulo = 'Antes de sair: quer que eu confirme esse valor?';
    texto = res?.potencial > 0
      ? `${brl(res.potencial)} é uma estimativa. FGTS, idade e o banco certo podem mudar esse número. Em uma conversa de 15 minutos eu confiro com você e separo os imóveis que fazem sentido.`
      : 'Sem entrada hoje, ainda existem caminhos, como o FGTS e os programas do governo. Em uma conversa de 15 minutos eu te mostro quais valem para você.';
    acoes = <button type="button" ref={btn} className="cx-btn cx-btn-whats" onClick={falarComigo}><Whats /> Quero confirmar com o Anderson</button>;
  }
  return (
    <div className="cx-saida-fundo" onClick={(e) => { if (e.target === e.currentTarget) fechar('fora'); }}>
      <div className="cx-saida" role="dialog" aria-modal="true" aria-labelledby="cx-saida-t" aria-describedby="cx-saida-d">
        <div className="cx-saida-foto" aria-hidden="true"><img src="/img/anderson-escritorio.webp" alt="" width="1067" height="1600" decoding="async" /></div>
        <div className="cx-saida-corpo">
          <button type="button" className="cx-saida-x" aria-label="Fechar" onClick={() => fechar('fechado')}><Xis /></button>
          <p className="cx-saida-quem"><b>Anderson Costa</b><span>Corretor de imóveis · {SITE.creci}</span></p>
          <h2 id="cx-saida-t">{titulo}</h2>
          <p id="cx-saida-d">{texto}</p>
          <div className="cx-saida-acoes">{acoes}{agoraNao}</div>
        </div>
      </div>
    </div>
  );
}

function CardImovel({ i, gostei, marcarInteresse }) {
  const url = seguro(i.url, HOSTS_SITE), foto = seguro(i.foto, HOSTS_FOTO);
  const papel = { potencial: 'Dentro do seu potencial', negociar: 'Pede negociação', folga: 'Mais folga na parcela', orcamento: 'Aproveita melhor o orçamento' }[i.papel] || 'O imóvel que você viu';
  return (
    <article className="cx-imovel">
      <div className="cx-imovel-foto">
        {foto ? <img src={foto} alt={`Foto do imóvel ${i.codigo}`} loading="lazy" /> : <div className="cx-sem-foto" aria-hidden="true">Sem foto</div>}
        <span className="cx-selo">{papel}</span>
      </div>
      <div className="cx-imovel-corpo">
        <p className="cx-imovel-local">{[i.bairro, i.cidade].filter(Boolean).join(', ')} · {i.codigo}</p>
        <h3>{i.titulo}</h3>
        <p className="cx-preco">{brl(i.preco)}</p>
        {i.calculado === false ? <p className="cx-nota">{i.status}</p> : (
          <dl className="cx-mini">
            <div><dt>Entrada</dt><dd>{brl(i.entrada)}</dd></div>
            <div><dt>Parcela</dt><dd>{brl(i.parcela)}</dd></div>
            {(i.papel === 'origem' || i.papel === 'negociar') && i.complemento > 0 && <div><dt>A complementar</dt><dd>{brl(i.complemento)}</dd></div>}
          </dl>
        )}
        {i.papel === 'origem' && i.calculado !== false && <p className="cx-nota">{i.compativel ? 'Cabe na simulação, sujeito à confirmação do banco.' : 'Com os dados de hoje, este imóvel pede um valor a mais. Podemos avaliar mais entrada, renda de mais uma pessoa ou opções parecidas.'}</p>}
        {i.papel === 'negociar' && <p className="cx-nota">{i.diferenca_potencial > 0 ? `Fica ${brl(i.diferenca_potencial)} acima do seu potencial.` : 'Fica perto do seu potencial, com algum ajuste.'} Dá para negociar o preço com o vendedor, reforçar a entrada ou somar a renda de mais uma pessoa.</p>}
        {i.financiamento_a_confirmar && <p className="cx-dica">Aceitação de financiamento a confirmar com o proprietário.</p>}
        <div className="cx-imovel-acoes">
          {url && <a className="cx-btn cx-btn-borda" href={url} target="_blank" rel="noopener">Conhecer este imóvel</a>}
          <button type="button" className="cx-btn cx-btn-borda" aria-pressed={gostei[i.codigo] === 'ok'} disabled={gostei[i.codigo] === 'salvando' || gostei[i.codigo] === 'ok'} onClick={() => marcarInteresse(i.codigo)}>
            {gostei[i.codigo] === 'ok' ? 'Anotei seu interesse' : gostei[i.codigo] === 'erro' ? 'Tentar de novo' : 'Gostei deste imóvel'}
          </button>
        </div>
      </div>
    </article>
  );
}

// Barras comparando o que a renda permite e o que a entrada permite: a menor é o limite
function Limite({ res }) {
  const L = res.limite;
  if (!L) return null;
  const temEntrada = res.entrada_conhecida;
  const m = res.modalidade;
  const teto = L.teto ?? Infinity;
  const e = res.entrada_declarada ?? 0;
  // As duas contas que formam o potencial na modalidade escolhida: financiamento pela renda + entrada, e entrada ÷ (1 - cota)
  const pelaRenda = temEntrada && m ? Math.min(teto, m.credito_pela_renda + e) : res.potencial;
  const pelaEntrada = temEntrada && m ? Math.min(teto, e / Math.max(1e-9, 1 - m.cota)) : null;
  const maior = Math.max(pelaRenda, pelaEntrada ?? 0, 1);
  const prog = res.modalidade?.programa === 'mcmv' ? 'pelo Minha Casa, Minha Vida' : res.modalidade?.programa === 'mcmv_classe_media' ? 'pelo Minha Casa, Minha Vida Classe Média' : 'nos bancos';
  let texto;
  if (L.limitante === 'entrada') texto = res.potencial > 0
    ? `Sua renda aguenta mais. O que limita hoje é a entrada: ${prog}, o financiamento cobre até ${pct(m?.cota ?? L.cota_maxima)} do imóvel, então ${brl(e)} de entrada sustentam um imóvel de até ${brl(res.potencial)}.`
    : `Sua renda já permite financiar um imóvel. Falta a entrada: os bancos não financiam 100% do valor.`;
  else if (L.limitante === 'teto') texto = `O limite é o teto do programa para esta faixa de renda: ${brl(L.teto)}.`;
  else texto = `O que limita é a parcela: até ${brl(L.parcela_maxima + 150)} por mês, cerca de 30% da renda, já com R$ 150 reservados para seguros e tarifas. ${prog === 'nos bancos' ? '' : `Sua renda se enquadra ${prog.replace('pelo ', 'no ')}, com juros menores e financiamento de até ${pct(L.cota_maxima)} do imóvel.`}`.trim();
  const dica = L.potencial_pela_renda > res.potencial + 1000 && L.entrada_para_potencial_renda > (res.entrada_declarada ?? 0)
    ? `Com ${brl(L.entrada_para_potencial_renda)} de entrada, você chegaria a um imóvel de ${brl(L.potencial_pela_renda)}. FGTS, venda de um bem ou a renda de mais uma pessoa podem ajudar.`
    : null;
  return (
    <section className="cx-limite" aria-labelledby="cx-limite-t">
      <h2 id="cx-limite-t">O que define o seu limite</h2>
      <div className="cx-barras">
        <div className={L.limitante !== 'entrada' ? 'cx-limitante' : ''}>
          <p><span>{temEntrada ? 'Pela sua renda (financiamento + entrada)' : 'Pela sua renda'}{temEntrada && L.limitante !== 'entrada' && <em className="cx-tag-limite">limita</em>}</span><b>até {brl(pelaRenda)}</b></p>
          <i><em style={{ width: `${(pelaRenda / maior) * 100}%` }} /></i>
        </div>
        {temEntrada && (
          <div className={L.limitante === 'entrada' ? 'cx-limitante' : ''}>
            <p><span>Pela sua entrada de {brl(e)} ({pct(1 - (m?.cota ?? 0.8))} do imóvel){L.limitante === 'entrada' && <em className="cx-tag-limite">limita</em>}</span><b>até {brl(pelaEntrada)}</b></p>
            <i><em style={{ width: `${(pelaEntrada / maior) * 100}%` }} /></i>
          </div>
        )}
      </div>
      <p>{texto}</p>
      {dica && <p className="cx-dica-forte">{dica}</p>}
    </section>
  );
}

function Resultado({ res, nome, titulo, consent, mudarConsentimento, gostei, marcarInteresse, falarComigo, contato, ajustar }) {
  const temPotencial = res.potencial > 0;
  const cidade = res.municipio ? `${res.municipio.nome}/${res.municipio.uf}` : res.cidade_informada;
  const estadoTxt = (e) => (e === 'salvando' ? 'Salvando…' : e === 'salvo' ? 'Escolha salva.' : e === 'erro' ? 'Não consegui salvar. Toque de novo para tentar.' : '');
  const m = res.modalidade;
  const [tipo, setTipo] = useState('todos');
  const [comImovel, setComImovel] = useState(false);
  const ci = res.com_imovel;
  const lista = comImovel && ci?.imoveis?.length ? ci.imoveis : tipo !== 'todos' && res.imoveis_por_tipo?.[tipo] ? res.imoveis_por_tipo[tipo] : res.imoveis;
  return (
    <div className="cx-resultado">
      <div className="cx-res-topo">
        <div>
          <span className="eyebrow">Sua simulação{cidade ? ` · ${cidade}` : ''}</span>
          <h1 className="cx-h1 cx-h1-res" ref={titulo} tabIndex={-1}>{nome}, aqui está o seu potencial de compra</h1>
        </div>
        <button type="button" className="cx-btn cx-btn-borda cx-ajustar" onClick={ajustar}>Ajustar simulação</button>
      </div>
      {res.link && <LinkAnalise link={res.link} nome={nome} />}

      <div className="cx-res-grade">
        <section className="cx-destaque">
          {temPotencial ? (
            <>
              <small>Imóvel de até</small>
              <strong>{brl(res.potencial)}</strong>
              <dl className="cx-mini cx-mini-escuro">
                <div><dt>Parcela estimada</dt><dd>{brl(res.parcela)}</dd></div>
                <div><dt>{res.entrada_conhecida ? 'Entrada considerada' : 'Entrada de planejamento'}</dt><dd>{brl(res.entrada)}</dd></div>
                <div><dt>Financiamento</dt><dd>{brl(res.financiamento)}</dd></div>
              </dl>
              {m && <p className="cx-modalidade">{m.programa === 'sfh' ? `Financiamento bancário (média do ${m.nome})` : m.nome} · {m.sistema} · {m.prazo_meses} meses · {m.taxa_aa.toLocaleString('pt-BR')}% ao ano</p>}
            </>
          ) : (
            <>
              <small>Compra financiada</small>
              <strong className="cx-destaque-texto">Precisamos montar a entrada</strong>
              <p className="cx-modalidade">Os bancos não financiam 100% do imóvel. FGTS, subsídio do Minha Casa, Minha Vida para quem tem direito e a renda de mais uma pessoa podem formar essa entrada.</p>
            </>
          )}
        </section>
        <Limite res={res} />
      </div>

      {ci && (
        <section className="cx-com-imovel">
          <div>
            <span className="eyebrow">Com o seu imóvel na conta</span>
            <strong>Até {brl(ci.potencial)}</strong>
            <p>{ci.dinheiro ? `${brl(ci.dinheiro)} em dinheiro + ` : ''}{brl(ci.valor)} do seu imóvel + {brl(ci.financiamento)} de financiamento, com parcela estimada de {brl(ci.parcela)}.</p>
          </div>
          <p className="cx-nota">{ci.uso === 'vender'
            ? 'Vendendo antes, o valor vira entrada e a compra fica mais simples. Posso te ajudar com a avaliação e a venda.'
            : 'Na negociação (permuta), depende de o vendedor aceitar o imóvel e da avaliação. Funciona melhor como parte do pagamento, somada ao dinheiro, do que como quase todo o valor.'}
            {ci.limitante === 'renda' ? ' A partir daqui, quem limita é a parcela que cabe na renda: mais imóvel na troca não aumenta o financiamento.' : ''}</p>
        </section>
      )}

      {res.potencial_imovel_novo && <p className="cx-nota">Em imóvel novo, as regras permitem chegar a cerca de {brl(res.potencial_imovel_novo)}. Mostrei o valor menor porque ainda não sabemos se o imóvel será novo ou usado.</p>}
      {res.acima_sfh && <p className="cx-nota">Acima do limite do Sistema Financeiro da Habitação, as condições são negociadas banco a banco. Também atendo compras à vista e permutas.</p>}
      <details className="cx-premissas"><summary>Como calculei</summary><ul>{res.premissas.map((p) => <li key={p}>{p}</li>)}</ul>
        <p className="cx-dica">Estimativa para planejamento, não é aprovação de crédito. Custos de ITBI e cartório (cerca de 3% a 5%) não entram na conta. Parâmetros de {String(res.config_gerada_em || '').slice(0, 10).split('-').reverse().join('/')}.</p></details>

      {res.imovel_origem && <section className="cx-secao"><h2>O imóvel que você viu</h2><div className="cx-imoveis cx-imoveis-um"><CardImovel i={res.imovel_origem} gostei={gostei} marcarInteresse={marcarInteresse} /></div></section>}
      {temPotencial && (
        <section className="cx-secao">
          <h2>Imóveis que separei para você</h2>
          <p className="cx-sub">Do catálogo, os que ficam entre 10% abaixo e 15% acima do seu potencial. Os que passam do potencial são ótimos para negociar.</p>
          {ci?.imoveis?.length > 0 && (
            <div className="cx-chips cx-chips-tipo" role="group" aria-label="Considerar o seu imóvel">
              <button type="button" aria-pressed={!comImovel} onClick={() => setComImovel(false)}>Só com o dinheiro</button>
              <button type="button" aria-pressed={comImovel} onClick={() => { setComImovel(true); evento('simulator_filter', { tipo: 'com_imovel' }); }}>Com o meu imóvel</button>
            </div>
          )}
          {!comImovel && res.imoveis_por_tipo && (
            <div className="cx-chips cx-chips-tipo" role="group" aria-label="Tipo de imóvel">
              {[['todos', 'Todos'], ['casa', 'Casas'], ['apartamento', 'Apartamentos']].map(([k, t]) => <button type="button" key={k} aria-pressed={tipo === k} onClick={() => { setTipo(k); evento('simulator_filter', { tipo: k }); }}>{t}</button>)}
            </div>
          )}
          {lista.length ? <div className="cx-imoveis">{lista.map((i) => <CardImovel key={i.codigo} i={i} gostei={gostei} marcarInteresse={marcarInteresse} />)}</div>
            : <p className="cx-nota">{res.catalogo?.indisponivel ? 'O catálogo não respondeu agora. Posso te enviar as opções pelo WhatsApp.' : `Não encontrei imóveis confirmados dentro deste cenário${res.municipio ? ` em ${res.municipio.nome}` : ''} entre os anúncios consultados. Posso buscar alternativas com você.`}</p>}
        </section>
      )}

      <section className="cx-conversa">
        <div>
          <h2>Quer que eu confirme com os bancos?</h2>
          <p>Eu mesmo te atendo, sem robô. Confirmo FGTS, idade e as condições reais e te ajudo a escolher o imóvel certo.</p>
        </div>
        <div className="cx-conversa-acao">
          <button type="button" className="cx-btn cx-btn-whats" onClick={falarComigo} disabled={contato === 'abrindo'}><Whats /> Falar com Anderson no WhatsApp</button>
          <p className="cx-dica" aria-live="polite">{contato === 'erro' ? <>Não consegui abrir agora. <a href={`https://wa.me/${SITE.whatsapp}`} target="_blank" rel="noopener">Abrir o WhatsApp direto</a>.</> : contato === 'ok' ? 'O WhatsApp abriu em outra aba. É só enviar a mensagem.' : ''}</p>
        </div>
      </section>

      <fieldset className="cx-consent"><legend>Suas escolhas (opcionais)</legend>
        <label><input type="checkbox" checked={consent.atendimento.valor} disabled={consent.atendimento.estado === 'salvando'} onChange={(e) => mudarConsentimento('atendimento', e.target.checked)} /> <span>Quero receber orientações e oportunidades relacionadas à minha simulação pelo WhatsApp.</span></label>
        <p className="cx-dica" aria-live="polite">{estadoTxt(consent.atendimento.estado)}</p>
        <label><input type="checkbox" checked={consent.publicidade.valor} disabled={consent.publicidade.estado === 'salvando'} onChange={(e) => mudarConsentimento('publicidade', e.target.checked)} /> <span>Autorizo o uso dos meus dados de contato para publicidade personalizada, conforme a política de privacidade.</span></label>
        <p className="cx-dica" aria-live="polite">{estadoTxt(consent.publicidade.estado)}</p>
        <p className="cx-dica">Seu resultado não depende dessas escolhas. Você pode desmarcar quando quiser.</p>
      </fieldset>
    </div>
  );
}

// Link único da análise: para guardar ou enviar. Não leva nome nem telefone no endereço.
function LinkAnalise({ link, nome }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); setCopiado(true); setTimeout(() => setCopiado(false), 2500); evento('simulation_link_copy'); }
    catch { window.prompt('Copie o link da análise:', link); }
  };
  const texto = `${nome ? nome + ', aqui' : 'Aqui'} está a sua análise de potencial de compra: ${link}`;
  return (
    <div className="cx-link-analise">
      <div><b>Link desta análise</b><small>Guarde ou envie. Abre este mesmo resultado por 30 dias, só com os 4 últimos números do WhatsApp informado.</small></div>
      <div className="cx-link-acoes">
        <button type="button" className="cx-btn cx-btn-borda" onClick={copiar}>{copiado ? 'Link copiado' : 'Copiar link'}</button>
        <a className="cx-btn cx-btn-borda" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener">Enviar no WhatsApp</a>
      </div>
    </div>
  );
}
