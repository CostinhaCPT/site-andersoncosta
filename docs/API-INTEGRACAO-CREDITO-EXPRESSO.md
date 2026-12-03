# API de imóveis · Integração com o Crédito Expresso PRO

API pública, somente leitura, com os imóveis à venda publicados em [andersoncostaimoveis.com.br](https://andersoncostaimoveis.com.br). O cadastro do site é a única fonte: a API lê o mesmo banco, em tempo real, e não grava nada.

Este documento basta para integrar sem acessar o código do site. A especificação OpenAPI está em `docs/openapi-imoveis.yaml`.

## 1. Resumo rápido

| Item | Valor |
|---|---|
| URL base (produção) | `https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-imoveis` |
| Versão | `v1` (no caminho) |
| Autenticação | Nenhuma. Não use chave nem token no app. |
| Formato | JSON UTF-8, só `GET` |
| Origens autorizadas (CORS) | `https://magenta-meerkat-614e09.netlify.app` e `https://andersoncostaimoveis.com.br` |
| Limite | 60 requisições por minuto por IP (`429` quando passar) |
| Cache | `Cache-Control: public, max-age=60` (mudanças de preço e status aparecem em até 1 minuto) |
| Moeda | BRL, número em reais (ex.: `375000` = R$ 375.000). Centavos quando houver (ex.: `453453.5`). |
| Áreas | m², número decimal |

## 2. Endpoints

| Método e caminho | Para quê |
|---|---|
| `GET /v1/health` | Disponibilidade. Responde `{"status":"ok","versao":"1.0.0"}`. Não conta no limite. |
| `GET /v1/imoveis` | Lista paginada com filtros. |
| `GET /v1/imoveis/{codigo-ou-slug}` | Ficha completa, com galeria. Aceita `DM-330`, `dm330` ou o slug. |
| `GET /v1/imoveis/resolve?url={url}` | Identifica o imóvel a partir do link público do anúncio. |
| `GET /v1/imoveis/filtros` | Cidades, bairros, tipos, condições, faixa de preço e ordenações disponíveis. |

### 2.1 `GET /v1/imoveis`: filtros

Todos opcionais e combináveis. Parâmetro desconhecido retorna `400`.

| Parâmetro | Tipo | Exemplo | Regra |
|---|---|---|---|
| `cidade` | slug, até 20 separados por vírgula | `jaragua-do-sul,guaramirim` | Valores em `/filtros` |
| `bairro` | slug, até 20 | `vila-baependi,centro` | Valores em `/filtros` |
| `tipo` | slug, até 20 | `apartamento,casa-geminada` | `casa`, `casa-geminada`, `apartamento`, `cobertura`, `sobrado`, `terreno`, `chacara` |
| `condicao` | até 20 | `novo,pronto_para_morar` | `na_planta`, `em_construcao`, `novo`, `pronto_para_morar`, `usado`, `terreno_pronto_para_construir` |
| `finalidade` | texto | `venda` | Só existe `venda`. Outro valor devolve lista vazia com aviso. |
| `disponibilidade` | texto | `disponivel` | Só `disponivel` (a API nunca mostra outros status) |
| `preco_min`, `preco_max` | inteiro em reais | `300000` | Imóveis com preço sob consulta ficam de fora quando há filtro de preço |
| `dormitorios_min` | inteiro | `2` | 0 a 20 |
| `vagas_min` | inteiro | `1` | 0 a 20 |
| `area_min` | inteiro (m² privativos) | `60` | |
| `q` | texto, até 60 caracteres | `Baependi` ou `DM-330` | Busca no título, bairro e código. Só letras, números, espaço e hífen são considerados. |
| `ordenar` | texto | `preco_desc` | `preco_asc` (padrão), `preco_desc`, `atualizado_desc`, `atualizado_asc` |
| `pagina` | inteiro | `1` | 1 a 1000 |
| `por_pagina` | inteiro | `20` | Padrão 20, máximo 50 |

**Paginação:** a resposta traz `paginacao: { pagina, por_pagina, total, total_paginas }` e o cabeçalho `X-Total-Count`. Página além do fim volta `dados: []` com status 200. Desempate da ordenação pelo código, então páginas não repetem imóveis.

Na lista, cada item traz só a `imagem_principal` e `total_imagens`. A descrição e a galeria completa vêm no detalhe.

### 2.2 `GET /v1/imoveis/resolve?url=`

- Aceita só `https://andersoncostaimoveis.com.br/imovel/{slug}/` (com ou sem `www`, com ou sem `?utm=...` e `#...`).
- Extrai o slug do caminho e consulta o banco. **Nenhuma requisição é feita para a URL recebida**, então não há risco de SSRF.
- Outro domínio: `422 dominio_nao_permitido`. Caminho que não é de imóvel: `422 url_nao_e_imovel`. Imóvel vendido ou fora do ar: `404 nao_encontrado`.
- Links de landing pages (`/lp/...`) e de curadoria não são resolvidos.

## 3. Contrato dos campos

Campos que não existem no cadastro voltam `null`. Nada é inventado.

| Campo | Tipo | Observação |
|---|---|---|
| `id` | texto | Igual ao `codigo` (ID público estável) |
| `codigo` | texto | Ex.: `DM-330`, `AC-0015` |
| `slug` | texto | Parte final da URL pública |
| `titulo`, `resumo` | texto | |
| `descricao` | texto | Só no detalhe. Parágrafos separados por `\n\n`. |
| `url` | texto | URL pública absoluta da ficha |
| `tipo`, `tipo_nome` | texto | Slug e nome de exibição (ex.: `casa-geminada` / `Geminado`) |
| `finalidade` | texto | Sempre `venda` |
| `condicao` | enum ou null | Ver tabela de filtros. `null` quando o cadastro não informa. |
| `situacao` | texto ou null | Texto original do cadastro (ex.: `Pronto para morar`, `Seminovo`) |
| `mobiliado` | texto ou null | `Mobiliado`, `Semi-mobiliado`, `Sem mobília`, `Mobiliado e decorado` |
| `status` | texto | Sempre `disponivel` |
| `cidade`, `cidade_slug`, `bairro`, `bairro_slug` | texto | |
| `estado` | texto | `SC` (derivado da cidade; todas as cidades atendidas são de SC) |
| `valores.moeda` | texto | `BRL` |
| `valores.venda` | número ou null | `null` quando `sob_consulta` é `true` |
| `valores.sob_consulta` | booleano | Preço não divulgado no site |
| `valores.locacao` | null | Não há locação no cadastro |
| `valores.condominio`, `valores.iptu` | número ou null | Mensal (condomínio) e anual ou mensal conforme o anúncio original (IPTU). Confirme com o corretor antes de usar em cálculo. |
| `areas.privativa`, `areas.terreno` | número ou null | m² |
| `areas.total` | null | O cadastro não separa área total da privativa |
| `dormitorios`, `suites`, `banheiros`, `vagas` | inteiro ou null | |
| `imagem_principal` | objeto ou null | `{ ordem, url, url_leve, formato }` |
| `total_imagens` | inteiro | |
| `imagens` | lista | Só no detalhe, na ordem do anúncio |
| `caracteristicas` | lista de textos | Diferenciais do imóvel |
| `condicoes_comerciais.aceita_financiamento` / `aceita_permuta` | booleano ou null | `null` = não informado |
| `empreendimento`, `previsao_entrega` | null | Ainda não cadastrados |
| `video` | texto ou null | Só no detalhe |
| `atualizado_em` | data ISO 8601 (UTC) | Última atualização do cadastro |

**Nunca aparecem** na API: proprietário, parceiro, código ou link do parceiro, divisão de comissão, origem do cadastro, observações internas, pontos de atenção, dados de leads ou de clientes.

## 4. Exemplos reais (03/12/2026)

### 4.1 Lista com filtros

```http
GET /v1/imoveis?cidade=jaragua-do-sul&tipo=apartamento&preco_max=400000&dormitorios_min=2&ordenar=preco_desc&por_pagina=2
```

```json
{
  "dados": [
    {
      "id": "DM-429",
      "codigo": "DM-429",
      "slug": "apartamento-sao-luis-jaragua-do-sul-dm429",
      "titulo": "Apartamento com suíte e sacada com churrasqueira no São Luís",
      "resumo": "Dois quartos, sendo uma suíte, sacada com churrasqueira e móveis sob medida, em rua asfaltada.",
      "url": "https://andersoncostaimoveis.com.br/imovel/apartamento-sao-luis-jaragua-do-sul-dm429/",
      "tipo": "apartamento",
      "tipo_nome": "Apartamento",
      "finalidade": "venda",
      "condicao": "usado",
      "situacao": "Usado",
      "mobiliado": "Semi-mobiliado",
      "status": "disponivel",
      "cidade": "Jaraguá do Sul",
      "cidade_slug": "jaragua-do-sul",
      "bairro": "São Luís",
      "bairro_slug": "sao-luis",
      "estado": "SC",
      "valores": { "moeda": "BRL", "venda": 400000, "sob_consulta": false, "locacao": null, "condominio": null, "iptu": null },
      "areas": { "unidade": "m2", "privativa": 67.55, "terreno": null, "total": null },
      "dormitorios": 2,
      "suites": 1,
      "banheiros": 1,
      "vagas": 2,
      "imagem_principal": {
        "ordem": 1,
        "url": "https://fotos.anderson-ebc.workers.dev/limpas/dm-429/01.jpg?v=mwwhguzl",
        "url_leve": "https://fotos.anderson-ebc.workers.dev/limpas/dm-429/01-p.jpg?v=mwwhguzl",
        "formato": "jpeg"
      },
      "total_imagens": 15,
      "caracteristicas": ["Suíte e mais um quarto", "Sacada integrada com churrasqueira", "Móveis sob medida negociáveis", "Ar condicionado e gás individual", "Aceita financiamento"],
      "condicoes_comerciais": { "aceita_financiamento": true, "aceita_permuta": null },
      "empreendimento": null,
      "previsao_entrega": null,
      "atualizado_em": "2026-12-03T09:13:21.32+00:00"
    }
  ],
  "paginacao": { "pagina": 1, "por_pagina": 2, "total": 40, "total_paginas": 20 }
}
```

(Segundo item omitido. O total varia conforme o cadastro.)

### 4.2 Detalhe

```http
GET /v1/imoveis/DM-330
```

```json
{
  "dados": {
    "id": "DM-330",
    "codigo": "DM-330",
    "slug": "apartamento-vila-baependi-jaragua-do-sul-dm330",
    "titulo": "Apartamento mobiliado com vaga coberta na Vila Baependi",
    "resumo": "Apartamento mobiliado de 2 quartos, com vaga coberta, sol da manhã, piscina e academia.",
    "descricao": "Apartamento de 57,17 m² de área privativa, com dois quartos, um banheiro e uma vaga de garagem coberta. (...)",
    "url": "https://andersoncostaimoveis.com.br/imovel/apartamento-vila-baependi-jaragua-do-sul-dm330/",
    "tipo": "apartamento",
    "tipo_nome": "Apartamento",
    "finalidade": "venda",
    "condicao": "usado",
    "situacao": "Usado",
    "mobiliado": "Mobiliado",
    "status": "disponivel",
    "cidade": "Jaraguá do Sul",
    "cidade_slug": "jaragua-do-sul",
    "bairro": "Vila Baependi",
    "bairro_slug": "vila-baependi",
    "estado": "SC",
    "valores": { "moeda": "BRL", "venda": 375000, "sob_consulta": false, "locacao": null, "condominio": 400, "iptu": null },
    "areas": { "unidade": "m2", "privativa": 57.17, "terreno": null, "total": null },
    "dormitorios": 2,
    "suites": 0,
    "banheiros": 1,
    "vagas": 1,
    "imagem_principal": {
      "ordem": 1,
      "url": "https://fotos.anderson-ebc.workers.dev/limpas/dm-330/01.jpg?v=mwwdwela",
      "url_leve": "https://fotos.anderson-ebc.workers.dev/limpas/dm-330/01-p.jpg?v=mwwdwela",
      "formato": "jpeg"
    },
    "total_imagens": 15,
    "caracteristicas": ["57,17 m² de área privativa", "Mobiliado, com móveis sob medida", "Vaga de garagem coberta", "Piscina e academia", "Sol da manhã"],
    "condicoes_comerciais": { "aceita_financiamento": true, "aceita_permuta": null },
    "empreendimento": null,
    "previsao_entrega": null,
    "atualizado_em": "2026-12-03T09:13:23.599+00:00",
    "imagens": [
      { "ordem": 1, "url": "https://fotos.anderson-ebc.workers.dev/limpas/dm-330/01.jpg?v=mwwdwela", "url_leve": "https://fotos.anderson-ebc.workers.dev/limpas/dm-330/01-p.jpg?v=mwwdwela", "formato": "jpeg" },
      { "ordem": 2, "url": "https://fotos.anderson-ebc.workers.dev/limpas/dm-330/02.jpg?v=mwwdwela", "url_leve": "https://fotos.anderson-ebc.workers.dev/limpas/dm-330/02-p.jpg?v=mwwdwela", "formato": "jpeg" }
    ],
    "video": null
  }
}
```

(Galeria encurtada: o imóvel tem 15 imagens.)

### 4.3 Filtros

```http
GET /v1/imoveis/filtros
```

```json
{
  "dados": {
    "cidades": [
      { "slug": "jaragua-do-sul", "nome": "Jaraguá do Sul", "estado": "SC", "total": 324 },
      { "slug": "guaramirim", "nome": "Guaramirim", "estado": "SC", "total": 13 }
    ],
    "bairros": [
      { "slug": "tres-rios-do-norte", "nome": "Três Rios do Norte", "cidade_slug": "jaragua-do-sul", "total": 38 }
    ],
    "tipos": [
      { "slug": "casa-geminada", "nome": "Geminado", "total": 118 },
      { "slug": "apartamento", "nome": "Apartamento", "total": 110 }
    ],
    "condicoes": [
      { "slug": "pronto_para_morar", "total": 190 },
      { "slug": "usado", "total": 84 }
    ],
    "finalidades": [{ "slug": "venda", "total": 355 }],
    "preco": { "moeda": "BRL", "minimo": 185000, "maximo": 2770000 },
    "ordenacoes": ["preco_asc", "preco_desc", "atualizado_desc", "atualizado_asc"],
    "total_imoveis": 355
  }
}
```

(Listas encurtadas.)

## 5. Erros

Formato único: `{ "erro": { "codigo": "...", "mensagem": "..." } }`, com `Cache-Control: no-store`.

| HTTP | `codigo` | Quando |
|---|---|---|
| 400 | `parametro_invalido` | Parâmetro desconhecido, fora do intervalo ou mal formatado |
| 403 | (página HTML) | Firewall do Supabase bloqueou um padrão de ataque antes de chegar à API |
| 404 | `nao_encontrado` | Imóvel inexistente, vendido, oculto ou em rascunho |
| 404 | `rota_inexistente` | Caminho inválido |
| 405 | `metodo_nao_permitido` | Qualquer método diferente de `GET`/`OPTIONS` |
| 422 | `dominio_nao_permitido`, `url_nao_e_imovel` | `resolve` com URL de outro site ou que não é ficha de imóvel |
| 429 | `limite_excedido` | Mais de 60 requisições no minuto. Respeite o cabeçalho `Retry-After` (segundos). |
| 500 | `erro_interno` | Falha inesperada. Tente de novo; não expõe detalhes internos. |

Exemplos reais:

```json
{"erro":{"codigo":"nao_encontrado","mensagem":"Imóvel não encontrado ou não está disponível."}}
{"erro":{"codigo":"parametro_invalido","mensagem":"\"preco_min\" precisa ser um número inteiro."}}
{"erro":{"codigo":"dominio_nao_permitido","mensagem":"Só são aceitos endereços de andersoncostaimoveis.com.br."}}
{"erro":{"codigo":"metodo_nao_permitido","mensagem":"A API é somente leitura (GET)."}}
```

## 6. Cache e atualização dos dados

- Respostas `200` saem com `Cache-Control: public, max-age=60`. O navegador pode reaproveitar por até 60 segundos.
- A API lê o banco a cada consulta. Mudança de preço ou imóvel marcado como vendido aparece em até 1 minuto, sem depender de publicar o site.
- Antes de gerar o PDF, recarregue o detalhe dos imóveis escolhidos (`/v1/imoveis/{codigo}`) para garantir preço e disponibilidade atuais.

## 7. CORS

- O cabeçalho `Access-Control-Allow-Origin` só é enviado para as origens da variável `API_ORIGENS` (hoje o Netlify do Crédito Expresso e o próprio site). Outras origens recebem a resposta sem CORS e o navegador bloqueia.
- CORS não é autenticação: a API é pública por definição e só entrega o que já está no site.
- Para incluir um domínio novo (ex.: quando o Crédito Expresso ganhar domínio próprio), defina no Supabase, em Edge Functions > Secrets: `API_ORIGENS=https://magenta-meerkat-614e09.netlify.app,https://andersoncostaimoveis.com.br,https://novo-dominio.com.br`. Vale na próxima requisição, sem novo deploy.

## 8. Imagens e PDF

| Onde ficam | CORS | Situação |
|---|---|---|
| `ngvnlaxtstjqmsoillne.supabase.co/storage/...` | `*` | Testado do Netlify: carrega e exporta no canvas |
| `fotos.anderson-ebc.workers.dev/...` | liberado | Testado do Netlify: carrega |
| `andersoncostaimoveis.com.br/fotos/...` (12 imóveis antigos, `AC-00xx`) | `*` após a próxima publicação do site | Antes da publicação, essas imagens falham no navegador |

- `url`: até 1280 px, em torno de 80 KB. É a recomendada para o PDF.
- `url_leve`: em torno de 540 a 720 px e 35 a 60 KB, para miniaturas e listas.
- `formato`: `jpeg` na maioria; `webp` nos imóveis `AC-00xx`. O jsPDF não aceita WebP direto, então converta pelo canvas (código abaixo converte tudo para JPEG).
- Não há proxy de imagens. O app baixa direto da origem, sem passar URL arbitrária para o servidor.

## 9. Integração em JavaScript (fetch)

```js
const API = 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-imoveis';

async function api(caminho) {
  const r = await fetch(API + caminho, { headers: { Accept: 'application/json' } });
  if (r.status === 429) {
    const espera = Number(r.headers.get('Retry-After') || 60);
    throw new Error(`Muitas consultas. Tente de novo em ${espera} s.`);
  }
  const corpo = await r.json();
  if (!r.ok) throw new Error(corpo?.erro?.mensagem || `Erro ${r.status}`);
  return corpo;
}

// 1) Imóveis compatíveis com o poder de compra calculado
async function imoveisCompativeis({ poderDeCompra, cidade = 'jaragua-do-sul', tipos = [], dormitorios = 0, pagina = 1 }) {
  const p = new URLSearchParams({ preco_max: String(Math.floor(poderDeCompra)), cidade, ordenar: 'preco_desc', por_pagina: '20', pagina: String(pagina) });
  if (tipos.length) p.set('tipo', tipos.join(','));
  if (dormitorios) p.set('dormitorios_min', String(dormitorios));
  return api('/v1/imoveis?' + p);   // { dados: [...], paginacao: {...} }
}

// 2) Ficha completa (antes de gerar o PDF, para pegar preço e status atuais)
const detalhe = (codigo) => api('/v1/imoveis/' + encodeURIComponent(codigo)).then((r) => r.dados);

// 3) Corretor cola o link do anúncio
const porLink = (url) => api('/v1/imoveis/resolve?url=' + encodeURIComponent(url)).then((r) => r.dados);

// Formatação de preço no padrão do site (R$ 375.000)
const brl = (v) => (v == null ? 'Sob consulta' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
```

### 9.1 Imagem para o PDF (jsPDF ou similar)

```js
// Baixa a imagem com CORS, converte para JPEG (resolve também o WebP) e devolve dataURL + proporção
async function imagemParaPdf(url, larguraMax = 1280) {
  const r = await fetch(url, { mode: 'cors' });
  if (!r.ok) throw new Error('Imagem indisponível (' + r.status + ')');
  const bmp = await createImageBitmap(await r.blob());
  const escala = Math.min(1, larguraMax / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL('image/jpeg', 0.85), proporcao: c.height / c.width };
}

// Uso com jsPDF
// const { dataUrl, proporcao } = await imagemParaPdf(imovel.imagem_principal.url);
// doc.addImage(dataUrl, 'JPEG', x, y, largura, largura * proporcao);
// Se a principal falhar, tente a próxima de imovel.imagens.
```

## 10. Segurança

- Só leitura: qualquer método além de `GET`/`OPTIONS` recebe `405`. A função não tem código de escrita no cadastro; a única gravação é o contador de requisições.
- Só imóveis com status `disponivel`, com título, slug e pelo menos uma foto. Vendidos, reservados, ocultos e rascunhos nunca aparecem.
- Lista fechada de campos montada numa view do banco (`api_imoveis_publicos`), lida só pela função. O preço marcado como "não visível" já sai do banco como `null`.
- Validação de todos os parâmetros por lista branca e limites. As consultas usam o cliente do banco com parâmetros, sem SQL montado por texto.
- Rate limit por IP, guardado só como hash (sem IP em texto).
- Nenhuma chave no app. A chave pública do site também não lê mais as colunas internas da tabela de imóveis (ajuste feito junto com esta API).

## 11. Testes

Script: `node scripts/testar-api-imoveis.mjs [URL_BASE]`. Para incluir o teste de limite: `TESTAR_LIMITE=1 node scripts/testar-api-imoveis.mjs` (gasta o limite daquele minuto).

Resultado da execução em 03/12/2026 contra produção: **22 de 23 passaram**.

- Saúde da API.
- Lista e paginação: páginas sem repetição, página vazia além do fim e limite de 50 por página.
- Filtros e ordenação: preço, cidade e tipo combinados; dormitórios, vagas, área e condição; ordenação por preço; busca por código.
- Consultas de um imóvel: detalhe por código e por slug, imóvel inexistente (404), vendido DM-474 (404 no detalhe e no resolve) e resolução por URL com UTM.
- Proteção: recusa de outros domínios e endereços internos (SSRF), parâmetros inválidos e tentativa de injeção, escrita bloqueada (POST/PUT/PATCH/DELETE).
- Origem: CORS para a origem autorizada, CORS negado para origem desconhecida e preflight.
- Dados sensíveis: varredura de campos sensíveis nas respostas, e a chave pública sem acesso às colunas internas nem à view.
- Limite: bloqueio `429`.

Falhou: o carregamento de imagens dos imóveis DM-512 e DM-533. As fotos estão cadastradas, mas os arquivos não existem no storage. É problema de cadastro, não da API, e afeta o site também.

Teste feito no navegador, a partir do próprio Netlify do Crédito Expresso, com as imagens principais dos 355 imóveis:

| Origem | Resultado |
|---|---|
| Supabase Storage e worker de fotos | Carregaram. Na ficha DM-330, a imagem foi desenhada no canvas e exportada em JPEG, o mesmo processo do PDF. |
| Hostinger (12 imóveis `AC-00xx`) | Bloqueadas por falta de CORS até a próxima publicação do site. |

Mudança de preço e de disponibilidade:

- A API lê o banco a cada consulta. Conferi os preços dos 355 imóveis da API contra o banco e bateram.
- A disponibilidade foi verificada com o DM-474, marcado como vendido: já não aparece.

## 12. Publicação e rollback

**Publicação**

- Função: Supabase Edge Function `api-imoveis`, com `verify_jwt = false` (é pública). Deploy pelo painel ou CLI: `supabase functions deploy api-imoveis --no-verify-jwt`.
- Banco: migration `supabase/migrations/021_api_publica_imoveis.sql`.
- Cabeçalho de CORS das fotos antigas: `public/.htaccess`, que vai junto com a publicação normal do site ("Publicar site").
- Variáveis opcionais em Edge Functions > Secrets:

| Variável | Padrão |
|---|---|
| `API_ORIGENS` | Netlify do Crédito Expresso e o site |
| `API_LIMITE_MIN` | `60` |

**Rollback**

- Tirar a API do ar: apagar ou desativar a função `api-imoveis` no painel. O site não depende dela.
- Voltar uma versão da função: reimplantar o arquivo da versão anterior do Git.
- Banco: o SQL de reversão está no fim da migration 021. Não recomendo reabrir as colunas internas para a chave pública, porque isso expõe de novo os dados de comissão e de parceiros.

## 13. Limitações conhecidas

- Só imóveis à venda. Locação, empreendimento, previsão de entrega e área total não existem no cadastro e voltam `null`.
- O IPTU segue o anúncio de origem e pode estar anual ou mensal. Não use em cálculo sem conferir.
- A URL base é do Supabase. Um endereço no próprio domínio (`/api/v1`) exigiria proxy, que a hospedagem compartilhada não oferece.
- O rate limit é por IP. Vários corretores no mesmo escritório dividem as 60 consultas por minuto.
- `resolve` não entende links de landing pages, curadorias nem os endereços antigos `ac-00xx` com redirecionamento.
- Imóveis em que o cadastro aponta fotos ainda não enviadas (hoje DM-512 e DM-533) aparecem, mas a imagem falha. O app deve tentar a próxima imagem ou mostrar um espaço reservado.
