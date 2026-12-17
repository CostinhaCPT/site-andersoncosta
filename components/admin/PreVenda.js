'use client';
// Pré-venda: a Lu responde o imóvel, faz até 3 perguntas e marca a ligação nos blocos do Anderson.
// Aqui ficam as 3 filas do dia: ligações marcadas, quentes sem horário e curiosos (a Lu segue nutrindo).
import { useEffect, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { fone, hora } from '@/lib/admin/ia';
import { rotuloEtapa } from '@/lib/admin/crm';

const ABERTAS = ['novo', 'em_conversa', 'qualificado', 'curadoria_enviada', 'visita_agendada', 'visita_realizada', 'proposta'];
const quente = (l) => (Number(l.termometro) || 0) >= 45 || l.prazo_compra === 'ate_3m' || ['visita_agendada', 'visita_realizada', 'proposta'].includes(l.etapa);
const curioso = (l) => !quente(l) && (Number(l.termometro) || 0) < 25 && (!l.prazo_compra || ['pesquisando', 'mais_12m'].includes(l.prazo_compra));

export default function PreVenda({ aoAbrirNegocio }) {
  const [d, setD] = useState(null);
  const [verCuriosos, setVerCuriosos] = useState(false);
  const carregar = async () => {
    const c = sb();
    const semana = new Date(Date.now() - 7 * 864e5).toISOString();
    const [{ data: lig }, { data: ls }, { count: novos }, { count: feitas }, { count: visitas }] = await Promise.all([
      c.from('tarefas').select('id,titulo,vence_em,negocio_id,leads:negocio_id(nome,whatsapp)').like('origem', 'lu-ligacao-%').is('concluida_em', null).order('vence_em').limit(30),
      c.from('leads').select('id,nome,whatsapp,etapa,termometro,prazo_compra,ultima_atividade,nao_contatar').eq('funil', 'compra').in('etapa', ABERTAS).order('termometro', { ascending: false, nullsFirst: false }).limit(400),
      c.from('leads').select('id', { count: 'exact', head: true }).gte('criado_em', semana),
      c.from('tarefas').select('id', { count: 'exact', head: true }).like('origem', 'lu-ligacao-%').gte('concluida_em', semana),
      c.from('visitas').select('id', { count: 'exact', head: true }).gte('criado_em', semana),
    ]);
    const comLigacao = new Set((lig || []).map((t) => t.negocio_id));
    const abertos = (ls || []).filter((l) => !l.nao_contatar);
    setD({
      ligacoes: lig || [],
      quentes: abertos.filter((l) => quente(l) && !comLigacao.has(l.id)).slice(0, 12),
      curiosos: abertos.filter(curioso),
      semana: { novos: novos || 0, feitas: feitas || 0, visitas: visitas || 0 },
    });
  };
  useEffect(() => { carregar(); }, []);
  if (!d) return null;
  const concluir = async (id) => { await sb().from('tarefas').update({ concluida_em: new Date().toISOString() }).eq('id', id); carregar(); };
  const nome = (l) => l?.nome || fone(l?.whatsapp) || 'Lead';
  return (
    <>
      <p className="pv-metricas" aria-label="Últimos 7 dias">Últimos 7 dias: <span><b>{d.semana.novos}</b> leads</span><span><b>{d.semana.feitas}</b> ligações feitas</span><span><b>{d.semana.visitas}</b> visitas marcadas</span></p>
      <div className="pv-filas">
        <div className="adm-bloco">
          <h2>Ligações marcadas <span className="adm-badge">{d.ligacoes.length}</span></h2>
          {!d.ligacoes.length ? <p className="adm-sub">Nenhuma ainda. A Lu oferece dois horários nos seus blocos de ligação.</p> : d.ligacoes.map((t) => (
            <div key={t.id} className="pv-item">
              <div><b>{nome(t.leads)}</b><small>{new Date(t.vence_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit' })} às {hora(t.vence_em)}</small></div>
              <div className="dia-acoes">
                {t.leads?.whatsapp && <a className="adm-link" href={`tel:+${t.leads.whatsapp}`}>Ligar</a>}
                {t.negocio_id && <button className="adm-link" onClick={() => aoAbrirNegocio?.(t.negocio_id)}>Abrir</button>}
                <button className="adm-link" onClick={() => concluir(t.id)}>Feita</button>
              </div>
            </div>
          ))}
        </div>
        <div className="adm-bloco">
          <h2>Quentes sem horário <span className="adm-badge">{d.quentes.length}</span></h2>
          {!d.quentes.length ? <p className="adm-sub">Ninguém quente esperando. Bom sinal.</p> : d.quentes.map((l) => (
            <div key={l.id} className="pv-item">
              <div><b>{nome(l)}</b><small>{rotuloEtapa(l.etapa)} · termômetro {l.termometro ?? 'sem'}{l.prazo_compra === 'ate_3m' ? ' · até 3 meses' : ''}</small></div>
              <div className="dia-acoes">
                {l.whatsapp && <a className="adm-link" href={`https://wa.me/${l.whatsapp}`} target="_blank" rel="noopener">Chamar</a>}
                <button className="adm-link" onClick={() => aoAbrirNegocio?.(l.id)}>Abrir</button>
              </div>
            </div>
          ))}
        </div>
        <div className="adm-bloco">
          <h2>Curiosos <span className="adm-badge">{d.curiosos.length}</span></h2>
          <p className="adm-sub">Frios e sem prazo. A Lu segue nutrindo; seu tempo vai para as duas filas ao lado.</p>
          {verCuriosos ? d.curiosos.slice(0, 30).map((l) => (
            <div key={l.id} className="pv-item"><div><b>{nome(l)}</b><small>{rotuloEtapa(l.etapa)} · termômetro {l.termometro ?? 'sem'}</small></div>
              <button className="adm-link" onClick={() => aoAbrirNegocio?.(l.id)}>Abrir</button></div>
          )) : d.curiosos.length > 0 && <button className="adm-link" onClick={() => setVerCuriosos(true)}>Ver a lista</button>}
        </div>
      </div>
    </>
  );
}
