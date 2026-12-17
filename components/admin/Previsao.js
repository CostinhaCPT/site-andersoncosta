'use client';
// Negócios na mesa: volume em negociação, comissão bruta e líquida (imposto e fee descontados) e previsão de fechamento.
// O valor de cada negócio vem do imóvel de interesse do lead; a chance vem da etapa ajustada pelo termômetro.
import { useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { brl, baixarCsv, rotuloEtapa, ETAPAS_CAPTACAO } from '@/lib/admin/crm';
import { ETAPAS } from '@/lib/admin/opcoes';
import { AJUSTES_PADRAO, FONTES, calcular, mesRotulo } from '@/lib/admin/previsao';

const FECHADAS = ['perdido', 'venda'];
const pctTxt = (v) => `${Math.round(v * 100)}%`;
const dataCurta = (d) => d.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '');

export default function Previsao({ aoAbrirNegocio }) {
  const [leads, setLeads] = useState(null);
  const [precos, setPrecos] = useState({});
  const [aj, setAj] = useState(AJUSTES_PADRAO);
  const [erro, setErro] = useState('');
  const [f, setF] = useState({ horizonte: '12', funil: 'compra', termo: '0', valor: 'com' });
  const [verTodos, setVerTodos] = useState(false);
  const [editando, setEditando] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const c = sb();
        const [{ data: ls, error }, { data: cfg }] = await Promise.all([
          c.from('leads').select('id,nome,titulo,etapa,funil,valor,comissao_pct,imovel_codigo,imoveis_interesse,faixa_max,termometro,prazo_compra,nao_contatar,ultima_atividade')
            .not('etapa', 'in', `(${FECHADAS.join(',')})`).limit(2000),
          c.rpc('previsao_ajustes', { p_valor: null }),
        ]);
        if (error) throw error;
        if (cfg) setAj({ ...AJUSTES_PADRAO, ...cfg });
        const abertos = (ls || []).filter((l) => !l.nao_contatar);
        const cods = [...new Set(abertos.flatMap((l) => [l.imovel_codigo, ...(l.imoveis_interesse || [])]).filter(Boolean).map((x) => String(x).toUpperCase()))];
        const mapa = {};
        for (let i = 0; i < cods.length; i += 200) {
          const { data: ims } = await c.from('imoveis').select('codigo,titulo,bairro,tipo,preco,status,slug').in('codigo', cods.slice(i, i + 200));
          for (const im of ims || []) mapa[im.codigo] = im;
        }
        setPrecos(mapa); setLeads(abertos);
      } catch (e) { setErro('Não carregou: ' + e.message); }
    })();
  }, []);

  const todos = useMemo(() => (leads || []).map((l) => calcular(l, precos, aj)), [leads, precos, aj]);
  const lista = useMemo(() => {
    const limite = f.horizonte === 'tudo' ? Infinity : Date.now() + Number(f.horizonte) * 30.4 * 864e5;
    return todos.filter((n) => (f.funil === 'todos' || (n.funil || 'compra') === f.funil)
      && (Number(n.termometro) || 0) >= Number(f.termo)
      && (f.valor === 'todos' || n.valor_calc > 0)
      && n.fecha.getTime() <= limite)
      .sort((a, b) => b.ponderada - a.ponderada);
  }, [todos, f]);

  if (erro) return <section className="adm-pagina"><h1>Negócios</h1><p className="adm-erro">{erro}</p></section>;
  if (!leads) return <section className="adm-pagina"><h1>Negócios</h1><p className="adm-sub">Somando os negócios…</p></section>;

  const soma = (k) => lista.reduce((s, n) => s + n[k], 0);
  const comValor = lista.filter((n) => n.valor_calc > 0).length;
  const em90 = lista.filter((n) => n.fecha.getTime() <= Date.now() + 90 * 864e5).reduce((s, n) => s + n.ponderada, 0);
  const kpis = [
    ['Negócios na mesa', String(lista.length), `${comValor} com valor`],
    ['Volume em negociação', brl(soma('valor_calc')), 'soma dos imóveis'],
    ['Comissão bruta possível', brl(soma('bruta')), `${aj.comissao_pct}% padrão`],
    ['Comissão líquida possível', brl(soma('liquida')), `menos ${aj.imposto_pct}% de imposto e ${aj.fee_pct}% de fee`],
    ['Previsão líquida', brl(soma('ponderada')), 'pela chance de cada negócio', true],
    ['Próximos 90 dias', brl(em90), 'previsão líquida'],
  ];

  const etapas = (f.funil === 'captacao' ? ETAPAS_CAPTACAO : f.funil === 'compra' ? ETAPAS : [...ETAPAS, ...ETAPAS_CAPTACAO]).filter(([v]) => !FECHADAS.includes(v));
  const porEtapa = etapas.map(([v, r]) => {
    const g = lista.filter((n) => n.etapa === v);
    return { chave: v, rotulo: r, n: g.length, valor: g.reduce((s, n) => s + n.valor_calc, 0), ponderada: g.reduce((s, n) => s + n.ponderada, 0) };
  }).filter((x) => x.n);
  const meses = {};
  for (const n of lista) meses[n.mes] = (meses[n.mes] || 0) + n.ponderada;
  const porMes = Object.keys(meses).sort().slice(0, 12).map((m) => ({ chave: m, rotulo: mesRotulo(m), valor: meses[m] }));

  const exportar = () => baixarCsv('negocios-previsao.csv', lista, [
    ['nome', 'Cliente'], [(n) => rotuloEtapa(n.etapa), 'Etapa'], [(n) => n.imovel ? `${n.imovel.tipo || ''} ${n.imovel.bairro || ''} (${n.imovel.codigo})`.trim() : '', 'Imóvel'],
    [(n) => FONTES[n.fonte], 'Origem do valor'], [(n) => Math.round(n.valor_calc), 'Valor'], ['termometro', 'Termômetro'],
    [(n) => Math.round(n.chance * 100) + '%', 'Chance'], [(n) => n.fecha.toISOString().slice(0, 10), 'Fechamento provável'],
    [(n) => Math.round(n.bruta), 'Comissão bruta'], [(n) => Math.round(n.liquida), 'Comissão líquida'], [(n) => Math.round(n.ponderada), 'Previsão líquida'],
  ]);

  return (
    <section className="adm-pagina prev">
      <div className="adm-cabeca">
        <div><h1>Negócios</h1><p className="adm-sub">O que está na mesa, quanto pode virar de comissão e quando. O valor vem do imóvel que o lead quer; a chance vem da etapa e do termômetro.</p></div>
        <button className="adm-btn" onClick={exportar}>Baixar CSV</button>
      </div>

      <div className="prev-filtros" role="group" aria-label="Filtros">
        <label className="adm-campo"><span>Fechamento em</span><select value={f.horizonte} onChange={(e) => setF({ ...f, horizonte: e.target.value })}>
          <option value="3">até 3 meses</option><option value="6">até 6 meses</option><option value="12">até 12 meses</option><option value="tudo">qualquer prazo</option></select></label>
        <label className="adm-campo"><span>Funil</span><select value={f.funil} onChange={(e) => setF({ ...f, funil: e.target.value })}>
          <option value="compra">Compra</option><option value="captacao">Captação</option><option value="todos">Todos</option></select></label>
        <label className="adm-campo"><span>Termômetro</span><select value={f.termo} onChange={(e) => setF({ ...f, termo: e.target.value })}>
          <option value="0">todos</option><option value="25">25 ou mais</option><option value="50">50 ou mais (quentes)</option></select></label>
        <label className="adm-campo"><span>Valor</span><select value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })}>
          <option value="com">só com valor</option><option value="todos">todos</option></select></label>
      </div>

      <div className="prev-kpis">
        {kpis.map(([t, v, s, destaque]) => <div key={t} className={destaque ? 'escuro' : ''}><span>{t}</span><b>{v}</b><small>{s}</small></div>)}
      </div>

      <div className="prev-grade">
        <Grafico titulo="Volume por etapa" sub="Valor dos imóveis em cada etapa do funil" dados={porEtapa} horizontal
          tip={(x) => [`${x.n} negócio${x.n > 1 ? 's' : ''}`, `Volume ${brl(x.valor)}`, `Previsão líquida ${brl(x.ponderada)}`]}
          colunas={[['Etapa', (x) => x.rotulo], ['Negócios', (x) => x.n], ['Volume', (x) => brl(x.valor)], ['Previsão líquida', (x) => brl(x.ponderada)]]} />
        <Grafico titulo="Previsão líquida por mês" sub="Comissão líquida ponderada pela chance, no mês provável de fechamento" dados={porMes}
          tip={(x) => [x.rotulo, `Previsão líquida ${brl(x.valor)}`]}
          colunas={[['Mês', (x) => x.rotulo], ['Previsão líquida', (x) => brl(x.valor)]]} />
      </div>

      <div className="adm-bloco">
        <div className="adm-bloco-topo"><h2>Maiores previsões</h2><span className="adm-sub">{lista.length} negócios · toque para abrir</span></div>
        {!lista.length ? <p className="adm-sub">Nenhum negócio com esses filtros.</p> : (
          <div className="prev-tabela-caixa"><table className="prev-tabela">
            <thead><tr><th>Cliente</th><th>Etapa</th><th>Imóvel</th><th className="num">Valor</th><th className="num">Termôm.</th><th className="num">Chance</th><th>Fecha</th><th className="num">Comissão líquida</th><th className="num">Previsão</th></tr></thead>
            <tbody>{(verTodos ? lista : lista.slice(0, 20)).map((n) => (
              <tr key={n.id} tabIndex={0} onClick={() => aoAbrirNegocio?.(n.id)} onKeyDown={(e) => e.key === 'Enter' && aoAbrirNegocio?.(n.id)}>
                <td><b>{n.nome || n.titulo || 'Lead'}</b></td>
                <td>{rotuloEtapa(n.etapa)}</td>
                <td>{n.imovel ? <>{[n.imovel.tipo, n.imovel.bairro].filter(Boolean).join(' · ') || n.imovel.titulo}<small>{FONTES[n.fonte]}</small></> : <small>{FONTES[n.fonte]}</small>}</td>
                <td className="num">{n.valor_calc ? brl(n.valor_calc) : 'sem valor'}</td>
                <td className="num">{n.termometro ?? 'sem'}</td>
                <td className="num">{pctTxt(n.chance)}</td>
                <td>{dataCurta(n.fecha)}</td>
                <td className="num">{brl(n.liquida)}</td>
                <td className="num"><b>{brl(n.ponderada)}</b></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {lista.length > 20 && <button className="adm-link" onClick={() => setVerTodos(!verTodos)}>{verTodos ? 'Mostrar só os 20 maiores' : `Ver todos os ${lista.length}`}</button>}
      </div>

      <div className="adm-bloco">
        <div className="adm-bloco-topo"><h2>Como a conta é feita</h2>{!editando && <button className="adm-link" onClick={() => setEditando(true)}>Alterar percentuais</button>}</div>
        {editando ? <Ajustes aj={aj} aoSalvar={(v) => { setAj(v); setEditando(false); }} aoCancelar={() => setEditando(false)} /> : (
          <p className="adm-sub">Valor: o do negócio, se você preencheu; senão o preço do imóvel do anúncio, do primeiro imóvel de interesse ou a faixa máxima do lead. Comissão bruta: {aj.comissao_pct}% do valor (ou o percentual do negócio). Líquida: bruta menos {aj.imposto_pct}% de imposto e menos {aj.fee_pct}% de fee sobre o que sobra. Chance: a da etapa, ajustada pelo termômetro (frio reduz até pela metade, quente aumenta até 50%). Fechamento: pelo prazo que o lead contou ou, sem prazo, pelo tempo típico da etapa. Dois leads no mesmo imóvel contam duas vezes no volume.</p>
        )}
      </div>
    </section>
  );
}

function Ajustes({ aj, aoSalvar, aoCancelar }) {
  const [v, setV] = useState({ imposto_pct: aj.imposto_pct, fee_pct: aj.fee_pct, comissao_pct: aj.comissao_pct });
  const [msg, setMsg] = useState('');
  const salvar = async (e) => {
    e.preventDefault(); setMsg('');
    const p = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(String(x).replace(',', '.'))]));
    const { data, error } = await sb().rpc('previsao_ajustes', { p_valor: p });
    if (error) { setMsg('Não salvou: ' + error.message); return; }
    aoSalvar({ ...AJUSTES_PADRAO, ...data });
  };
  const campo = (k, r) => <label className="adm-campo"><span>{r}</span><input inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>;
  return (
    <form onSubmit={salvar}>
      <div className="prev-filtros">{campo('comissao_pct', 'Comissão padrão (%)')}{campo('imposto_pct', 'Imposto (%)')}{campo('fee_pct', 'Fee de corretagem (%)')}</div>
      {msg && <p className="adm-erro">{msg}</p>}
      <div className="adm-linha"><button className="adm-btn adm-primario">Salvar</button><button type="button" className="adm-link" onClick={aoCancelar}>Cancelar</button></div>
    </form>
  );
}

