'use client';
// Busca inteligente: o lead descreve o que procura com as próprias palavras, recebe 2 ou 3 imóveis com o porquê
// e pode pedir a curadoria completa (nome e WhatsApp; renda e entrada opcionais, por faixa).
import { useState } from 'react';
import Link from 'next/link';
import { SITE } from '@/lib/site';
import { evento, origem } from '@/lib/whats';
import { brl, miniatura } from '@/lib/format';

const API = `${SITE.supabaseUrl}/functions/v1/busca`;
const EXEMPLO = 'Ex.: Quero uma casa ampla com 3 quartos, de preferência suíte com closet. Temos cachorro, então preciso de quintal. Se não tiver piscina, quero espaço para construir uma.';
const RENDA = [['', 'Prefiro não dizer agora'], ['ate_5k', 'Até R$ 5.000'], ['5k_10k', 'R$ 5.000 a R$ 10.000'], ['10k_20k', 'R$ 10.000 a R$ 20.000'], ['20k_mais', 'Acima de R$ 20.000']];
const ENTRADA = [['', 'Prefiro não dizer agora'], ['sem_entrada', 'Ainda não tenho entrada'], ['ate_50k', 'Até R$ 50.000'], ['50k_150k', 'R$ 50.000 a R$ 150.000'], ['150k_300k', 'R$ 150.000 a R$ 300.000'], ['300k_mais', 'Acima de R$ 300.000'], ['a_vista', 'Vou comprar à vista']];

async function chamar(body) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || 'Não consegui buscar agora. Tente de novo em instantes.');
  return j;
}

export default function BuscaInteligente({ titulo = 'Me conta o que você procura', compacta = false }) {
  const [texto, setTexto] = useState('');
  const [res, setRes] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ nome: '', whatsapp: '', renda_faixa: '', entrada_faixa: '', aceite: false });
  const [enviando, setEnviando] = useState(false);
  const [pronto, setPronto] = useState(null);

  const buscar = async (e) => {
    e.preventDefault(); setErro(''); setRes(null); setForm(false); setPronto(null); setCarregando(true);
    try {
      const j = await chamar({ acao: 'buscar', texto, origem: { ...origem(), pagina: window.location.pathname } });
      setRes(j);
      evento('busca_inteligente', { content_category: 'busca', resultados: j.imoveis?.length || 0 });
    } catch (x) { setErro(x.message); }
    setCarregando(false);
  };
  const pedir = async (e) => {
    e.preventDefault(); setErro(''); setEnviando(true);
    try {
      const j = await chamar({ acao: 'pedir', id: res.id, chave: res.chave, ...f });
      setPronto(j);
      evento('curadoria_request', { content_category: 'curadoria', origem_form: 'busca_inteligente' }, { nome: f.nome, telefone: f.whatsapp });
    } catch (x) { setErro(x.message); }
    setEnviando(false);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const primeiro = (f.nome || '').trim().split(/\s+/)[0];

  return (
    <div className={'bi' + (compacta ? ' bi-compacta' : '')}>
      <form onSubmit={buscar} className="bi-busca">
        <label htmlFor="bi-texto"><b>{titulo}</b><span>Escreva do seu jeito, como falaria comigo. Eu separo o que combina.</span></label>
        <textarea id="bi-texto" rows={compacta ? 3 : 4} maxLength={900} placeholder={EXEMPLO} value={texto} onChange={(e) => setTexto(e.target.value)} required minLength={12} />
        <button className="btn btn-escuro" disabled={carregando || texto.trim().length < 12}>{carregando ? 'Procurando os imóveis certos…' : 'Encontrar meus imóveis'}</button>
      </form>
      {erro && <p className="bi-erro" role="alert">{erro}</p>}

      {res && (
        <div className="bi-res" aria-live="polite">
          {res.fora ? <p className="muted">{res.mensagem}</p> : <>
            {res.resumo && <p className="bi-entendi"><span>Entendi:</span> {res.resumo}</p>}
            {res.imoveis?.length ? (
              <div className="bi-cards">
                {res.imoveis.map((i) => (
                  <Link key={i.codigo} href={`/imovel/${i.slug}/`} className="bi-card">
                    <span className="bi-foto" style={{ backgroundImage: `url(${miniatura(i.foto)})` }} />
                    <span className="bi-info">
                      <small>{i.bairro}{i.preco ? <b className="num">{brl(i.preco)}</b> : null}</small>
                      <b>{i.titulo}</b>
                      {i.motivos?.length > 0 && <span className="bi-motivos">Combina com você: {i.motivos.join(' · ')}</span>}
                    </span>
                  </Link>
                ))}
              </div>
            ) : <p className="muted">Não achei nada que feche com tudo isso na carteira de hoje. É justamente aí que a curadoria ajuda: eu procuro também fora do site.</p>}

            {!pronto && !form && (
              <div className="bi-cta">
                <div><b>Quer que eu escolha os 3 certos para você?</b><span>Com a análise de compra de cada um: preço comparado ao bairro, simulação de financiamento e o que cada imóvel tem de melhor. É gratuito.</span></div>
                <button type="button" className="btn btn-escuro" onClick={() => setForm(true)}>Quero minha curadoria</button>
              </div>
            )}
            {!pronto && form && (
              <form onSubmit={pedir} className="bi-form box">
                <h3>Para onde eu mando a sua curadoria?</h3>
                <div className="duas">
                  <div className="campo"><label htmlFor="bi-n">Nome</label><input id="bi-n" required autoComplete="name" placeholder="Ex.: Mariana Souza" value={f.nome} onChange={set('nome')} /></div>
                  <div className="campo"><label htmlFor="bi-w">WhatsApp</label><input id="bi-w" required inputMode="tel" autoComplete="tel" placeholder="(47) 9...." value={f.whatsapp} onChange={set('whatsapp')} /></div>
                </div>
                <p className="bi-dica">Opcional: com renda e entrada eu já te mando a simulação de financiamento junto.</p>
                <div className="duas">
                  <div className="campo"><label htmlFor="bi-r">Renda da família</label><select id="bi-r" value={f.renda_faixa} onChange={set('renda_faixa')}>{RENDA.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
                  <div className="campo"><label htmlFor="bi-e">Entrada</label><select id="bi-e" value={f.entrada_faixa} onChange={set('entrada_faixa')}>{ENTRADA.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
                </div>
                <label className="bi-aceite"><input type="checkbox" required checked={f.aceite} onChange={set('aceite')} /> Quero receber a curadoria e falar sobre ela pelo WhatsApp. Uso seus dados só para este atendimento, conforme a <Link href="/politica-de-privacidade/">política de privacidade</Link>.</label>
                <button className="btn btn-escuro btn-full" disabled={enviando}>{enviando ? 'Enviando…' : 'Receber minha curadoria'}</button>
              </form>
            )}
            {pronto && (
              <div className="bi-pronto box">
                <b>Pronto{primeiro ? `, ${primeiro}` : ''}.</b>
                <p>Em até {pronto.minutos || 30} minutos a sua curadoria chega no seu WhatsApp. Para eu já te reconhecer por lá, me mande um oi agora.</p>
                <a className="btn btn-escuro" href={pronto.wa} target="_blank" rel="noopener">Abrir o WhatsApp</a>
              </div>
            )}
          </>}
        </div>
      )}
    </div>
  );
}
