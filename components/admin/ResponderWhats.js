'use client';
// Caixa de resposta do Anderson direto do painel, pelo número dele (98913, Telnyx).
// Janela de 24 h aberta: sai como texto normal e fica gravada na conversa (alimenta o card do lead).
// Janela fechada: tenta o modelo de retomada aprovado; se a Meta ainda não aprovou, entra na fila e sai sozinho depois.
import { useCallback, useEffect, useState } from 'react';
import { sb } from '@/lib/admin/cliente';
import { chamarFuncao } from '@/lib/admin/ia';

const soDigitos = (t) => {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
};

const VIA = {
  '98913': 'Enviado pelo seu número.',
  '9545': 'Enviado pelo número do site (a janela dele estava aberta).',
  '98913-modelo': 'Enviado pelo seu número com o modelo de retomada.',
  agendado: 'Na fila: o cliente não escreve há mais de 24 h. A mensagem sai sozinha pelo seu número assim que a Meta liberar o modelo de retomada.',
};

export default function ResponderWhats({ telefone, leadId, ultimaEntrada, aoEnviado, compacto }) {
  const para = soDigitos(telefone);
  const [entrada, setEntrada] = useState(ultimaEntrada || null);
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState('');
  const [aviso, setAviso] = useState('');
  const [agora, setAgora] = useState(Date.now());

  // Busca a última mensagem do cliente no 98913 quando a tela não passou essa informação
  const carregar = useCallback(async () => {
    if (!para) return;
    const { data } = await sb().from('wa_contatos').select('ultima_entrada').eq('telefone', para).maybeSingle();
    if (data?.ultima_entrada) setEntrada(data.ultima_entrada);
  }, [para]);
  useEffect(() => { if (ultimaEntrada) setEntrada(ultimaEntrada); else carregar(); }, [ultimaEntrada, carregar]);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 60000); return () => clearInterval(t); }, []);

  if (!para) return <p className="adm-sub">Cliente sem WhatsApp cadastrado.</p>;

  const restaH = entrada ? 24 - (agora - new Date(entrada)) / 36e5 : -1;
  const aberta = restaH > 0.5;
  const janela = aberta
    ? `Janela aberta por mais ${Math.floor(restaH)}h${String(Math.round((restaH % 1) * 60)).padStart(2, '0')}: sai na hora pelo seu número.`
    : 'Janela de 24 h fechada: sai pelo modelo de retomada (ou entra na fila até a Meta aprovar).';

  const enviar = async (e) => {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || estado === 'enviando') return;
    setEstado('enviando'); setAviso('');
    try {
      const r = await chamarFuncao('assistente', { acao: 'enviar_lead', texto: t, telefone: para, lead_id: leadId || undefined });
      if (r?.ok) {
        setEstado('ok'); setTexto('');
        setAviso(VIA[r.via] || 'Enviado.');
        aoEnviado?.(r);
        setTimeout(() => setEstado(''), r.via === 'agendado' ? 8000 : 3000);
        return;
      }
      setEstado('erro'); setAviso(r?.erro || 'Não consegui enviar.');
    } catch (err) {
      setEstado('erro'); setAviso('Não consegui enviar: ' + err.message);
    }
  };

  return (
    <form className={`adm-wa-resp resp-whats${compacto ? ' compacto' : ''}`} onSubmit={enviar}>
      <textarea rows={compacto ? 2 : 3} value={texto} onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) enviar(e); }}
        placeholder="Escreva sua mensagem (sai pelo seu WhatsApp 98913)" aria-label="Mensagem para o cliente" />
      <div className="resp-linha">
        <small className={`resp-janela ${aberta ? 'on' : 'off'}`}>{janela}</small>
        <button className="adm-btn adm-whats" disabled={!texto.trim() || estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar'}</button>
      </div>
      {estado === 'ok' && <small className="dia-env-ok">✓ {aviso}</small>}
      {estado === 'erro' && <small className="adm-erro">{aviso} <a className="adm-link" href={`https://wa.me/${para}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener">abrir no WhatsApp</a></small>}
    </form>
  );
}

// Bloco "Conversa no WhatsApp" para a ficha do negócio e do contato: últimas mensagens dos dois números
// (98913 do Anderson e 9545 do site), com os áudios já transcritos, e a caixa de resposta.
const CANAL = { 'whatsapp-anderson': 'seu número', whatsapp: 'site' };
const QUEM = { usuario: 'Cliente', assistente: 'Lu', anderson: 'Você' };
const quando = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function ConversaWhats({ telefone, leadId, titulo = 'Conversa no WhatsApp', aoAbrirConversa }) {
  const para = soDigitos(telefone);
  const [msgs, setMsgs] = useState(null);
  const [todas, setTodas] = useState(false);
  const [entrada, setEntrada] = useState(null);

  const carregar = useCallback(async () => {
    const ids = new Set();
    const canais = {};
    if (leadId) {
      const { data } = await sb().from('conversas').select('id,canal').eq('lead_id', leadId).limit(20);
      for (const c of data || []) { ids.add(c.id); canais[c.id] = c.canal; }
    }
    if (para) {
      const { data: w } = await sb().from('wa_contatos').select('conversa_id,ultima_entrada').eq('telefone', para).maybeSingle();
      if (w?.conversa_id) { ids.add(w.conversa_id); canais[w.conversa_id] = 'whatsapp-anderson'; }
      setEntrada(w?.ultima_entrada || null);
    }
    if (!ids.size) { setMsgs([]); return; }
    const { data: ms } = await sb().from('mensagens').select('id,conversa_id,papel,conteudo,criado_em')
      .in('conversa_id', [...ids]).in('papel', ['usuario', 'assistente', 'anderson'])
      .order('criado_em', { ascending: false }).limit(todas ? 200 : 12);
    setMsgs((ms || []).reverse().map((m) => ({ ...m, canal: canais[m.conversa_id] })));
  }, [leadId, para, todas]);
  useEffect(() => { carregar(); const t = setInterval(carregar, 15000); return () => clearInterval(t); }, [carregar]);

  if (!para && !leadId) return null;
  return (
    <div className="adm-bloco conv-whats">
      <div className="adm-cabeca"><h2>{titulo}</h2>
        {msgs?.length >= 12 && <button className="adm-link" onClick={() => setTodas(!todas)}>{todas ? 'Só as últimas' : 'Ver tudo'}</button>}</div>
      {msgs === null && <p className="adm-sub">Carregando…</p>}
      {msgs?.length === 0 && <p className="adm-sub">Nenhuma mensagem registrada ainda.</p>}
      {!!msgs?.length && (
        <div className="adm-wa-msgs conv-msgs">
          {msgs.map((m) => (
            <div key={m.id} className={`adm-wa-msg p-${m.papel}`}>
              <span>{m.conteudo}</span>
              <small>{QUEM[m.papel]} · {quando(m.criado_em)}{m.canal ? ` · ${CANAL[m.canal] || m.canal}` : ''}</small>
            </div>
          ))}
        </div>
      )}
      <ResponderWhats telefone={para} leadId={leadId} ultimaEntrada={entrada} aoEnviado={carregar} compacto />
    </div>
  );
}
