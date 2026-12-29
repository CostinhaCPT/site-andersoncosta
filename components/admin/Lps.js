'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sb, BUCKET, urlPublica } from '@/lib/admin/cliente';
import { processarFoto } from '@/lib/admin/imagem';
import { slugify } from '@/lib/admin/opcoes';
import { chamarAdmin, chamarFuncao, dataCurta, fone } from '@/lib/admin/ia';
import { BLOCOS, FONTES, FUNDOS, MODELOS, novoBloco, novoId, slugAleatorio } from '@/lib/lp';
import Moldura from './Moldura';
import { mapearImovel } from '@/lib/mapear.mjs';
import { SITE } from '@/lib/site';
import Render from '@/components/lp/Render';
import BuscaCuradoria from './BuscaCuradoria';
import EscolherImovel, { FotosDoImovel } from './EscolherImovel';

const COLS_IM = 'codigo,slug,status,titulo,resumo,descricao,destaques,atencao,tipo,cidade,bairro,preco,preco_visivel,area,terreno,quartos,suites,banheiros,vagas,condominio,iptu,aceita_permuta,aceita_financiamento,fotos,video,ref_m2,ref_amostra';
// Curadorias da busca inteligente têm link com o nome do cliente (/curadoria/ricardo-k7p2); as demais seguem em /lp/
const linkDe = (slug, tipo) => `${SITE.dominio}/${tipo === 'curadoria' && /^[a-z0-9]+-[a-z0-9]{4}$/.test(slug || '') ? 'curadoria' : 'lp'}/${slug}`;

function useImoveis() {
  const [lista, setLista] = useState([]);
  useEffect(() => {
    sb().from('imoveis').select(COLS_IM).in('status', ['disponivel', 'reservado', 'rascunho']).order('codigo')
      .then(({ data }) => setLista(data || []));
  }, []);
  const mapa = useMemo(() => Object.fromEntries(lista.map((m) => [m.codigo, { ...mapearImovel(m), rascunho: m.status === 'rascunho' }])), [lista]);
  return { lista, mapa };
}

function metricas(evs) {
  const sessoes = new Set(evs.filter((e) => e.tipo === 'abriu').map((e) => e.sessao || e.id)).size;
  const leads = evs.filter((e) => e.tipo === 'lead').length;
  const cliques = evs.filter((e) => e.tipo === 'clique').length;
  const visitar = evs.filter((e) => e.tipo === 'reagiu' && e.dados?.reacao === 'visitar').length;
  const conv = sessoes ? ((leads + cliques) / sessoes) * 100 : 0;
  return { sessoes, leads, cliques, visitar, conv };
}

