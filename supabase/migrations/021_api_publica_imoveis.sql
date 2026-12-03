-- 021: API pública de imóveis (somente leitura) para o Crédito Expresso PRO
-- 1) Fecha as colunas internas da tabela imoveis para o papel público (anon).
--    Antes, a chave pública lia todas as colunas dos imóveis disponíveis, inclusive campos
--    (split de comissão, parceria, links do Domus), proprietario_id, parceiro_id e codigo_parceiro.
--    O admin usa o papel authenticated e não é afetado.
-- 2) Cria a view api_imoveis_publicos com a lista explícita de campos que já aparecem no site.
-- 3) Cria o contador de requisições (rate limit) usado pela Edge Function api-imoveis.
-- Reversão no fim do arquivo.

-- 1) Permissões por coluna
revoke all on table public.imoveis from anon;
grant select (
  codigo, slug, status, titulo, resumo, descricao, destaques, atencao, tipo, cidade, bairro,
  preco, preco_visivel, area, terreno, quartos, suites, banheiros, vagas, condominio, iptu,
  aceita_permuta, aceita_financiamento, fotos, video, ref_m2, ref_amostra, destaque, ordem, criado_em
) on public.imoveis to anon;

-- A busca híbrida faz "select *" e devolveria as colunas internas; só a Lu usa, com a chave de serviço
revoke execute on function public.buscar_imoveis_hibrido from public, anon;

-- 2) View da API: só disponíveis, com foto, slug e título; preço oculto nunca sai do banco.
--    security_invoker: obedece às permissões de quem consulta. Só a Edge Function (service_role) lê.
create or replace view public.api_imoveis_publicos with (security_barrier = true, security_invoker = true) as
select
  i.codigo,
  i.slug,
  i.titulo,
  i.resumo,
  i.descricao,
  i.destaques,
  i.tipo,
  i.cidade,
  trim(both '-' from regexp_replace(lower(extensions.unaccent(coalesce(i.cidade, ''))), '[^a-z0-9]+', '-', 'g')) as cidade_slug,
  i.bairro,
  trim(both '-' from regexp_replace(lower(extensions.unaccent(coalesce(i.bairro, ''))), '[^a-z0-9]+', '-', 'g')) as bairro_slug,
  case when i.preco_visivel is distinct from false then i.preco end as preco,
  (i.preco_visivel = false) as preco_sob_consulta,
  i.condominio,
  i.iptu,
  i.area,
  i.terreno,
  i.quartos,
  i.suites,
  i.banheiros,
  i.vagas,
  i.aceita_financiamento,
  i.aceita_permuta,
  i.campos ->> 'situacao' as situacao,
  i.campos ->> 'mobiliado' as mobiliado,
  i.fotos,
  i.video,
  i.atualizado_em
from public.imoveis i
where i.status = 'disponivel'
  and i.slug is not null and i.titulo is not null
  and jsonb_typeof(i.fotos) = 'array' and jsonb_array_length(i.fotos) > 0;

revoke all on public.api_imoveis_publicos from public, anon, authenticated;
grant select on public.api_imoveis_publicos to service_role;

-- 3) Rate limit por IP (guardado só como hash), janela de 1 minuto
create table if not exists public.api_limites (
  chave text not null,
  janela timestamptz not null,
  n integer not null default 0,
  primary key (chave, janela)
);
alter table public.api_limites enable row level security;
revoke all on public.api_limites from public, anon, authenticated;

create or replace function public.api_contar(p_chave text, p_limite integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_janela timestamptz := date_trunc('minute', now());
  v_n integer;
begin
  insert into api_limites (chave, janela, n) values (p_chave, v_janela, 1)
  on conflict (chave, janela) do update set n = api_limites.n + 1
  returning n into v_n;
  if random() < 0.02 then
    delete from api_limites where janela < now() - interval '1 hour';
  end if;
  return v_n <= p_limite;
end $$;

revoke all on function public.api_contar(text, integer) from public, anon, authenticated;
grant execute on function public.api_contar(text, integer) to service_role;

-- Reversão (rodar manualmente se precisar voltar):
-- drop function if exists public.api_contar(text, integer);
-- drop table if exists public.api_limites;
-- drop view if exists public.api_imoveis_publicos;
-- grant execute on function public.buscar_imoveis_hibrido to anon;
-- grant select on public.imoveis to anon;
