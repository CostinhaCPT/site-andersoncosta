# Pendências

Revisão marcada para quinta, 10/12, 11h20 (tarefa no admin e evento na agenda).

## Com o Anderson
- [ ] Aprovar o teste de fotos (DM-409 e DM-672) e liberar o tratamento das ~2.600 fotos da Domus.
- [ ] Criar o segredo `FOTOS_TOKEN` (GitHub Actions e Supabase Edge Functions) para o tratamento automático de fotos de imóveis novos.
- [ ] Conferir com a Domus se DM-314 e DM-569 são a mesma casa (R$ 480.000 x R$ 460.000).
- [ ] Decidir se publica os 12 rascunhos antigos da Domus (nenhum é duplicado).
- [ ] Ver se os originais sem selo dos imóveis AC estão no Drive.
- [ ] Merge do PR #23 em `deploy/domus-producao` e autorizar apagar o contato de teste "Teste Fotos".

## Técnicas
- [ ] Testar o Roteiro de visita no admin (`npx next dev` com Supabase simulado): busca por WhatsApp, salvar, conferir `atividades`, `tarefas` e a lista de curadorias. Ainda não foi testado com dados reais.
- [ ] Construtor de páginas, etapa 1 em 3 entregas (camadas e propriedades; edição direta e desfazer; aba Resultados).
- [ ] Rotina de tratamento de fotos no GitHub Actions (LaMa + ajuste) e depois apagar a função `fotos-lab`.
- [ ] Juntar `main` e `deploy/domus-producao` (a `main` tem o realce de fotos v3 que nunca foi publicado).
- [ ] Levar os ajustes inline da `atendimento` (lista `NOVOS`: fotos e ficha completa) para `supabase/functions/atendimento/` no repositório.
- [ ] Textos escritos sobre as fotos de alguns imóveis da Domus (ex.: DM-672): remover imóvel a imóvel.
- [ ] Apagar funções de diagnóstico antigas se não forem mais usadas (`diag-env`, `diag-capi-wa`, `sonda-rede`, `tmp-receber-texto`).
- [ ] Registrar na tabela `novidades` a linha do semáforo do Meu dia ("Meu dia ganhou o semáforo: vermelho, amarelo e verde, com o botão Checar agora no topo").