export default function Lps() {
  const [lps, setLps] = useState(null);
  const [eventos, setEventos] = useState([]);
  const [esperando, setEsperando] = useState({});
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState(null);
  const [criando, setCriando] = useState(null);
  const [aba, setAba] = useState('paginas');
  const im = useImoveis();

  const carregar = useCallback(async () => {
    const { data, error } = await sb().from('lps').select('*, leads(id,nome,whatsapp)').neq('status', 'arquivada').order('atualizado_em', { ascending: false });
    if (error) { setErro(error.message); return; }
    setLps(data);
    const { data: ev } = await sb().from('lp_eventos').select('lp_id,tipo,sessao,dados,id').gte('criado_em', new Date(Date.now() - 90 * 864e5).toISOString()).limit(5000);
    setEventos(ev || []);
    // Curadorias da busca do site esperando: saem sozinhas no horário marcado se você não aprovar antes
    const { data: bs } = await sb().from('buscas').select('lp_id,publicar_em').eq('status', 'aguardando');
    setEsperando(Object.fromEntries((bs || []).map((b) => [b.lp_id, b.publicar_em])));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  if (editando) return <EditorLp lp={editando} im={im} eventos={eventos.filter((e) => e.lp_id === editando.id)} aoFechar={(m) => { setEditando(null); if (m) carregar(); }} aoAbrir={setEditando} />;

  return (
    <section className="adm-pagina">
      <div className="adm-cabeca">
        <div><h1>Landing pages</h1><p className="adm-sub">Curadorias para leads e páginas para anúncios.</p></div>
      </div>
      <div className="adm-subabas">
        <button className={aba === 'paginas' ? 'on' : ''} onClick={() => setAba('paginas')}>Páginas</button>
        <button className={aba === 'busca' ? 'on' : ''} onClick={() => setAba('busca')}>Curadoria inteligente</button>
      </div>
      {aba === 'busca' ? <BuscaCuradoria im={im} aoAbrir={(lp) => { carregar(); setEditando(lp); }} /> : (<>
      <div className="adm-acoes" style={{ justifyContent: 'flex-start', marginBottom: 14 }}>
        <button className="adm-btn adm-primario" onClick={() => setCriando('curadoria')}>+ Curadoria</button>
        <button className="adm-btn" onClick={() => setCriando('imovel')}>+ Página de imóvel</button>
        <button className="adm-btn" onClick={() => setCriando('captacao')}>+ Captação de proprietário</button>
        <button className="adm-btn" onClick={() => setCriando('campanha')}>+ Página de campanha</button>
      </div>
      {criando && <NovaLp modelo={criando} tipo={criando === 'curadoria' ? 'curadoria' : 'campanha'} im={im} aoFechar={() => setCriando(null)} aoCriar={(lp) => { setCriando(null); setEditando(lp); }} />}
      {erro && <p className="adm-erro">{erro}</p>}
      {!lps ? <p className="adm-sub">Carregando…</p> : !lps.length ? <p className="adm-sub">Nenhuma página ainda. Comece por uma curadoria para um lead.</p> : (
        <ul className="adm-lista">
          {lps.map((l) => {
            const m = metricas(eventos.filter((e) => e.lp_id === l.id));
            return (
              <li key={l.id}>
                <button onClick={() => setEditando(l)}>
                  <span className="adm-info">
                    <b>{l.nome}{l.variante ? ` · ${l.variante}` : ''}</b>
                    <small>{l.tipo === 'curadoria' ? `Curadoria${l.leads?.nome ? ` para ${l.leads.nome}` : ''}` : 'Campanha'} · {dataCurta(l.atualizado_em)}</small>
                    <small>{m.sessoes} {m.sessoes === 1 ? 'visita' : 'visitas'} · {l.tipo === 'curadoria' ? `${m.visitar} "quero visitar"` : `${m.leads} leads · ${m.conv.toFixed(1)}% conversão`}</small>
                  </span>
                  {esperando[l.id] && l.status !== 'publicada'
                    ? <span className="adm-status s-reservado" title="Veio da busca do site. Publique para mandar agora, ou arquive para cancelar.">Sai sozinha às {new Date(esperando[l.id]).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                    : <span className={`adm-status ${l.status === 'publicada' ? 's-disponivel' : 's-rascunho'}`}>{l.status === 'publicada' ? 'No ar' : 'Rascunho'}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="adm-nota">Páginas de curadoria não aparecem no Google e só abrem pelo link. Quando o lead abre ou marca “quero visitar”, você recebe um e-mail na hora.</p>
      </>)}
    </section>
  );
}

function SeletorImoveis({ im, valor, aoMudar }) {
  const [busca, setBusca] = useState('');
  const vistos = im.lista.filter((i) => !busca || `${i.codigo} ${i.titulo} ${i.bairro}`.toLowerCase().includes(busca.toLowerCase()));
  const alternar = (c) => aoMudar(valor.includes(c) ? valor.filter((x) => x !== c) : [...valor, c]);
  return (
    <div className="adm-sel-imoveis">
      <input type="search" placeholder="Buscar imóvel" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div>
        {vistos.map((i) => (
          <label key={i.codigo} className={valor.includes(i.codigo) ? 'on' : ''}>
            <input type="checkbox" checked={valor.includes(i.codigo)} onChange={() => alternar(i.codigo)} />
            <span><b>{i.codigo}</b> {i.titulo}<small>{i.bairro} · {i.preco ? Number(i.preco).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) : 'sem preço'}{i.status === 'rascunho' ? ' · fora do site' : ''}</small></span>
          </label>
        ))}
      </div>
    </div>
  );
}

// Modelo "página de imóvel": já sai com os dados e fotos do cadastro
function preencherImovel(blocos, i) {
  const fotos = i.fotos || [];
  return blocos.map((b) => {
    const d = { ...b.dados };
    if (b.tipo === 'letreiro') d.itens = (i.destaques || []).slice(0, 6).length ? (i.destaques || []).slice(0, 6) : d.itens;
    if (b.tipo === 'numeros' || b.tipo === 'bairro') d.codigo = i.codigo;
    if (b.tipo === 'bairro') d.nome = i.bairro || '';
    if (b.tipo === 'ambientes') d.itens = fotos.slice(1, 4).map((foto) => ({ titulo: '', texto: '', foto }));
    if (b.tipo === 'final') { d.foto = fotos[2] || fotos[0] || ''; d.mensagem = `Oi, Anderson! Quero agendar uma visita no ${i.codigo} (${i.titulo}).`; }
    return { ...b, dados: d };
  });
}

function NovaLp({ modelo, tipo, im, aoFechar, aoCriar }) {
  const [leads, setLeads] = useState([]);
  const [f, setF] = useState({ lead_id: '', codigos: [], objetivo: '', publico: '', angulo: '', notas: '' });
  // Campos do topo escolhidos já na criação; o que ficar vazio vem do modelo ou da IA.
  const [h, setH] = useState({ eyebrow: '', titulo: '', subtitulo: '', cta_texto: '', cta_acao: '' });
  const modeloHero = MODELOS[modelo]().hero;
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (tipo === 'curadoria') sb().from('leads').select('id,nome,whatsapp,termometro,termometro_faixa').not('etapa', 'in', '(venda,perdido)').order('termometro', { ascending: false, nullsFirst: false }).limit(3000).then(({ data }) => setLeads(data || []));
  }, [tipo]);

  const criar = async (comIa) => {
    if (tipo === 'curadoria' && !f.lead_id) return setErro('Escolha o lead.');
    setErro(''); setOcupado(comIa ? 'A IA está montando a página…' : 'Criando…');
    try {
      const base = MODELOS[modelo]();
      const i0 = f.codigos[0] ? im.mapa[f.codigos[0]] : null;
      let nome = tipo === 'curadoria' ? `Curadoria · ${leads.find((l) => l.id === f.lead_id)?.nome || ''}` : modelo === 'imovel' && i0 ? `${i0.codigo} · ${i0.titulo}` : modelo === 'captacao' ? (f.objetivo || 'Captação de proprietários') : (f.objetivo || 'Nova campanha');
      let hero = base.hero, blocos = base.blocos;
      if (modelo === 'imovel' && i0) blocos = preencherImovel(blocos, i0);
      if (modelo === 'imovel' && i0) hero = { ...hero, eyebrow: `${i0.bairro} · ${i0.cidade}`, titulo: i0.titulo };
      if (comIa && (modelo === 'imovel' || modelo === 'captacao')) {
        // Nos modelos premium a IA só escreve o topo; os blocos já vêm montados com os dados do imóvel
        const r = await chamarAdmin({ acao: 'lp', tipo, ...f });
        const t = r.hero || {};
        hero = { ...hero, ...(t.eyebrow ? { eyebrow: t.eyebrow } : {}), ...(t.titulo ? { titulo: t.titulo } : {}), ...(t.subtitulo ? { subtitulo: t.subtitulo } : {}) };
      } else if (comIa) {
        const r = await chamarAdmin({ acao: 'lp', tipo, ...f });
        hero = { ...base.hero, ...r.hero }; blocos = r.blocos?.length ? r.blocos : blocos; nome = r.nome || nome;
      } else if (f.codigos.length) {
        blocos = blocos.map((b) => (b.tipo === 'imoveis' ? { ...b, dados: { ...b.dados, itens: f.codigos.map((c) => ({ codigo: c, porque: '', atencao: '' })) } } : b));
      }
      for (const k of Object.keys(h)) if (String(h[k]).trim()) hero = { ...hero, [k]: h[k] };
      const slug = tipo === 'curadoria' ? slugAleatorio() : `${slugify(nome).slice(0, 40) || 'pagina'}-${slugAleatorio(4)}`;
      const { data, error } = await sb().from('lps').insert({
        slug, tipo, nome: nome.slice(0, 90), lead_id: f.lead_id || null, hero, blocos, opcoes: base.opcoes, status: 'rascunho',
        expira_em: tipo === 'curadoria' ? new Date(Date.now() + 60 * 864e5).toISOString() : null,
      }).select('*, leads(id,nome,whatsapp)').single();
      if (error) throw error;
      aoCriar(data);
    } catch (e) { setErro(e.message); setOcupado(''); }
  };

  return (
    <div className="adm-modal" role="dialog" onClick={(e) => e.target === e.currentTarget && !ocupado && aoFechar()}>
      <div className="adm-modal-caixa">
        <h2>{{ curadoria: 'Nova curadoria', imovel: 'Nova página de imóvel', captacao: 'Nova página de captação' }[modelo] || 'Nova página de campanha'}</h2>
        {tipo === 'curadoria' ? (
          <BuscaLead leads={leads} valor={f.lead_id} aoMudar={(id) => setF({ ...f, lead_id: id })} />
        ) : (
          <>
            <label className="adm-campo"><span>Objetivo da página</span><input placeholder="Ex.: gerar leads para casas até 900 mil na Vila Nova" value={f.objetivo} onChange={(e) => setF({ ...f, objetivo: e.target.value })} /></label>
            <label className="adm-campo"><span>Público</span><input placeholder="Ex.: famílias com filhos pequenos que moram de aluguel" value={f.publico} onChange={(e) => setF({ ...f, publico: e.target.value })} /></label>
            <label className="adm-campo"><span>Ângulo do anúncio</span><input placeholder="Ex.: custo total sem surpresa, com ITBI e escritura" value={f.angulo} onChange={(e) => setF({ ...f, angulo: e.target.value })} /></label>
          </>
        )}
        <div className="adm-campo"><span>{modelo === 'imovel' ? 'Imóvel da página (o primeiro marcado)' : `Imóveis ${tipo === 'curadoria' ? '(até 3 é o ideal)' : ''}`}</span><SeletorImoveis im={im} valor={f.codigos} aoMudar={(c) => setF({ ...f, codigos: c })} /></div>
        <div className="adm-campo"><span>Topo da página (opcional)</span>
          <p className="adm-sub" style={{ margin: 0 }}>O que você preencher fica como está, mesmo com a IA. O que deixar vazio vem do modelo ou da IA. Use {'{nome}'} para o primeiro nome do lead.</p>
          <input placeholder={`Linha de cima · ${modeloHero.eyebrow || ''}`} value={h.eyebrow} onChange={(e) => setH({ ...h, eyebrow: e.target.value })} />
          <input placeholder={`Título · ${modeloHero.titulo || 'ex.: {nome}, separei 3 casas para vocês'}`} value={h.titulo} onChange={(e) => setH({ ...h, titulo: e.target.value })} />
          <textarea rows={2} placeholder={`Subtítulo · ${modeloHero.subtitulo || ''}`} value={h.subtitulo} onChange={(e) => setH({ ...h, subtitulo: e.target.value })} />
          <div className="adm-grade2">
            <input placeholder={`Texto do botão · ${modeloHero.cta_texto || ''}`} value={h.cta_texto} onChange={(e) => setH({ ...h, cta_texto: e.target.value })} />
            <select value={h.cta_acao} onChange={(e) => setH({ ...h, cta_acao: e.target.value })}><option value="">Botão leva para: padrão do modelo</option><option value="rolar">Conteúdo da página</option><option value="formulario">Formulário</option><option value="whatsapp">WhatsApp</option></select>
          </div>
        </div>
        <label className="adm-campo"><span>Notas para a IA (opcional)</span><textarea rows={3} placeholder="O que o lead contou, o que destacar, o que evitar" value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} /></label>
        {erro && <p className="adm-erro">{erro}</p>}
        {ocupado ? <p className="adm-msg">{ocupado}</p> : (
          <div className="adm-acoes">
            <button className="adm-link" onClick={aoFechar}>Cancelar</button>
            <button className="adm-btn" onClick={() => criar(false)}>Começar do modelo</button>
            <button className="adm-btn adm-primario" onClick={() => criar(true)}>✦ Montar com IA</button>
          </div>
        )}
      </div>
    </div>
  );
}

function EditorLp({ lp, im, eventos, aoFechar, aoAbrir }) {
  const [f, setFBase] = useState(() => ({ ...lp, hero: { ...(lp.hero || {}) }, blocos: lp.blocos || [], opcoes: lp.opcoes || {} }));
  // Desfazer e refazer: guarda até 80 versões; digitação seguida (menos de 0,8 s) conta como um passo só
  const hist = useRef({ passado: [], futuro: [], ultimo: 0 });
  const [, setVersao] = useState(0);
  const setF = useCallback((v) => setFBase((x) => {
    const n = typeof v === 'function' ? v(x) : v;
    if (n === x) return x;
    const h = hist.current, agora = Date.now();
    if (agora - h.ultimo > 800) { h.passado.push(x); if (h.passado.length > 80) h.passado.shift(); }
    h.ultimo = agora; h.futuro = [];
    return n;
  }), []);
  const desfazer = useCallback(() => setFBase((x) => { const h = hist.current; if (!h.passado.length) return x; h.futuro.push(x); h.ultimo = 0; setVersao((n) => n + 1); return { ...h.passado.pop(), status: x.status }; }), []);
  const refazer = useCallback(() => setFBase((x) => { const h = hist.current; if (!h.futuro.length) return x; h.passado.push(x); h.ultimo = 0; setVersao((n) => n + 1); return { ...h.futuro.pop(), status: x.status }; }), []);
  useEffect(() => {
    const tecla = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault(); if (e.shiftKey) refazer(); else desfazer();
    };
    window.addEventListener('keydown', tecla); return () => window.removeEventListener('keydown', tecla);
  }, [desfazer, refazer]);
  const [aberto, setAberto] = useState(null);
  const [vista, setVista] = useState('editar');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [mudou, setMudou] = useState(false);
  const [adicionando, setAdicionando] = useState(false);
  const [largura, setLargura] = useState('100%');
  const arrastando = useRef(null);
  const m = metricas(eventos);

  const setHero = (k) => (e) => setF((x) => ({ ...x, hero: { ...x.hero, [k]: e.target.value } }));
  const setTema = (k, v) => setF((x) => ({ ...x, opcoes: { ...x.opcoes, tema: { ...(x.opcoes.tema || {}), [k]: v } } }));
  const selecionar = (id) => { setAberto(id); setTimeout(() => document.getElementById(`blk-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const setBloco = (id, dados) => setF((x) => ({ ...x, blocos: x.blocos.map((b) => (b.id === id ? { ...b, dados: { ...b.dados, ...dados } } : b)) }));
  const mover = (de, para) => setF((x) => {
    if (para < 0 || para >= x.blocos.length) return x;
    const bs = [...x.blocos]; const [b] = bs.splice(de, 1); bs.splice(para, 0, b); return { ...x, blocos: bs };
  });
  const remover = (id) => setF((x) => ({ ...x, blocos: x.blocos.filter((b) => b.id !== id) }));
  const duplicar = (i) => setF((x) => { const bs = [...x.blocos]; bs.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(bs[i])), id: novoId() }); return { ...x, blocos: bs }; });
  const adicionar = (tipo) => { const b = novoBloco(tipo); setF((x) => ({ ...x, blocos: [...x.blocos, b] })); setAberto(b.id); setAdicionando(false); };

  const salvar = async (status) => {
    setSalvando(true); setMsg('');
    const dados = {
      nome: f.nome, slug: f.slug, status: status || f.status, hero: f.hero, blocos: f.blocos, opcoes: f.opcoes,
      expira_em: f.expira_em || null, atualizado_em: new Date().toISOString(),
      ...(status === 'publicada' && f.status !== 'publicada' ? { publicada_em: new Date().toISOString() } : {}),
    };
    const { error } = await sb().from('lps').update(dados).eq('id', lp.id);
    setSalvando(false);
    if (error) { setMsg('Não salvou: ' + (error.message.includes('duplicate') ? 'esse endereço já existe' : error.message)); return false; }
    setFBase((x) => ({ ...x, status: dados.status })); setMudou(true);
    setMsg(status === 'publicada' ? 'Página no ar.' : status === 'rascunho' ? 'Página tirada do ar.' : 'Salvo.');
    return true;
  };
  const variante = async () => {
    if (!(await salvar())) return;
    if (!f.variante) await sb().from('lps').update({ variante: 'A' }).eq('id', lp.id);
    const { data, error } = await sb().from('lps').insert({
      slug: `${f.slug.replace(/-[a-z0-9]{1,4}$/, '')}-b${slugAleatorio(3)}`.slice(0, 60), tipo: f.tipo, nome: f.nome, hero: f.hero, blocos: f.blocos, opcoes: f.opcoes,
      variante_de: lp.id, variante: 'B', status: 'rascunho',
    }).select('*, leads(id,nome,whatsapp)').single();
    if (error) { setMsg(error.message); return; }
    aoAbrir(data);
  };
  const arquivar = async () => {
    if (!confirm('Arquivar esta página? O link deixa de funcionar.')) return;
    await sb().from('lps').update({ status: 'arquivada' }).eq('id', lp.id); aoFechar(true);
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(linkDe(f.slug, f.tipo)); setMsg('Link copiado.'); } catch (e) { setMsg(linkDe(f.slug, f.tipo)); } };
  const lead = lp.leads;
  const zapLead = lead?.whatsapp ? `https://wa.me/${lead.whatsapp}?text=${encodeURIComponent(`Oi, ${String(lead.nome || '').split(' ')[0]}! Separei os imóveis que combinam com o que vocês me contaram. Para cada um eu explico por que escolhi: ${linkDe(f.slug, f.tipo)}`)}` : null;

  const lpPrevia = { ...f, primeiro_nome: lead?.nome ? String(lead.nome).split(' ')[0] : null };

  return (
    <section className="adm-pagina adm-larga adm-lp">
      <button className="adm-link" onClick={() => aoFechar(mudou)}>← Voltar às páginas</button>
      <div className="adm-cabeca">
        <div>
          <h1>{f.nome || 'Página'}{f.variante ? ` · variante ${f.variante}` : ''}</h1>
          <p className="adm-sub">{f.status === 'publicada' ? 'No ar' : 'Rascunho'} · {m.sessoes} visitas · {f.tipo === 'curadoria' ? `${m.visitar} "quero visitar"` : `${m.leads} leads · ${m.cliques} cliques no WhatsApp · ${m.conv.toFixed(1)}% conversão`}</p>
        </div>
        <div className="adm-seg adm-so-celular">
          <button className={vista === 'editar' ? 'on' : ''} onClick={() => setVista('editar')}>Editar</button>
          <button className={vista === 'previa' ? 'on' : ''} onClick={() => setVista('previa')}>Prévia</button>
        </div>
      </div>

      <div className={`adm-lp-grade v-${vista}`}>
        <div className="adm-lp-editor">
          <div className="adm-bloco">
            <h2>Página</h2>
            <label className="adm-campo"><span>Nome (só para você)</span><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
            <label className="adm-campo"><span>Endereço</span>
              <div className="adm-slug"><span>/lp/</span><input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></div>
            </label>
            <div className="adm-checks">
              {f.tipo === 'campanha' && <label className="adm-check"><input type="checkbox" checked={!!f.opcoes.chat} onChange={(e) => setF({ ...f, opcoes: { ...f.opcoes, chat: e.target.checked } })} /> Mostrar o chat da assistente</label>}
              {f.tipo === 'curadoria' && <label className="adm-campo" style={{ flex: 1 }}><span>Link vale até</span><input type="date" value={(f.expira_em || '').slice(0, 10)} onChange={(e) => setF({ ...f, expira_em: e.target.value ? `${e.target.value}T23:59:00-03:00` : null })} /></label>}
            </div>
          </div>

          <div className="adm-bloco">
            <h2>Visual</h2>
            <div className="adm-fontes">
              {Object.entries(FONTES).map(([k, v]) => (
                <button key={k} type="button" className={(f.opcoes.tema?.fonte || '') === k ? 'on' : ''} onClick={() => setTema('fonte', k)}>
                  <span style={{ fontFamily: k === 'marca' ? 'var(--titulo)' : `'${v.titulo}'` }}>{v.nome}</span><small>{v.titulo} + {v.corpo}</small>
                </button>
              ))}
            </div>
            <div className="adm-grade2">
              <label className="adm-campo"><span>Fundo</span><select value={f.opcoes.tema?.fundo || 'claro'} onChange={(e) => setTema('fundo', e.target.value)}>{Object.entries(FUNDOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              <label className="adm-campo"><span>Abertura</span><select value={f.hero.estilo || 'classico'} onChange={setHero('estilo')}><option value="classico">Clássica</option><option value="manchete">Manchete (foto cheia e título grande)</option></select></label>
            </div>
            {f.hero.estilo === 'manchete' && <label className="adm-check"><input type="checkbox" checked={f.hero.card !== false} onChange={(e) => setF((x) => ({ ...x, hero: { ...x.hero, card: e.target.checked } }))} /> Cartão com código e preço do imóvel</label>}
          </div>

          <div className="adm-bloco">
            <h2>Topo da página</h2>
            <p className="adm-sub" style={{ margin: 0 }}>Use {'{nome}'} para colocar o primeiro nome do lead.</p>
            <label className="adm-campo"><span>Linha de cima</span><input value={f.hero.eyebrow || ''} onChange={setHero('eyebrow')} /></label>
            <label className="adm-campo"><span>Título</span><input value={f.hero.titulo || ''} onChange={setHero('titulo')} /></label>
            <label className="adm-campo"><span>Subtítulo</span><textarea rows={2} value={f.hero.subtitulo || ''} onChange={setHero('subtitulo')} /></label>
            <div className="adm-grade2">
              <label className="adm-campo"><span>Texto do botão</span><input value={f.hero.cta_texto || ''} onChange={setHero('cta_texto')} /></label>
              <label className="adm-campo"><span>O botão leva para</span>
                <select value={f.hero.cta_acao || 'rolar'} onChange={setHero('cta_acao')}><option value="rolar">Conteúdo da página</option><option value="formulario">Formulário</option><option value="whatsapp">WhatsApp</option></select>
              </label>
            </div>
            <EscolherImovel im={im} rotulo="Imóvel do banner" valor={f.hero.codigo || ''} aoMudar={(c) => setF((x) => ({ ...x, hero: { ...x.hero, codigo: c, imagem: im.mapa[c]?.fotos?.[0] || x.hero.imagem || '' } }))} />
            {f.hero.codigo && im.mapa[f.hero.codigo] && (<>
              <span className="adm-esc-rotulo">Foto do banner</span>
              <FotosDoImovel i={im.mapa[f.hero.codigo]} valor={f.hero.imagem} aoMudar={(u) => setF((x) => ({ ...x, hero: { ...x.hero, imagem: u } }))} />
            </>)}
            <FotoUnica valor={f.hero.imagem} pasta={`lps/${lp.id}`} aoMudar={(u) => setF((x) => ({ ...x, hero: { ...x.hero, imagem: u } }))} rotulo={f.hero.codigo ? 'Ou envie outra imagem' : 'Imagem de fundo (vazio = foto do primeiro imóvel da lista)'} />
          </div>

          <h2 className="adm-secao">Blocos <small className="adm-sub">arraste para reordenar</small></h2>
          <div className="adm-blocos">
            {f.blocos.map((b, i) => (
              <div key={b.id} id={`blk-${b.id}`} className={`adm-blk ${aberto === b.id ? 'aberto' : ''}`} draggable
                onDragStart={() => { arrastando.current = i; }} onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (arrastando.current != null) mover(arrastando.current, i); arrastando.current = null; }}>
                <div className="adm-blk-topo">
                  <span className="adm-alca" title="Arraste">⋮⋮</span>
                  <button className="adm-blk-nome" onClick={() => setAberto(aberto === b.id ? null : b.id)}>{BLOCOS[b.tipo]?.nome || b.tipo}<small>{resumoBloco(b)}</small></button>
                  <button aria-label="Subir" onClick={() => mover(i, i - 1)}>↑</button>
                  <button aria-label="Descer" onClick={() => mover(i, i + 1)}>↓</button>
                  <button aria-label="Duplicar" title="Duplicar" onClick={() => duplicar(i)}>⧉</button>
                  <button aria-label="Remover" title="Remover" onClick={() => remover(b.id)}>×</button>
                </div>
                {aberto === b.id && <div className="adm-blk-corpo"><EditorBloco b={b} tipoLp={f.tipo} im={im} pasta={`lps/${lp.id}`} leadId={lp.lead_id} aoMudar={(d) => setBloco(b.id, d)} /></div>}
              </div>
            ))}
          </div>
          {adicionando ? (
            <div className="adm-novo-bloco">
              {Object.entries(BLOCOS).map(([k, v]) => <button key={k} onClick={() => adicionar(k)}><b>{v.nome}</b><small>{v.desc}</small></button>)}
              <button className="adm-link" onClick={() => setAdicionando(false)}>Cancelar</button>
            </div>
          ) : <button className="adm-btn" onClick={() => setAdicionando(true)}>+ Adicionar bloco</button>}

          {f.status === 'publicada' && (
            <div className="adm-bloco" style={{ marginTop: 14 }}>
              <h2>Compartilhar</h2>
              <p className="adm-sub" style={{ margin: 0, wordBreak: 'break-all' }}>{linkDe(f.slug, f.tipo)}</p>
              <div className="adm-acoes" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                <button className="adm-btn" onClick={copiar}>Copiar link</button>
                <a className="adm-btn" href={linkDe(f.slug, f.tipo)} target="_blank" rel="noopener">Abrir</a>
                {zapLead && <a className="adm-btn adm-whats" href={zapLead} target="_blank" rel="noopener">Enviar para {String(lead.nome || '').split(' ')[0]}</a>}
              </div>
              {f.tipo === 'campanha' && <p className="adm-sub" style={{ margin: 0 }}>No anúncio, use o link com UTM: {linkDe(f.slug, f.tipo)}?utm_source=meta&utm_campaign=NOME</p>}
            </div>
          )}
        </div>

        <div className="adm-lp-previa">
          <div className="adm-lp-disp" role="group" aria-label="Tamanho da prévia">
            <button className={largura === '100%' ? 'on' : ''} onClick={() => setLargura('100%')}>Computador</button>
            <button className={largura === 820 ? 'on' : ''} onClick={() => setLargura(820)}>Tablet</button>
            <button className={largura === 390 ? 'on' : ''} onClick={() => setLargura(390)}>Celular</button>
            <small>Clique num bloco da prévia para editar</small>
          </div>
          <div className="adm-lp-moldura"><Moldura largura={largura}><Render lp={lpPrevia} imoveis={im.mapa} previa selecionado={aberto} aoSelecionar={selecionar} /></Moldura></div>
        </div>
      </div>

      <div className="adm-barra">
        <div className="adm-acoes">
          {msg && <span className="adm-msg">{msg}</span>}
          <button className="adm-link" disabled={!hist.current.passado.length} onClick={desfazer} title="Desfazer (Ctrl ou ⌘ + Z)">↶ Desfazer</button>
          <button className="adm-link" disabled={!hist.current.futuro.length} onClick={refazer} title="Refazer (Ctrl ou ⌘ + Shift + Z)">↷ Refazer</button>
          <button className="adm-link" onClick={arquivar}>Arquivar</button>
          {f.tipo === 'campanha' && <button className="adm-link" onClick={variante}>Criar variante B</button>}
          {f.status === 'publicada'
            ? <><button className="adm-link" onClick={() => salvar('rascunho')}>Tirar do ar</button><button className="adm-btn adm-primario" disabled={salvando} onClick={() => salvar()}>{salvando ? 'Salvando…' : 'Salvar'}</button></>
            : <><button className="adm-btn" disabled={salvando} onClick={() => salvar()}>Salvar rascunho</button><button className="adm-btn adm-primario" disabled={salvando} onClick={() => salvar('publicada')}>Publicar</button></>}
        </div>
      </div>
    </section>
  );
}

/** Campo "Por que escolhi" com botão para a IA escrever (ou melhorar) o texto a partir do imóvel e do perfil do lead. */
function PorqueIa({ it, leadId, aoMudar }) {
  const [ia, setIa] = useState(false);
  const [erro, setErro] = useState('');
  const escrever = async () => {
    if (!it.codigo && !it.avulso) return setErro('Escolha o imóvel primeiro.');
    if (it.avulso) return setErro('A IA escreve só para imóveis do catálogo.');
    setIa(true); setErro('');
    try { const r = await chamarAdmin({ acao: 'porque', codigo: it.codigo, lead_id: leadId || null, atual: it.porque || '' }); if (r.porque) aoMudar(r.porque); }
    catch (e) { setErro(String(e?.message || e)); }
    setIa(false);
  };
  return (
    <label className="adm-campo">
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Por que escolhi
        <button type="button" className="adm-btn adm-btn-mini" style={{ marginLeft: 'auto' }} disabled={ia} onClick={(e) => { e.preventDefault(); escrever(); }}>{ia ? 'Escrevendo…' : it.porque ? '✦ Melhorar com IA' : '✦ Escrever com IA'}</button>
      </span>
      <textarea rows={2} value={it.porque || ''} onChange={(e) => aoMudar(e.target.value)} />
      {erro && <small className="adm-erro">{erro}</small>}
    </label>
  );
}

function resumoBloco(b) {
  const d = b.dados || {};
  if (b.tipo === 'imoveis') return `${(d.itens || []).length} imóve${(d.itens || []).length === 1 ? 'l' : 'is'}`;
  if (d.codigo) return d.codigo;
  return d.titulo || '';
}

function EditorBloco({ b, tipoLp, im, pasta, leadId, aoMudar }) {
  const d = b.dados || {};
  const campo = (k, rot, area) => (
    <label className="adm-campo"><span>{rot}</span>{area ? <textarea rows={area} value={d[k] || ''} onChange={(e) => aoMudar({ [k]: e.target.value })} /> : <input value={d[k] || ''} onChange={(e) => aoMudar({ [k]: e.target.value })} />}</label>
  );
  const seletorUm = <EscolherImovel im={im} valor={d.codigo || ''} aoMudar={(c) => aoMudar({ codigo: c })} />;
  switch (b.tipo) {
    case 'imoveis': {
      const itens = d.itens || [];
      const setItem = (k, v) => aoMudar({ itens: itens.map((x, n) => (n === k ? { ...x, ...v } : x)) });
      const moverItem = (k, p) => { if (p < 0 || p >= itens.length) return; const a = [...itens]; const [x] = a.splice(k, 1); a.splice(p, 0, x); aoMudar({ itens: a }); };
      return (
        <>
          {campo('titulo', 'Título')}
          {campo('intro', 'Introdução', 2)}
          {tipoLp === 'curadoria' && <label className="adm-check"><input type="checkbox" checked={d.reacoes !== false} onChange={(e) => aoMudar({ reacoes: e.target.checked })} /> Botões “quero visitar” e “não é pra mim”</label>}
          {itens.map((it, k) => (
            <div key={k} className="adm-item">
              <div className="adm-item-topo">
                <b>{k + 1}.</b>
                {it.avulso ? <span>Imóvel de parceiro</span> : <span className="adm-item-esp" />}
                <button onClick={() => moverItem(k, k - 1)}>↑</button><button onClick={() => moverItem(k, k + 1)}>↓</button>
                <button onClick={() => aoMudar({ itens: itens.filter((_, n) => n !== k) })}>×</button>
              </div>
              {!it.avulso && <EscolherImovel im={im} rotulo={null} valor={it.codigo || ''} abrirJa={!it.codigo} aoMudar={(c) => setItem(k, { codigo: c })} />}
              {it.avulso && <Avulso a={it.avulso} pasta={pasta} aoMudar={(a) => setItem(k, { avulso: { ...it.avulso, ...a } })} />}
              <PorqueIa it={it} leadId={leadId} aoMudar={(v) => setItem(k, { porque: v })} />
              <label className="adm-campo"><span>Nota interna (não aparece na página)</span><input value={it.atencao || ''} onChange={(e) => setItem(k, { atencao: e.target.value })} /></label>
            </div>
          ))}
          <div className="adm-acoes" style={{ justifyContent: 'flex-start' }}>
            <button className="adm-btn" onClick={() => aoMudar({ itens: [...itens, { codigo: '', porque: '', atencao: '' }] })}>+ Imóvel do catálogo</button>
            <button className="adm-btn" onClick={() => aoMudar({ itens: [...itens, { avulso: { titulo: '', bairro: '', cidade: 'Jaraguá do Sul', fotos: [] }, porque: '', atencao: '' }] })}>+ Imóvel de parceiro</button>
          </div>
          {itens.some((x) => x.avulso) && <p className="adm-sub">Imóvel de parceiro: só divulgue com autorização do corretor ou do proprietário.</p>}
        </>
      );
    }
    case 'imovel_destaque': case 'analise': return seletorUm;
    case 'texto': return <>{campo('titulo', 'Título')}{campo('texto', 'Texto (linha em branco separa parágrafos)', 6)}</>;
    case 'lista': return <>{campo('titulo', 'Título')}<label className="adm-campo"><span>Um ponto por linha</span><textarea rows={5} value={(d.itens || []).join('\n')} onChange={(e) => aoMudar({ itens: e.target.value.split('\n') })} /></label></>;
    case 'video': return <>{campo('titulo', 'Título')}{campo('url', 'Link do YouTube')}</>;
    case 'metodo': return campo('titulo', 'Título');
    case 'sobre': return <>{campo('titulo', 'Título')}{campo('texto', 'Texto', 5)}</>;
    case 'faq': {
      const itens = d.itens || [];
      return (
        <>
          {campo('titulo', 'Título')}
          {itens.map((x, k) => (
            <div key={k} className="adm-item">
              <label className="adm-campo"><span>Pergunta</span><input value={x.p} onChange={(e) => aoMudar({ itens: itens.map((y, n) => (n === k ? { ...y, p: e.target.value } : y)) })} /></label>
              <label className="adm-campo"><span>Resposta</span><textarea rows={2} value={x.r} onChange={(e) => aoMudar({ itens: itens.map((y, n) => (n === k ? { ...y, r: e.target.value } : y)) })} /></label>
              <button className="adm-link" onClick={() => aoMudar({ itens: itens.filter((_, n) => n !== k) })}>Remover pergunta</button>
            </div>
          ))}
          <button className="adm-btn" onClick={() => aoMudar({ itens: [...itens, { p: '', r: '' }] })}>+ Pergunta</button>
        </>
      );
    }
    case 'galeria': return <>{campo('titulo', 'Título')}<Fotos valor={d.fotos || []} pasta={pasta} aoMudar={(fotos) => aoMudar({ fotos })} /></>;
    case 'formulario': return <>{campo('titulo', 'Título')}{campo('texto', 'Texto', 2)}{campo('botao', 'Texto do botão')}</>;
    case 'cta': return <>{campo('titulo', 'Título')}{campo('texto', 'Texto', 2)}{campo('botao', 'Texto do botão')}{campo('mensagem', 'Mensagem que abre no WhatsApp')}</>;
    case 'letreiro': return <><label className="adm-campo"><span>Frases (uma por linha)</span><textarea rows={5} value={(d.itens || []).join('\n')} onChange={(e) => aoMudar({ itens: e.target.value.split('\n') })} /></label>
      <label className="adm-campo"><span>Fundo</span><select value={d.fundo || 'escuro'} onChange={(e) => aoMudar({ fundo: e.target.value })}><option value="escuro">Escuro</option><option value="claro">Claro</option></select></label></>;
    case 'numeros': {
      const itens = d.itens || [];
      return <>{seletorUm}<p className="adm-sub" style={{ margin: 0 }}>Vazio = área, terreno, quartos e vagas do imóvel. Para trocar, preencha abaixo (até 4).</p>
        {[0, 1, 2, 3].map((k) => <div key={k} className="adm-grade2"><input placeholder="Número (ex.: 507)" value={itens[k]?.valor || ''} onChange={(e) => { const a = [...itens]; a[k] = { ...(a[k] || {}), valor: e.target.value }; aoMudar({ itens: a }); }} /><input placeholder="Rótulo (ex.: m² de terreno)" value={itens[k]?.rotulo || ''} onChange={(e) => { const a = [...itens]; a[k] = { ...(a[k] || {}), rotulo: e.target.value }; aoMudar({ itens: a }); }} /></div>)}</>;
    }
    case 'ambientes': {
      const itens = d.itens || [];
      const setI = (k, v) => aoMudar({ itens: itens.map((x, n) => (n === k ? { ...x, ...v } : x)) });
      return <>{campo('titulo', 'Rótulo da seção')}
        {itens.map((x, k) => (
          <div key={k} className="adm-item">
            <div className="adm-item-topo"><b>Aba {k + 1}</b><button onClick={() => aoMudar({ itens: itens.filter((_, n) => n !== k) })}>×</button></div>
            <label className="adm-campo"><span>Título (curto e forte)</span><input placeholder="Ex.: Tudo no mesmo nível." value={x.titulo || ''} onChange={(e) => setI(k, { titulo: e.target.value })} /></label>
            <label className="adm-campo"><span>Texto</span><textarea rows={3} value={x.texto || ''} onChange={(e) => setI(k, { texto: e.target.value })} /></label>
            <FotoUnica valor={x.foto} pasta={pasta} aoMudar={(u) => setI(k, { foto: u })} rotulo="Foto" />
          </div>
        ))}
        <button className="adm-btn" onClick={() => aoMudar({ itens: [...itens, { titulo: '', texto: '', foto: '' }] })}>+ Aba</button></>;
    }
    case 'bairro': {
      const dist = d.distancias || [];
      return <>{seletorUm}{campo('nome', 'Nome do bairro (vazio = o do imóvel)')}{campo('texto', 'Texto', 3)}
        <FotoUnica valor={d.foto} pasta={pasta} aoMudar={(u) => aoMudar({ foto: u })} rotulo="Foto dentro das letras (vazio = capa do imóvel)" />
        <CalcularTempos d={d} im={im} aoMudar={aoMudar} />
        {[0, 1, 2, 3].map((k) => <div key={k} className="adm-grade2"><input placeholder="Lugar (ex.: Centro)" value={dist[k]?.lugar || ''} onChange={(e) => { const a = [...dist]; a[k] = { ...(a[k] || {}), lugar: e.target.value }; aoMudar({ distancias: a }); }} /><input inputMode="numeric" placeholder="Minutos" value={dist[k]?.minutos || ''} onChange={(e) => { const a = [...dist]; a[k] = { ...(a[k] || {}), minutos: e.target.value.replace(/\D/g, '') }; aoMudar({ distancias: a }); }} /></div>)}</>;
    }
    case 'analise_rapida': return <>{seletorUm}{campo('titulo', 'Título')}{campo('texto', 'Texto', 3)}{campo('botao', 'Texto do botão')}<p className="adm-sub" style={{ margin: 0 }}>Quem envia vira lead no Pipeline com renda e entrada no Potencial.</p></>;
    case 'html': return <>{campo('codigo', 'Código HTML (roda isolado do resto da página)', 8)}<label className="adm-campo"><span>Altura em pixels</span><input inputMode="numeric" value={d.altura || 480} onChange={(e) => aoMudar({ altura: e.target.value.replace(/\D/g, '') })} /></label><p className="adm-sub" style={{ margin: 0 }}>Não cole aqui códigos de rastreamento (Pixel, GTM): eles já estão no site e duplicariam os números.</p></>;
    case 'final': return <>{campo('titulo', 'Título')}<FotoUnica valor={d.foto} pasta={pasta} aoMudar={(u) => aoMudar({ foto: u })} rotulo="Foto de fundo (vazio = foto do imóvel)" />{campo('botao', 'Texto do botão')}{campo('mensagem', 'Mensagem que abre no WhatsApp')}</>;
    default: return null;
  }
}

// Tempos de carro pelo Google Maps, a partir do centro do bairro (nunca do endereço do imóvel)
const DESTINOS_PADRAO = ['Centro', 'Shopping Breithaupt', 'Hospital São José', 'Parque Malwee'];
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function CalcularTempos({ d, im, aoMudar }) {
  const [estado, setEstado] = useState('');
  const i = d.codigo ? im.mapa[String(d.codigo).toUpperCase()] : null;
  const bairro = d.nome || i?.bairro || '';
  const cidade = i?.cidade || 'Jaraguá do Sul';
  const calcular = async () => {
    if (!bairro) { setEstado('Escolha o imóvel ou escreva o bairro.'); return; }
    setEstado('Calculando no Google Maps…');
    try {
      const geo = (await import('@/data/bairros-geo.json')).default;
      const ponto = geo[`${semAcento(cidade)}|${semAcento(bairro)}`];
      const lugares = (d.distancias || []).map((x) => x?.lugar).filter(Boolean);
      const r = await chamarFuncao('mapas', { bairro, cidade, destinos: lugares.length ? lugares : DESTINOS_PADRAO, lat: ponto?.[0], lng: ponto?.[1] });
      aoMudar({ distancias: r.itens.filter((x) => x.minutos).map((x) => ({ lugar: x.lugar, minutos: String(x.minutos) })) });
      setEstado(`Pronto. Tempos de carro a partir do centro do bairro ${bairro}, sem trânsito.`);
    } catch (e) { setEstado('Não calculou: ' + e.message); }
  };
  return (
    <div className="adm-campo">
      <span>Tempos de carro (lugares abaixo; vazio = Centro, Shopping, Hospital e Parque Malwee)</span>
      <button type="button" className="adm-btn" onClick={calcular}>Calcular com o Google Maps</button>
      {estado && <small>{estado}</small>}
    </div>
  );
}

function Avulso({ a, pasta, aoMudar }) {
  const c = (k, rot, tipo = 'text') => <label className="adm-campo"><span>{rot}</span><input type={tipo} value={a[k] || ''} onChange={(e) => aoMudar({ [k]: e.target.value })} /></label>;
  return (
    <>
      {c('titulo', 'Título')}
      <div className="adm-grade">{c('bairro', 'Bairro')}{c('cidade', 'Cidade')}{c('preco', 'Preço (R$)', 'number')}{c('area', 'Área (m²)', 'number')}{c('quartos', 'Quartos', 'number')}{c('suites', 'Suítes', 'number')}{c('vagas', 'Vagas', 'number')}</div>
      <Fotos valor={a.fotos || []} pasta={pasta} aoMudar={(fotos) => aoMudar({ fotos })} />
    </>
  );
}

async function subir(arquivo, pasta) {
  const p = await processarFoto(arquivo, 'nenhuma');
  const base = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const tipo = p.ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const a = await sb().storage.from(BUCKET).upload(`${base}.${p.ext}`, p.grande, { contentType: tipo, cacheControl: '31536000' });
  if (a.error) throw a.error;
  const b = await sb().storage.from(BUCKET).upload(`${base}-p.${p.ext}`, p.pequena, { contentType: tipo, cacheControl: '31536000' });
  if (b.error) throw b.error;
  return urlPublica(`${base}.${p.ext}`);
}

function Fotos({ valor, pasta, aoMudar }) {
  const [prog, setProg] = useState('');
  const enviar = async (lista) => {
    let atuais = [...valor];
    for (let n = 0; n < lista.length; n++) {
      setProg(`Enviando foto ${n + 1} de ${lista.length}…`);
      try { atuais = [...atuais, await subir(lista[n], pasta)]; aoMudar(atuais); } catch (e) { setProg(`Erro: ${e.message}`); }
    }
    setProg('');
  };
  return (
    <div className="adm-campo">
      <span>Fotos</span>
      <div className="adm-fotos">
        {valor.map((u, k) => (
          <figure key={u}><img src={u} alt="" />{k === 0 && <span className="adm-capa">Capa</span>}
            <figcaption><button onClick={() => { const a = [...valor]; const [x] = a.splice(k, 1); a.unshift(x); aoMudar(a); }} title="Usar como capa">★</button><button onClick={() => aoMudar(valor.filter((x) => x !== u))} title="Remover">×</button></figcaption>
          </figure>
        ))}
      </div>
      <input type="file" accept="image/*" multiple onChange={(e) => enviar([...e.target.files])} />
      {prog && <small>{prog}</small>}
    </div>
  );
}

function FotoUnica({ valor, pasta, aoMudar, rotulo }) {
  const [prog, setProg] = useState('');
  return (
    <div className="adm-campo">
      <span>{rotulo}</span>
      {valor && <div className="adm-foto-unica" style={{ backgroundImage: `url(${valor})` }}><button onClick={() => aoMudar('')}>Remover</button></div>}
      <input type="file" accept="image/*" onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        setProg('Enviando…');
        try { aoMudar(await subir(f, pasta)); setProg(''); } catch (err) { setProg(`Erro: ${err.message}`); }
      }} />
      {prog && <small>{prog}</small>}
    </div>
  );
}

// Escolha do lead por busca: digita nome ou telefone, aparecem até 8 resultados.
function BuscaLead({ leads, valor, aoMudar }) {
  const [q, setQ] = useState('');
  const escolhido = leads.find((l) => l.id === valor);
  const sem = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const termo = sem(q.trim());
  const dig = q.replace(/\D/g, '');
  const achados = termo.length < 2 ? [] : leads.filter((l) => sem(l.nome).includes(termo) || (dig.length >= 3 && String(l.whatsapp || '').includes(dig))).slice(0, 8);
  const rotulo = (l) => `${l.nome || 'Sem nome'}${l.termometro != null ? ` · ${l.termometro}` : ''}${l.whatsapp ? ` · ${fone(l.whatsapp)}` : ''}`;
  return (
    <div className="adm-campo"><span>Para qual lead</span>
      {escolhido ? (
        <div className="lp-lead-ok"><b>{rotulo(escolhido)}</b><button type="button" className="adm-link" onClick={() => { aoMudar(''); setQ(''); }}>trocar</button></div>
      ) : (
        <>
          <input autoFocus placeholder="Digite o nome ou o telefone do lead" value={q} onChange={(e) => setQ(e.target.value)} />
          {termo.length >= 2 && (
            <div className="lp-lead-res">
              {achados.length ? achados.map((l) => <button type="button" key={l.id} onClick={() => aoMudar(l.id)}>{rotulo(l)}</button>) : <small className="adm-sub">Nenhum lead com esse nome ou telefone.</small>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
