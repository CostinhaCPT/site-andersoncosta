-- 028: uma ação por cliente no Meu dia (19/12/2026). Aplicado direto no banco; este arquivo é o registro.
CREATE OR REPLACE FUNCTION public.leads_mesclar(p_principal uuid, p_duplicado uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ordem text[] := array['novo','em_conversa','qualificado','curadoria_enviada','visita_agendada','visita_realizada','proposta','venda'];
  p leads; d leads; et text;
begin
  if auth.uid() is not null and not public.eh_admin() then raise exception 'negado'; end if;
  if p_principal = p_duplicado then raise exception 'mesmo lead'; end if;
  select * into p from leads where id = p_principal; select * into d from leads where id = p_duplicado;
  if p.id is null or d.id is null then raise exception 'lead não encontrado'; end if;
  et := case when coalesce(array_position(ordem, d.etapa),0) > coalesce(array_position(ordem, p.etapa),0) then d.etapa else p.etapa end;
  update conversas set lead_id = p_principal where lead_id = p_duplicado;
  update visitas set lead_id = p_principal where lead_id = p_duplicado;
  update lps set lead_id = p_principal where lead_id = p_duplicado;
  update lp_eventos set lead_id = p_principal where lead_id = p_duplicado;
  update followup_fila set lead_id = p_principal where lead_id = p_duplicado;
  update automacao_log set lead_id = p_principal where lead_id = p_duplicado;
  update atividades set negocio_id = p_principal where negocio_id = p_duplicado;
  update tarefas set negocio_id = p_principal where negocio_id = p_duplicado;
  update wa_contatos set lead_id = p_principal where lead_id = p_duplicado;
  update registros_voz set negocio_id = p_principal where negocio_id = p_duplicado;
  update simulacoes_compra set lead_id = p_principal where lead_id = p_duplicado;
  update simulacoes_consentimentos set lead_id = p_principal where lead_id = p_duplicado;
  update envios_pendentes set lead_id = p_principal where lead_id = p_duplicado;
  update reaquecer_fila set lead_id = p_principal where lead_id = p_duplicado;
  update analise_leads set lead_id = p_principal where lead_id = p_duplicado and not exists (select 1 from analise_leads a where a.lead_id = p_principal);
  update leads set etapa = et,
    nome = coalesce(nullif(trim(p.nome),''), d.nome),
    termometro = greatest(coalesce(p.termometro,0), coalesce(d.termometro,0)),
    imovel_codigo = coalesce(p.imovel_codigo, d.imovel_codigo),
    imoveis_interesse = (select array_agg(distinct x) from unnest(coalesce(p.imoveis_interesse,'{}') || coalesce(d.imoveis_interesse,'{}')) x),
    prazo_compra = coalesce(p.prazo_compra, d.prazo_compra), credito = coalesce(p.credito, d.credito), faixa_max = coalesce(p.faixa_max, d.faixa_max),
    ultima_atividade = greatest(p.ultima_atividade, d.ultima_atividade),
    notas = left(coalesce(p.notas,'') || case when coalesce(d.notas,'') <> '' then E'\n\n' || d.notas else '' end, 4000),
    atualizado_em = now()
  where id = p_principal;
  update leads set etapa = 'perdido', motivo_perda = 'duplicado', notas = left('Duplicado de ' || p_principal::text || '. ' || coalesce(notas,''), 4000), atualizado_em = now() where id = p_duplicado;
  return jsonb_build_object('principal', p_principal, 'etapa', et);
end $function$
;

CREATE OR REPLACE FUNCTION public.meu_dia_reconciliar()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a int; b int; c int; d int; e int; dup int; m int := 0; rr record;
begin
  if auth.uid() is not null and not public.eh_admin() then raise exception 'negado'; end if;
  -- 0. mesmo telefone e mesmo contato: junta no cadastro mais antigo
  for rr in select l2.id dup, (select l1.id from leads l1 where l1.contato_id = l2.contato_id and right(l1.whatsapp,8) = right(l2.whatsapp,8) and l1.etapa not in ('perdido','venda') and l1.criado_em < l2.criado_em order by l1.criado_em limit 1) princ
             from leads l2 where l2.contato_id is not null and coalesce(l2.whatsapp,'') <> '' and l2.etapa not in ('perdido','venda') and not coalesce(l2.nao_contatar,false) loop
    if rr.princ is not null then perform public.leads_mesclar(rr.princ, rr.dup); m := m + 1; end if;
  end loop;
  -- 1. sugestão da análise some quando há pedido do cliente aberto
  update tarefas t set concluida_em = now(), descricao = left(coalesce(t.descricao,'') || E'\n\n(Unificada com o pedido do cliente.)', 1000)
   where t.concluida_em is null and t.origem = 'analise-conversa'
     and exists (select 1 from tarefas p where p.negocio_id = t.negocio_id and p.concluida_em is null
                 and (p.origem like 'lu-pedido-%' or p.origem like 'lu-handoff-%' or p.origem like 'lu-ligacao-%' or p.origem like 'lu-retorno%'));
  get diagnostics a = row_count;
  -- 2. mais de uma sugestão da análise para o mesmo lead: fica a mais nova
  update tarefas t set concluida_em = now() where t.concluida_em is null and t.origem = 'analise-conversa'
     and exists (select 1 from tarefas n where n.negocio_id = t.negocio_id and n.concluida_em is null and n.origem = 'analise-conversa' and n.criado_em > t.criado_em);
  get diagnostics b = row_count;
  -- 3. follow-up sugerido para lead que já tem ação aberta
  update reaquecer_fila r set status = 'descartado', motivo = left('(já há ação aberta para este lead no Meu dia) ' || coalesce(r.motivo,''), 300)
   where r.status = 'sugerido' and exists (select 1 from tarefas t where t.negocio_id = r.lead_id and t.concluida_em is null and coalesce(t.origem,'') <> 'manual');
  get diagnostics c = row_count;
  -- 4. follow-up repetido para o mesmo lead: fica o mais novo
  update reaquecer_fila r set status = 'substituido' where r.status = 'sugerido'
     and exists (select 1 from reaquecer_fila n where n.lead_id = r.lead_id and n.status = 'sugerido' and n.criado_em > r.criado_em);
  get diagnostics d = row_count;
  -- 5. follow-up que ficou velho: já saiu mensagem para o lead depois dele
  update reaquecer_fila r set status = 'substituido' where r.status = 'sugerido'
     and exists (select 1 from mensagens m join conversas cv on cv.id = m.conversa_id
                 where cv.lead_id = r.lead_id and m.papel in ('anderson','assistente') and m.criado_em > r.criado_em);
  get diagnostics e = row_count;
  select count(*) into dup from (select right(whatsapp,8) from leads where coalesce(whatsapp,'') <> '' and not coalesce(nao_contatar,false) and etapa not in ('perdido','venda') group by 1 having count(*) > 1) x;
  return jsonb_build_object('cadastros_juntados', m, 'tarefas_unificadas', a + b, 'followups_retirados', c + d + e, 'leads_com_mesmo_telefone', dup);
end $function$
;

CREATE OR REPLACE FUNCTION public.reaquecer_apos_envio()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare lid uuid;
begin
  if new.papel not in ('anderson','assistente') then return new; end if;
  select lead_id into lid from conversas where id = new.conversa_id;
  if lid is null then return new; end if;
  update reaquecer_fila set status = 'substituido' where lead_id = lid and status = 'sugerido' and criado_em < new.criado_em;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.reaquecer_sem_duplicar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.status = 'sugerido' and new.lead_id is not null then
    if exists (select 1 from tarefas where negocio_id = new.lead_id and concluida_em is null and coalesce(origem,'') <> 'manual')
       or exists (select 1 from reaquecer_fila where status = 'sugerido' and (lead_id = new.lead_id or (coalesce(new.telefone,'') <> '' and right(telefone,8) = right(new.telefone,8)))) then
      new.status := 'descartado';
      new.motivo := left('(já há ação aberta para este lead no Meu dia) ' || coalesce(new.motivo,''), 300);
    end if;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.tarefas_unificar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t record;
begin
  if new.negocio_id is null or new.concluida_em is not null then return new; end if;
  if new.origem = 'analise-conversa' then
    select id, descricao into t from tarefas
     where negocio_id = new.negocio_id and concluida_em is null
       and (origem like 'lu-pedido-%' or origem like 'lu-handoff-%' or origem like 'lu-ligacao-%' or origem like 'lu-retorno%')
     order by criado_em desc limit 1;
    if found then
      update tarefas set descricao = left(coalesce(descricao,'') || E'\n\nPróximo passo sugerido pela leitura da conversa: ' || new.titulo, 1000)
       where id = t.id and position(new.titulo in coalesce(descricao,'')) = 0;
      return null;
    end if;
  elsif new.origem like 'lu-pedido-%' or new.origem like 'lu-handoff-%' or new.origem like 'lu-ligacao-%' or new.origem like 'lu-retorno%' then
    update tarefas set concluida_em = now(), descricao = left(coalesce(descricao,'') || E'\n\n(Unificada: o cliente tem um pedido novo, que ficou como a ação deste lead.)', 1000)
     where negocio_id = new.negocio_id and concluida_em is null and origem = 'analise-conversa';
  end if;
  return new;
end $function$
;

create or replace trigger tarefas_unificar before insert on public.tarefas for each row execute function public.tarefas_unificar();
create or replace trigger reaquecer_sem_duplicar before insert on public.reaquecer_fila for each row execute function public.reaquecer_sem_duplicar();
create or replace trigger mensagens_reaquecer_apos_envio after insert on public.mensagens for each row execute function public.reaquecer_apos_envio();
revoke all on function public.meu_dia_reconciliar() from public, anon;
grant execute on function public.meu_dia_reconciliar() to authenticated, service_role;
revoke all on function public.leads_mesclar(uuid, uuid) from public, anon;
grant execute on function public.leads_mesclar(uuid, uuid) to authenticated, service_role;
-- cron: select cron.schedule('meu_dia_reconciliar', '17 * * * *', $$select public.meu_dia_reconciliar()$$);
