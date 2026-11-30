'use client';
// Blog: lista, edição, prévia e aprovação dos artigos. Nada vai ao ar sem "Aprovar e publicar".
// O site puxa os artigos publicados no build (a cada 30 min, das 7h às 22h).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { renderizar, textoPuro } from '@/lib/markdown';
import { CATEGORIAS } from '@/lib/artigos';
import { SITE } from '@/lib/site';
import { chamarFuncao } from '@/lib/admin/ia';

const STATUS = { rascunho: 'Rascunho', revisao: 'Para revisar', publicado: 'Publicado', arquivado: 'Arquivado' };
const slugify = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const faqTexto = (faq) => (faq || []).map((f) => `P: ${f.p}\nR: ${f.r}`).join('\n\n');
const faqLer = (t) => String(t || '').split(/\n\s*\n/).map((b) => ({ p: (b.match(/P:\s*(.+)/) || [])[1]?.trim(), r: (b.match(/R:\s*([\s\S]+)/) || [])[1]?.trim() })).filter((f) => f.p && f.r);
const fontesTexto = (f) => (f || []).map((x) => (x.u ? `${x.t} | ${x.u}` : x.t)).join('\n');
const fontesLer = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [a, b] = l.split('|').map((x) => x.trim()); return b ? { t: a, u: b } : { t: a }; });
const dataC = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');

