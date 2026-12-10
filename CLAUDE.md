# Cérebro do projeto (leia antes de tudo)

Site, admin/CRM e automações da corretagem de **Anderson Costa** (CRECI SC 68594, Jaraguá do Sul).
Decisões e porquês: `docs/decisoes.md`. O que está em aberto: `docs/pendencias.md`. Atualize os dois ao terminar um trabalho.

## Como o Anderson trabalha
- Tudo em português do Brasil. Nunca usar travessão (—); usar vírgula.
- Preço sempre completo: R$ 1.170.000 (nunca "1,17 milhão" ou "625 mil").
- Commits em Conventional Commits, em inglês. Sempre entregar ao Anderson o **Summary** e a **Description** sugeridos.
- `main` é protegida: trabalhar em ramo próprio e abrir PR. Ele faz o merge.
- Ele quer um parceiro de debate: questionar, apontar risco e custo, recomendar com o porquê. Nada de bajulação.
- Ele mesmo cria chaves e segredos. Nunca pedir, mostrar ou colar token na conversa.
- Sem dados pessoais de cliente em URL, localStorage, cookies, analytics ou logs. A Lu nunca se passa pelo Anderson.
- Não criar infraestrutura paga e não publicar nada público sem autorização.
- Créditos semanais são limitados: conversas curtas e focadas, ler só o necessário, não refazer o que já está aqui.

## Mapa do sistema
- **Site**: Next.js estático (`app/`, `components/`). `main` → GitHub Actions `publicar.yml` (a cada push e a cada 30 min) monta o site com os imóveis do Supabase e grava no ramo `publicado`; a Hostinger puxa esse ramo. Imóveis vêm por `scripts/puxar-imoveis.mjs` (só colunas públicas; `campos` não é público).
- **Admin/CRM**: `/admin` (`components/admin/*`, CSS em `app/admin/admin.css`), app instalável (service worker `sw-admin.js`).
- **Supabase** (projeto `ngvnlaxtstjqmsoillne`): banco, Storage (bucket `imoveis`, ~510 MB de 1 GB grátis), Edge Functions e relógios (`cron.job`).
- **Fotos limpas** do Drive ficam no Cloudflare R2 (`fotos.anderson-ebc.workers.dev`), enviadas por um Apps Script na conta do Anderson (função `drive`).

### Funções e como cada uma é publicada (cuidado)
| Função | O que faz | Como publicar |
|---|---|---|
| `atendimento` | Lu no WhatsApp oficial e no chat do site | **Carregador**: baixa o pacote `fontes-fn/atd-x7k2/atd-*.ts` + ajustes `pt-*.json` (SHA conferido) e aplica a lista `NOVOS` que está no próprio carregador. Mudança = novo item em `NOVOS` ou novo pacote. |
| `lu-linha` | Lu no número pessoal do Anderson (Telnyx) | Carregador do mesmo pacote com ajustes próprios |
| `assistente` | Meu dia, lembretes no WhatsApp do Anderson, curadorias sugeridas | **Carregador** do pacote `fontes-fn/ast-k3/ast-*.js` com ajustes inline. O fonte de referência é `supabase/functions/assistente/index.ts` |
| `domus` | Importa imóveis da Domus, sela fotos, publica sozinho, checa duplicado | Importa o arquivo direto de um **commit do GitHub** (raw). Novo deploy = novo commit + carregador apontando para o SHA. Base de produção: ramo `deploy/domus-producao` |
| `drive` | Recebe fotos limpas do Drive | direto |
| `simulador`, `api-financeira`, `api-imoveis` | Simulador de financiamento e APIs | direto |
| `fotos-lab` | **Temporária** (tratamento de fotos em lote). Apagar ao terminar | direto |

Antes de publicar qualquer função: `get_edge_function` para ver se é carregador, e manter o `verify_jwt` que ela já tem.

### Relógios principais (cron no banco)
`domus_sincronizar` 3x/dia (7h13, 12h13, 18h13), `domus_publicar` de hora em hora, `domus_hashes` a cada 5 min, `domus_selar` a cada minuto, `assistente_tick` a cada 5 min, `followup_tick` a cada 10 min, `site_publicar` a cada 30 min. Lista completa: `select jobname, schedule from cron.job`.

## Domus e fotos
- Sincroniza do site público da Domus (`__NEXT_DATA__`), sem login no Tecimob. Guarda o agenciador e a ficha completa em `campos` (só admin).
- Imóvel novo entra como rascunho com `auto_publicar`; vai ao ar quando a IA escreveu os textos, as fotos estão prontas (Drive, ou seladas após 24 h) e **não é duplicado** (`campos.dhash`, impressão de 3 fotos; 2 batendo = fica em rascunho com `duplicado_de`).
- Tratamento profissional de fotos: `scripts/fotos/README.md`. Marca da Domus sai com o modelo LaMa e o mapa da marca salvo em `imoveis/tratadas/modelos/domus-alpha.jpg`.

## Como testar sem mexer em dados reais
- Admin: `npx next dev` e Playwright com Supabase simulado (sessão falsa em `localStorage.ac_admin`, `rpc/eh_admin` → true, rotas `rest/v1/*` respondidas pelo teste).
- Simulador: `node scripts/simulador/motor.test.mjs`.
- Lu: ação `simular` da função `atendimento` (cria lead de teste e apaga no fim; o token do relógio é lido no banco via `net.http_post`, nunca exibido).

## Envio de código
- Sessões do Claude Code com GitHub: `git push` no ramo e PR.
- Sessões sem acesso de envio: editor web do GitHub pelo navegador (custa o dobro de créditos). Preferir sempre a primeira.
