'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { STATUS, TIPOS, proximoCodigo } from '@/lib/admin/opcoes';
import { brl, miniatura } from '@/lib/format';
import Editor from './Editor';
import { COMODIDADES, NOME_COMODIDADE, temTodas } from '@/lib/comodidades';
import { SITE } from '@/lib/site';
import { digitos, mostrar } from '@/lib/valor';

const COLUNAS = 'id,codigo,slug,status,titulo,resumo,descricao,destaques,atencao,comodidades,tipo,cidade,bairro,preco,preco_visivel,area,terreno,quartos,suites,banheiros,vagas,condominio,iptu,aceita_permuta,aceita_financiamento,perfil_ideal,fotos,video,origem,codigo_parceiro,ref_m2,ref_amostra,destaque,visita_exige_proprietario,atualizado_em,proprietario_id,parceiro_id,relatorio_mensal,campos';
const rotulo = (lista, v) => (lista.find((x) => x[0] === v) || [v, v])[1];

export default function Imoveis({ abrirCodigo, aoAbrir }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState(null);
  const [filtro, setFiltro] = useState('ativos');
  const [busca, setBusca] = useState('');
  // Mais filtros: tipo, quartos, valor e comodidades (as mesmas do site)
  const [tipo, setTipo] = useState('');
  const [quartos, setQuartos] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [com, setCom] = useState([]);
  const [mais, setMais] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await sb().from('imoveis').select(COLUNAS).order('codigo', { ascending: false });
    if (error) setErro(error.message); else setLista(data);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    if (!abrirCodigo || !lista) return;
    const i = lista.find((x) => x.codigo === abrirCodigo);
    if (i) setEditando(i);
    aoAbrir?.(null);
  }, [abrirCodigo, lista, aoAbrir]);

  const vistos = useMemo(() => (lista || [])
    .filter((i) => filtro === 'todos' || (filtro === 'ativos' ? ['disponivel', 'reservado', 'rascunho'].includes(i.status) : i.status === filtro))
    .filter((i) => !busca || `${i.codigo} ${i.codigo_parceiro || ''} ${i.titulo} ${i.bairro} ${i.campos?.agenciador?.nome || ''}`.toLowerCase().includes(busca.toLowerCase()))
    .filter((i) => !tipo || i.tipo === tipo)
    .filter((i) => !quartos || (i.quartos || 0) >= +quartos)
    .filter((i) => { const a = +digitos(de) || 0, b = +digitos(ate) || 0, p = +i.preco || 0; return (!a || p >= a) && (!b || (p && p <= b)); })
    .filter((i) => temTodas(i, com)), [lista, filtro, busca, tipo, quartos, de, ate, com]);
  const contaCom = useMemo(() => { const m = new Map(); (lista || []).filter((i) => ['disponivel', 'reservado'].includes(i.status)).forEach((i) => (i.comodidades || []).forEach((c) => m.set(c, (m.get(c) || 0) + 1))); return m; }, [lista]);
  const nFiltros = [tipo, quartos, de, ate].filter(Boolean).length + com.length;
  // Link do catálogo do site com os mesmos filtros, para mandar ao lead
  const linkSite = () => {
    const p = new URLSearchParams();
    if (tipo) p.set('tipo', tipo); if (quartos) p.set('quartos', quartos); if (digitos(de)) p.set('de', digitos(de)); if (digitos(ate)) p.set('ate', digitos(ate)); if (com.length) p.set('com', com.join(','));
    return `${SITE.dominio}/imoveis/${p.toString() ? '?' + p : ''}`;
  };
  const limparMais = () => { setTipo(''); setQuartos(''); setDe(''); setAte(''); setCom([]); };

  if (editando) {
    return <Editor imovel={editando} todos={lista || []} aoFechar={(mudou) => { setEditando(null); if (mudou) carregar(); }} />;
  }
  const novo = () => setEditando({
    codigo: proximoCodigo(lista || []), status: 'rascunho', tipo: 'casa', cidade: 'Jaraguá do Sul', bairro: '', preco_visivel: true,
    destaques: [], atencao: [], fotos: [], origem: 'propria', destaque: false,
  });
  const contagem = (s) => (lista || []).filter((i) => i.status === s).length;

  return (
    <section className="adm-pagina">
      <div className="adm-cabeca">
        <div>
          <h1>Imóveis</h1>
          {lista && <p className="adm-sub">{contagem('disponivel')} no site · {contagem('reservado')} reservados · {contagem('rascunho')} rascunhos</p>}
        </div>
        <button className="adm-btn adm-primario" onClick={novo} disabled={!lista}>+ Novo imóvel</button>
      </div>
      <div className="adm-filtros">
        <input type="search" placeholder="Buscar por código, título, bairro ou agenciador" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="ativos">No site e rascunhos</option>
          {STATUS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          <option value="todos">Todos</option>
        </select>
        <button type="button" className={'adm-btn' + (nFiltros ? ' adm-primario' : '')} onClick={() => setMais(!mais)} aria-expanded={mais}>Mais filtros{nFiltros ? ` (${nFiltros})` : ''}</button>
      </div>
      {mais && (
        <div className="adm-mais">
          <div className="adm-mais-linha">
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
              <option value="">Todos os tipos</option>
              {TIPOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
            <select value={quartos} onChange={(e) => setQuartos(e.target.value)} aria-label="Quartos">
              <option value="">Quartos</option>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+ quartos</option>)}
            </select>
            <input inputMode="numeric" placeholder="Valor de" value={mostrar(de)} onChange={(e) => setDe(digitos(e.target.value))} aria-label="Valor de" />
            <input inputMode="numeric" placeholder="Valor até" value={mostrar(ate)} onChange={(e) => setAte(digitos(e.target.value))} aria-label="Valor até" />
          </div>
          <div className="adm-chips">
            {COMODIDADES.map(([k, n]) => {
              const on = com.includes(k);
              return <button key={k} type="button" className={'adm-chip' + (on ? ' on' : '')} onClick={() => setCom(on ? com.filter((x) => x !== k) : [...com, k])}>{n} <small>{contaCom.get(k) || 0}</small></button>;
            })}
          </div>
          <div className="adm-mais-linha">
            <span className="adm-sub">{vistos.length} {vistos.length === 1 ? 'imóvel' : 'imóveis'} com esses filtros</span>
            <button type="button" className="adm-btn" onClick={async () => { try { await navigator.clipboard.writeText(linkSite()); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { window.prompt('Copie o link:', linkSite()); } }}>{copiado ? 'Link copiado' : 'Copiar link do site com esses filtros'}</button>
            {nFiltros > 0 && <button type="button" className="adm-link" onClick={limparMais}>Limpar</button>}
          </div>
        </div>
      )}
      {erro && <p className="adm-erro">{erro}</p>}
      {!lista ? <p className="adm-sub">Carregando…</p> : (
        <ul className="adm-lista">
          {vistos.map((i) => (
            <li key={i.id}>
              <button onClick={() => setEditando(i)}>
                <span className="adm-mini" style={{ backgroundImage: i.fotos?.[0] ? `url(${miniatura(i.fotos[0])})` : 'none' }} />
                <span className="adm-info">
                  <b>{i.titulo || 'Sem título'}</b>
                  <small>{i.codigo} · {rotulo(TIPOS, i.tipo)} · {i.bairro || 'sem bairro'} · {i.preco ? brl(Number(i.preco)) : 'sem preço'}{i.campos?.agenciador?.nome ? ` · agenciado por ${i.campos.agenciador.nome}` : ''}</small>
                  {com.length > 0 && i.comodidades?.length > 0 && <small className="adm-com">{i.comodidades.map((c) => NOME_COMODIDADE[c] || c).join(' · ')}</small>}
                </span>
                <span className={`adm-status s-${i.status}`}>{rotulo(STATUS, i.status)}</span>
              </button>
            </li>
          ))}
          {!vistos.length && <li className="adm-sub" style={{ padding: 16 }}>Nenhum imóvel aqui.</li>}
        </ul>
      )}
      <p className="adm-nota">O site público é atualizado automaticamente depois que você salva (pode levar até 30 minutos). Rascunhos nunca aparecem no site.</p>
    </section>
  );
}
