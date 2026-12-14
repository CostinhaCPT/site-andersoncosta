-- Endereço completo dos imóveis, visível só para o Anderson (admin).
-- Nunca vai para o site, a Lu, o catálogo ou os anúncios. Aplicada em produção em 14/12/2026.
create table if not exists public.imovel_endereco_privado (
  codigo text primary key,
  ref_origem text,
  endereco text,
  localidade text,
  fonte text not null default 'tecimob',
  atualizado_em timestamptz not null default now()
);
alter table public.imovel_endereco_privado enable row level security;
revoke all on public.imovel_endereco_privado from anon;
create policy "so admin" on public.imovel_endereco_privado for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
comment on table public.imovel_endereco_privado is 'Endereço privado do imóvel, só admin. Não expor no site, na Lu nem em feeds.';