export default function Artigos() {
  const [lista, setLista] = useState(null);
  const [aberto, setAberto] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(async () => {
    const { data, error } = await sb().from('artigos').select('id, slug, titulo, status, categoria, publicado_em, atualizado_em').order('atualizado_em', { ascending: false });
    if (error) setErro(error.message); else setLista(data || []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  if (aberto) return <Editor id={aberto === 'novo' ? null : aberto} aoFechar={() => { setAberto(null); carregar(); }} />;
  const revisar = (lista || []).filter((a) => a.status === 'revisao').length;
  return (
    <section className="adm-pagina">
      <div className="adm-cabeca">
        <div><h1>Blog</h1><p className="adm-sub">{revisar ? `${revisar} artigo${revisar > 1 ? 's' : ''} esperando a sua revisão.` : 'Artigos do site. Só vai ao ar o que você aprovar.'}</p></div>
        <div className="adm-acoes"><button className="adm-btn adm-primario" onClick={() => setAberto('novo')}>+ Novo artigo</button></div>
      </div>
      {erro && <p className="adm-erro">{erro}</p>}
      {!lista ? <p className="adm-sub">Carregando…</p> : !lista.length ? <p className="adm-sub">Nenhum artigo ainda.</p> : (
        <ul className="adm-lista">
          {lista.map((a) => (
            <li key={a.id} className="adm-item" onClick={() => setAberto(a.id)} style={{ cursor: 'pointer' }}>
              <div className="adm-item-topo">
                <b>{a.titulo}</b>
                <span className={`adm-tag${a.status === 'revisao' ? ' adm-atrasada' : ''}`}>{STATUS[a.status] || a.status}</span>
              </div>
              <span className="adm-info">{CATEGORIAS[a.categoria] || 'Sem categoria'} · {a.status === 'publicado' ? `no ar desde ${dataC(a.publicado_em)}` : `editado em ${dataC(a.atualizado_em)}`}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="adm-nota">Depois de aprovar, o artigo entra no site em cerca de 3 minutos. Antes de aprovar, acrescente um detalhe que só quem conhece o imóvel ou o bairro sabe: é isso que faz o Google e as IAs confiarem no texto.</p>
    </section>
  );
}

function Editor({ id, aoFechar }) {
  const [f, setF] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState('editar');
  useEffect(() => {
    if (!id) { setF({ titulo: '', slug: '', resumo: '', resposta: '', corpo: '', categoria: 'guia-de-compra', bairro: '', palavra_chave: '', whatsapp_msg: '', faqT: '', fontesT: '', relT: '', status: 'rascunho' }); return; }
    sb().from('artigos').select('*').eq('id', id).single().then(({ data, error }) => {
      if (error) return setErro(error.message);
      setF({ ...data, faqT: faqTexto(data.faq), fontesT: fontesTexto(data.fontes), relT: (data.relacionados || []).join(', ') });
    });
  }, [id]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const previa = useMemo(() => (f ? renderizar(f.corpo) : null), [f?.corpo]);
  if (!f) return <section className="adm-pagina"><p className="adm-sub">{erro || 'Carregando…'}</p></section>;
  const palavras = textoPuro(f.corpo).split(' ').filter(Boolean).length;

  const salvar = async (status) => {
    setOcupado(true); setErro('');
    const agora = new Date().toISOString();
    const reg = {
      titulo: f.titulo.trim(), slug: slugify(f.slug || f.titulo), resumo: f.resumo.trim(), resposta: f.resposta.trim(), corpo: f.corpo,
      categoria: f.categoria || null, bairro: f.bairro?.trim() || null, palavra_chave: f.palavra_chave?.trim() || null, whatsapp_msg: f.whatsapp_msg?.trim() || null,
      faq: faqLer(f.faqT), fontes: fontesLer(f.fontesT), relacionados: String(f.relT || '').split(',').map((s) => s.trim()).filter(Boolean),
      status, atualizado_em: agora,
      ...(status === 'publicado' ? { revisado_em: agora, publicado_em: f.publicado_em || agora } : {}),
    };
    if (!reg.titulo || !reg.slug) { setOcupado(false); return setErro('Preencha o título.'); }
    if (status === 'publicado' && (!reg.resumo || !reg.resposta)) { setOcupado(false); return setErro('Antes de publicar, preencha o resumo (descrição do Google) e a resposta curta do topo.'); }
    const q = id ? sb().from('artigos').update(reg).eq('id', id) : sb().from('artigos').insert(reg);
    const { error } = await q;
    setOcupado(false);
    if (error) return setErro(error.message);
    // Publicado, alterado ou tirado do ar: atualiza o site na hora (sem esperar o agendamento)
    if (status !== 'rascunho' || f.status === 'publicado') await chamarFuncao('publicar', { motivo: `artigo ${reg.slug}` }).catch(() => {});
    aoFechar();
  };

  return (
    <section className="adm-pagina">
      <div className="adm-cabeca">
        <div><button className="adm-link" onClick={aoFechar}>← Blog</button><h1>{f.titulo || 'Novo artigo'}</h1>
          <p className="adm-sub">{STATUS[f.status]} · {palavras} palavras{f.status === 'publicado' ? <> · <a href={`${SITE.dominio}/blog/${f.slug}/`} target="_blank" rel="noopener">ver no site</a></> : null}</p></div>
      </div>
      <div className="adm-subabas">
        <button className={aba === 'editar' ? 'on' : ''} onClick={() => setAba('editar')}>Editar</button>
        <button className={aba === 'previa' ? 'on' : ''} onClick={() => setAba('previa')}>Prévia</button>
      </div>
      {aba === 'editar' ? (<>
        <label className="adm-campo"><span>Título (H1, com a palavra-chave no começo)</span><input value={f.titulo} onChange={set('titulo')} /></label>
        <div className="adm-grade2">
          <label className="adm-campo"><span>Endereço (/blog/…)</span><input value={f.slug} placeholder={slugify(f.titulo)} onChange={set('slug')} /></label>
          <label className="adm-campo"><span>Categoria</span><select value={f.categoria || ''} onChange={set('categoria')}>{Object.entries(CATEGORIAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label className="adm-campo"><span>Bairro (mostra imóveis dele no fim)</span><input value={f.bairro || ''} onChange={set('bairro')} /></label>
          <label className="adm-campo"><span>Palavra-chave principal</span><input value={f.palavra_chave || ''} onChange={set('palavra_chave')} /></label>
        </div>
        <label className="adm-campo"><span>Resposta curta do topo (2 frases que respondem a pergunta do título)</span><textarea rows={3} value={f.resposta || ''} onChange={set('resposta')} /></label>
        <label className="adm-campo"><span>Resumo para o Google (até 155 caracteres · {String(f.resumo || '').length})</span><textarea rows={2} value={f.resumo || ''} onChange={set('resumo')} /></label>
        <label className="adm-campo"><span>Texto. Use ## para subtítulos (de preferência em forma de pergunta), | para tabelas e, numa linha própria: [[imoveis bairro="Centro" max=800000]], [[calculadora]], [[whats Quero ver opções no Centro]]</span>
          <textarea rows={24} value={f.corpo} onChange={set('corpo')} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }} /></label>
        <label className="adm-campo"><span>Perguntas frequentes (P: pergunta, R: resposta, separadas por uma linha em branco)</span><textarea rows={8} value={f.faqT} onChange={set('faqT')} /></label>
        <label className="adm-campo"><span>Fontes (uma por linha: Título | link)</span><textarea rows={4} value={f.fontesT} onChange={set('fontesT')} /></label>
        <div className="adm-grade2">
          <label className="adm-campo"><span>Artigos relacionados (endereços separados por vírgula)</span><input value={f.relT} onChange={set('relT')} /></label>
          <label className="adm-campo"><span>Mensagem do botão de WhatsApp</span><input value={f.whatsapp_msg || ''} placeholder={`Olá, Anderson! Li "${f.titulo}" no seu site…`} onChange={set('whatsapp_msg')} /></label>
        </div>
      </>) : (
        <div className="adm-previa" style={{ background: '#fff', padding: 24, borderRadius: 10, maxWidth: 780 }}>
          <h1 style={{ fontSize: 26 }}>{f.titulo}</h1>
          <p style={{ fontSize: 18, color: '#444' }}>{f.resposta}</p>
          <div className="art-corpo">{previa.blocos.map((b, k) => b.tipo === 'html'
            ? <div key={k} dangerouslySetInnerHTML={{ __html: b.html }} />
            : <p key={k} className="adm-nota" style={{ border: '1px dashed #bbb', padding: 10 }}>{b.tipo === 'imoveis' ? `[Cards de imóveis: ${JSON.stringify(b.filtro)}]` : b.tipo === 'calculadora' ? '[Calculadora de custos]' : `[Botão de WhatsApp: ${b.texto}]`}</p>)}</div>
          {faqLer(f.faqT).length > 0 && <><h2>Perguntas frequentes</h2>{faqLer(f.faqT).map((q) => <details key={q.p} className="lp-faq"><summary>{q.p}</summary><p>{q.r}</p></details>)}</>}
        </div>
      )}
      {erro && <p className="adm-erro">{erro}</p>}
      <div className="adm-acoes" style={{ position: 'sticky', bottom: 0, background: 'var(--adm-fundo, #fff)', padding: '12px 0' }}>
        <button className="adm-btn" disabled={ocupado} onClick={() => salvar(f.status === 'publicado' ? 'publicado' : 'rascunho')}>{f.status === 'publicado' ? 'Salvar alterações' : 'Salvar rascunho'}</button>
        {f.status !== 'publicado' && <button className="adm-btn adm-primario" disabled={ocupado} onClick={() => salvar('publicado')}>Aprovar e publicar</button>}
        {f.status === 'publicado' && <button className="adm-btn" disabled={ocupado} onClick={() => salvar('arquivado')}>Tirar do ar</button>}
      </div>
    </section>
  );
}
