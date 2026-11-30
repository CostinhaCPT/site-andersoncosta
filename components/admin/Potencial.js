'use client';
// Potencial de compra na ficha do negócio: capacidade (crédito) + interesse, saídas legais e imóveis que cabem.
// Uso interno: nada disso vai para o cliente. Dados guardados em leads.campos.potencial.
import { useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { SITE } from '@/lib/site';
import { BANCOS, ATUALIZADO } from '@/lib/financiamento';
import { calcular, interesse, quadrante, resumoCorrespondente, brl, REGIMES, RESTRICAO } from '@/lib/admin/potencial';

export default function Potencial({ f, setF, visitas = 0 }) {
  const d = f.campos?.potencial || {};
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF({ ...f, campos: { ...(f.campos || {}), potencial: { ...d, [k]: v, atualizado_em: new Date().toISOString() } } });
  };
  const [bancos, setBancos] = useState(BANCOS);
  const [atualizado, setAtualizado] = useState(ATUALIZADO);
  const [alvo, setAlvo] = useState(null);
  const [cabem, setCabem] = useState([]);
  const [copiado, setCopiado] = useState('');

  useEffect(() => {
    sb().from('config').select('valor').eq('chave', 'credito').maybeSingle().then(({ data }) => {
      if (data?.valor?.bancos?.length) { setBancos(data.valor.bancos); setAtualizado(data.valor.atualizado || ATUALIZADO); }
    });
  }, []);
  const codigo = String(f.imovel_codigo || '').trim().toUpperCase();
  useEffect(() => {
    if (!codigo) { setAlvo(null); return; }
    sb().from('imoveis').select('codigo,titulo,preco,aceita_financiamento,slug').eq('codigo', codigo).maybeSingle().then(({ data }) => setAlvo(data || null));
  }, [codigo]);

  const valorNeg = Number(String(f.valorTxt ?? f.valor ?? '').replace(/\D/g, '')) || null;
  const alvoObj = alvo?.preco ? { preco: Number(alvo.preco), codigo: alvo.codigo, aceita_financiamento: alvo.aceita_financiamento }
    : d.alvo ? { preco: d.alvo } : valorNeg ? { preco: valorNeg } : null;
  const r = useMemo(() => calcular(d, { bancos, alvo: alvoObj }), [JSON.stringify(d), JSON.stringify(bancos), JSON.stringify(alvoObj)]);
  const int = interesse(f, visitas);

  useEffect(() => {
    if (r.incompleto || !r.teto) { setCabem([]); return; }
    sb().from('imoveis').select('codigo,titulo,preco,bairro,slug').in('status', ['disponivel', 'reservado']).eq('preco_visivel', true)
      .lte('preco', r.teto).gte('preco', Math.round(r.teto * 0.7)).neq('aceita_financiamento', false).order('preco', { ascending: false }).limit(4)
      .then(({ data }) => setCabem(data || []));
  }, [r.teto, r.incompleto]);

  const copiar = async () => {
    try { await navigator.clipboard.writeText(resumoCorrespondente(f, d, r)); setCopiado('Copiado. Cole no WhatsApp do correspondente.'); }
    catch { setCopiado('Não consegui copiar. Selecione o texto e copie à mão.'); }
  };
  const salvarTaxas = async () => {
    const valor = { bancos, atualizado: new Date().toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }) };
    const { error } = await sb().from('config').upsert({ chave: 'credito', valor, atualizado_em: new Date().toISOString() });
    setCopiado(error ? 'Não salvou as taxas: ' + error.message : 'Taxas salvas.');
    if (!error) setAtualizado(valor.atualizado);
  };
  const cor = r.incompleto ? 't-frio' : r.faixa[0] === 'pronto' ? 't-quente' : r.faixa[0] === 'ajuste' ? 't-morno' : 't-gelado';

  return (
    <div className="adm-bloco adm-potencial">
      <div className="adm-cabeca">
        <h2>Potencial de compra</h2>
        <div className="pot-notas">
          <span className={`adm-termo grande ${cor}`} title="Capacidade: se consegue comprar">{r.incompleto ? '?' : r.nota} capacidade</span>
          <span className="adm-termo grande t-frio" title="Interesse: se quer comprar agora">{int} interesse</span>
        </div>
      </div>
      <p className="adm-sub">Uso interno: a Lu só pergunta e guarda, nunca dá resposta de crédito ao cliente. {quadrante(r.incompleto ? null : r.nota, int)}</p>

      <div className="adm-grade2">
        <label className="adm-campo"><span>Renda bruta da família (R$/mês)</span><input inputMode="numeric" placeholder="15.000" value={d.renda || ''} onChange={set('renda')} /></label>
        <label className="adm-campo"><span>Soma renda com quem? (opcional)</span><input placeholder="Ex.: esposa" value={d.compoe || ''} onChange={set('compoe')} /></label>
        <label className="adm-campo"><span>Parcelas que já paga (R$/mês)</span><input inputMode="numeric" placeholder="carro, empréstimo, cartão parcelado" value={d.dividas || ''} onChange={set('dividas')} /></label>
        <label className="adm-campo"><span>Entrada em dinheiro (R$)</span><input inputMode="numeric" value={d.entrada || ''} onChange={set('entrada')} /></label>
        <label className="adm-campo"><span>Saldo de FGTS (R$)</span><input inputMode="numeric" value={d.fgts || ''} onChange={set('fgts')} /></label>
        <label className="adm-campo"><span>Idade de quem vai financiar (o mais velho)</span><input inputMode="numeric" value={d.idade || ''} onChange={set('idade')} /></label>
        <label className="adm-campo"><span>Como ganha</span><select value={d.regime || ''} onChange={set('regime')}><option value="">Não sei ainda</option>{REGIMES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="adm-campo"><span>Nome no SPC/Serasa</span><select value={d.restricao || ''} onChange={set('restricao')}><option value="">Não sei ainda</option>{RESTRICAO.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        {!codigo && <label className="adm-campo"><span>Valor do imóvel que quer (R$)</span><input inputMode="numeric" value={d.alvo || ''} onChange={set('alvo')} /></label>}
      </div>
      <div className="adm-checks">
        <label className="adm-check"><input type="checkbox" checked={!!d.fgts_direito} onChange={set('fgts_direito')} /> Tem direito ao FGTS (3 anos de carteira somados e sem imóvel na cidade)</label>
      </div>

      {r.incompleto ? <p className="adm-sub">Preencha a renda para calcular.</p> : (
        <div className="pot-res">
          <div className="linha"><span>Teto de imóvel hoje</span><b className="num">{brl(r.teto)}</b></div>
          <div className="linha"><span>O que limita</span><b>{r.limitante === 'renda' ? 'a renda (parcela de até 30%)' : 'a entrada (banco financia até 80%)'}</b></div>
          <div className="linha"><span>Parcela máxima</span><b className="num">{brl(r.parcelaMax)} · {Math.round(r.prazoMeses / 12)} anos · {r.banco} {String(r.taxa).replace('.', ',')}% + TR</b></div>
          {r.alvo && <>
            <div className="linha"><span>Imóvel {r.alvo.codigo || 'desejado'}</span><b className="num">{brl(r.alvo.preco)} {r.alvo.cobre ? '· cabe' : '· não cabe hoje'}</b></div>
            {!r.alvo.cobre && r.alvo.faltaEntrada > 0 && <div className="linha"><span>Faltam de recursos próprios</span><b className="num">{brl(r.alvo.faltaEntrada)}</b></div>}
            {!r.alvo.cobre && r.alvo.faltaRenda > 0 && <div className="linha"><span>Renda necessária</span><b className="num">{brl(r.alvo.rendaNecessaria)}</b></div>}
          </>}
          <p className={`pot-faixa ${cor}`}><b>{r.faixa[1]}</b>{r.falta.length ? ` · falta saber: ${r.falta.join(', ')}` : ''}</p>
          <h3>Saídas</h3>
          <ul className="pot-saidas">{r.saidas.map((s) => <li key={s}>{s}</li>)}</ul>
          {cabem.length > 0 && <>
            <h3>Imóveis do catálogo que cabem no perfil</h3>
            <ul className="pot-cabem">{cabem.map((i) => <li key={i.codigo}><a href={`${SITE.dominio}/imovel/${i.slug}/`} target="_blank" rel="noopener">{i.codigo}</a> {i.titulo} · {i.bairro} · <b>{brl(Number(i.preco))}</b></li>)}</ul>
          </>}
          <div className="adm-acoes">
            {r.teto > 0 && Number(f.faixa_max) !== r.teto && <button type="button" className="adm-btn" onClick={() => setF({ ...f, faixa_max: r.teto })}>Usar {brl(r.teto)} como valor máximo</button>}
          </div>
          <div className="adm-travas">
            <b>Correspondente bancário</b>
            <label className="adm-check"><input type="checkbox" checked={!!d.autorizou} onChange={set('autorizou')} /> O cliente autorizou compartilhar estes dados com o correspondente para a análise de crédito (LGPD)</label>
            <button type="button" className="adm-btn adm-primario" disabled={!d.autorizou} onClick={copiar}>Copiar resumo para o correspondente</button>
            {r.nota < 45 && <p className="adm-sub">Pela estimativa, este cliente ainda não tem perfil. Antes de mandar, trabalhe as saídas acima.</p>}
          </div>
        </div>
      )}
      {copiado && <p className="adm-msg">{copiado}</p>}
      <details className="pot-taxas">
        <summary>Taxas usadas ({atualizado}) e regras</summary>
        <p className="adm-sub">Parcela de até 30% da renda bruta menos as parcelas atuais, 7% dela reservados para seguros e tarifa. Banco financia até 80% (SAC), prazo de até 35 anos limitado a 80 anos e 6 meses no fim do contrato, 3,5% do preço reservados para ITBI e cartório. É estimativa: quem aprova é o banco.</p>
        <div className="pot-bancos">{bancos.map((b, k) => (
          <label key={b.id || b.nome} className="adm-campo"><span>{b.nome} (% ao ano + TR)</span>
            <input inputMode="decimal" value={String(b.taxa).replace('.', ',')} onChange={(e) => { const n = [...bancos]; n[k] = { ...b, taxa: Number(e.target.value.replace(',', '.')) || 0 }; setBancos(n); }} /></label>
        ))}</div>
        <button type="button" className="adm-btn" onClick={salvarTaxas}>Salvar taxas</button>
      </details>
    </div>
  );
}
