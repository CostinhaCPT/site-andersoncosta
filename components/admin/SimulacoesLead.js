'use client';
// Simulações que o lead fez no site, com o link único da análise: copiar, desativar ou gerar um novo.
// O link abre só com os 4 últimos dígitos do WhatsApp informado; 5 erros bloqueiam (gerar novo desbloqueia).
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/admin/cliente';

const LINK = 'https://andersoncostaimoveis.com.br/simulador-financiamento-imobiliario/?a=';
const brl = (n) => 'R$ ' + Math.round(Number(n) || 0).toLocaleString('pt-BR');
const dia = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

function situacao(s) {
  if (!s.link_token) return 'sem link';
  if (s.link_revogado_em) return 'desativado';
  if (s.link_bloqueado_em) return 'bloqueado (5 erros)';
  if (Date.now() - Date.parse(s.link_gerado_em || s.criado_em) > 30 * 864e5) return 'expirado';
  return 'ativo';
}

export default function SimulacoesLead({ leadId }) {
  const [lista, setLista] = useState(null);
  const [msg, setMsg] = useState('');
  const carregar = useCallback(() => {
    sb().from('simulacoes_compra').select('id, criado_em, resultado, link_token, link_gerado_em, link_revogado_em, link_bloqueado_em')
      .eq('lead_id', leadId).order('criado_em', { ascending: false }).limit(10).then(({ data }) => setLista(data || []));
  }, [leadId]);
  useEffect(() => { carregar(); }, [carregar]);
  if (!lista?.length) return null;
  const copiar = async (url) => { try { await navigator.clipboard.writeText(url); setMsg('Link copiado.'); } catch { window.prompt('Copie o link:', url); } };
  const acao = async (id, a) => {
    if (a === 'desativar' && !window.confirm('Desativar este link? Quem tiver o link não consegue mais abrir a análise.')) return;
    const { data, error } = await sb().rpc('simulacao_link', { p_id: id, p_acao: a });
    if (error) { setMsg('Não deu: ' + error.message); return; }
    if (a === 'novo' && data) await copiar(data);
    setMsg(a === 'novo' ? 'Link novo gerado e copiado. O anterior não abre mais.' : 'Link desativado.');
    carregar();
  };
  return (
    <div className="adm-bloco">
      <h2>Simulações do site</h2>
      <p className="adm-sub">O link abre só com os 4 últimos números do WhatsApp do cliente, por 30 dias.</p>
      {lista.map((s) => {
        const st = situacao(s);
        const url = s.link_token ? LINK + s.link_token : '';
        return (
          <div key={s.id} className="sim-lead">
            <span><b>{dia(s.criado_em)}</b> · {s.resultado?.potencial > 0 ? `até ${brl(s.resultado.potencial)}` : 'sem cenário financiado'} · <span className={st === 'ativo' ? 'sim-ok' : 'sim-off'}>link {st}</span></span>
            <span className="sim-acoes">
              {st === 'ativo' && <button className="adm-link" onClick={() => copiar(url)}>Copiar link</button>}
              {st === 'ativo' && <button className="adm-link" onClick={() => acao(s.id, 'desativar')}>Desativar</button>}
              <button className="adm-link" onClick={() => acao(s.id, 'novo')}>{st === 'ativo' ? 'Gerar novo' : 'Gerar link novo'}</button>
            </span>
          </div>
        );
      })}
      {msg && <small className="adm-sub">{msg}</small>}
    </div>
  );
}