// Barras de uma cor só, com dica ao passar o dedo ou o mouse e a tabela com os mesmos números.
function Grafico({ titulo, sub, dados, horizontal, tip, colunas }) {
  const [ativo, setAtivo] = useState(null);
  const [tabela, setTabela] = useState(false);
  const max = Math.max(1, ...dados.map((x) => x.valor));
  return (
    <div className="adm-bloco prev-graf">
      <div className="adm-bloco-topo"><div><h2>{titulo}</h2><p className="adm-sub">{sub}</p></div>
        <button className="adm-link" onClick={() => setTabela(!tabela)}>{tabela ? 'Ver gráfico' : 'Ver tabela'}</button></div>
      {!dados.length ? <p className="adm-sub">Sem dados com esses filtros.</p> : tabela ? (
        <table className="prev-tabela"><thead><tr>{colunas.map(([c]) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{dados.map((x) => <tr key={x.chave}>{colunas.map(([c, fn]) => <td key={c}>{fn(x)}</td>)}</tr>)}</tbody></table>
      ) : horizontal ? (
        <div className="prev-h" onMouseLeave={() => setAtivo(null)}>
          {dados.map((x) => (
            <button key={x.chave} className={`prev-h-linha${ativo === x.chave ? ' on' : ''}`} onMouseEnter={() => setAtivo(x.chave)} onFocus={() => setAtivo(x.chave)} onBlur={() => setAtivo(null)}
              aria-label={`${x.rotulo}: ${tip(x).join(', ')}`}>
              <span className="prev-h-rot">{x.rotulo}</span>
              <span className="prev-h-trilho"><span className="prev-barra" style={{ width: `${Math.max(1.5, (x.valor / max) * 100)}%` }} /></span>
              <span className="prev-h-val">{brl(x.valor)}</span>
              {ativo === x.chave && <span className="prev-tip" role="tooltip">{tip(x).map((t) => <span key={t}>{t}</span>)}</span>}
            </button>
          ))}
        </div>
      ) : (
        <div className="prev-v" onMouseLeave={() => setAtivo(null)}>
          {dados.map((x) => (
            <button key={x.chave} className={`prev-v-col${ativo === x.chave ? ' on' : ''}`} onMouseEnter={() => setAtivo(x.chave)} onFocus={() => setAtivo(x.chave)} onBlur={() => setAtivo(null)}
              aria-label={tip(x).join(', ')}>
              <span className="prev-v-trilho"><span className="prev-barra" style={{ height: `${Math.max(1.5, (x.valor / max) * 100)}%` }} /></span>
              <span className="prev-v-rot">{x.rotulo}</span>
              {ativo === x.chave && <span className="prev-tip" role="tooltip">{tip(x).map((t) => <span key={t}>{t}</span>)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
