# API financeira · Crédito Expresso PRO

API pública e somente leitura com os parâmetros financeiros do motor do Crédito Expresso PRO:

- indicadores econômicos do Banco Central;
- taxas de financiamento imobiliário por instituição;
- regras do Minha Casa, Minha Vida (urbano e rural), Classe Média, Pró-Cotista e SFH;
- tabela oficial de municípios do FGTS (limite das Faixas 1 e 2 por código IBGE);
- condições bancárias em 4 camadas (média BCB, Open Finance, comercial anunciada, negociada);
- motor de regras (`/v1/avaliar`) que separa limite normativo, comercial, capacidade de pagamento e avaliação.

É independente da API de imóveis: tem função, tabelas e rotinas próprias.

Tudo o que está aqui foi executado e conferido em **03/12/2026** (versão 1.0.0 entre 20h e 21h UTC; complementação 1.1.0 entre 22h e 23h30 UTC). Os exemplos são respostas reais. O documento não contém chaves, tokens nem credenciais.

## 1. Resumo

| Item | Valor |
|---|---|
| URL base | `https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira` |
| Versão | `v1` no caminho; `1.1.0` no `/v1/health` |
| Autenticação | Nenhuma para leitura. Operações administrativas exigem token do cron ou login de administrador. |
| Métodos públicos | `GET` e `OPTIONS` |
| CORS | `https://mute-snow-ee4b.andercst.workers.dev`, `https://magenta-meerkat-614e09.netlify.app`, `https://andersoncostaimoveis.com.br` |
| Cache | `Cache-Control: public, max-age=300` (`/v1/atualizacoes`: 30 s); cache em memória de 60 s na função |
| Limite | 60 requisições por minuto por IP; acima disso `429` com `Retry-After: 60` |
| Dados pessoais | Nenhum. As consultas às fontes usam só parâmetros fixos. O app não envia dados de clientes para a API. |

## 2. Fontes

### 2.1 Fontes que funcionam de forma automatizada

**Banco Central, SGS (séries temporais)**

- Endpoint: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{código}/dados/ultimos/20?formato=json`.
- Os nomes e unidades das séries foram conferidos no serviço oficial de metadados (`https://www3.bcb.gov.br/wssgs/services/FachadaWSSGS?method=getUltimoValorXML&codigoSerie={código}`) e no portal de dados abertos.

| Código API | Série SGS | Nome oficial | Unidade | Periodicidade |
|---|---|---|---|---|
| `selic_meta` | 432 | Taxa de juros - Meta Selic definida pelo Copom | % a.a. | diária |
| `selic_diaria` | 11 | Taxa de juros - Selic | % a.d. | diária |
| `selic_efetiva` | 1178 | Taxa de juros - Selic anualizada base 252 | % a.a. | diária |
| `selic_mes` | 4189 | Taxa de juros - Selic acumulada no mês anualizada base 252 | % a.a. | mensal |
| `tr_diaria` | 226 | Taxa referencial (TR) | % a.m. | diária (período de 1 mês iniciado no dia) |
| `tr_mensal` | 7811 | Taxa referencial (TR) - Primeiro dia do mês | % a.m. | mensal |
| `ipca_mensal` | 433 | Índice nacional de preços ao consumidor-amplo (IPCA) | var. % mensal | mensal |
| `ipca_12m` | 13522 | IPCA - em 12 meses | % | mensal |
| `incc_mensal` | 192 | Índice nacional de custo da construção (INCC) | var. % mensal | mensal |
| `incc_m_mensal` | 7456 | Índice Nacional de Custo da Construção-Mercado (INCC-M) | var. % mensal | mensal |
| `juros_imob_mercado_aa` | 20772 | Taxa média de juros, recursos direcionados, PF, financiamento imobiliário com taxas de mercado | % a.a. | mensal |
| `juros_imob_regulado_aa` | 20773 | Idem, com taxas reguladas | % a.a. | mensal |
| `juros_imob_total_aa` | 20774 | Idem, total | % a.a. | mensal |
| `juros_imob_mercado_am` | 25497 | Taxa média mensal de juros, PF, financiamento imobiliário com taxas de mercado | % a.m. | mensal |
| `juros_imob_regulado_am` | 25498 | Idem, com taxas reguladas | % a.m. | mensal |
| `juros_imob_total_am` | 25499 | Idem, total | % a.m. | mensal |

INCC: o índice é da FGV, mas a série é redistribuída pelo próprio SGS do Banco Central. Não há chave nem licença envolvidas.

**Banco Central, taxas de juros por instituição (OData)**

- Serviço: `https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/odata/TaxasJurosMensalPorMes`, com filtro por `Modalidade`. Mensal.
- As modalidades foram conferidas em `ParametrosConsulta`:

| Código | Modalidade | Tipo | Indexador |
|---|---|---|---|
| 903101 | Financiamento imobiliário com taxas de mercado - Prefixado | mercado | prefixado |
| 903201 | Financiamento imobiliário com taxas de mercado - Pós-fixado referenciado em TR | mercado | TR |
| 903203 | Financiamento imobiliário com taxas de mercado - Pós-fixado referenciado em IPCA | mercado | IPCA |
| 905101 | Financiamento imobiliário com taxas reguladas - Prefixado | regulada | prefixado |
| 905201 | Financiamento imobiliário com taxas reguladas - Pós-fixado referenciado em TR | regulada | TR |
| 905203 | Financiamento imobiliário com taxas reguladas - Pós-fixado referenciado em IPCA | regulada | IPCA |

**Open Finance Brasil, dados abertos de financiamentos (`personal-financings`)**

- Os endpoints são descobertos no diretório oficial `https://data.directory.openbankingbrasil.org.br/participants`.
- Cada banco publica faixas de taxas praticadas (mínima, máxima e distribuição de clientes por faixa) para os produtos SFH e SFI. Não há autenticação.

**Ministério das Cidades, página MCMV-FGTS**

- Endereço: `https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts`.
- Texto oficial com faixas de renda, quadro de taxas (cotista e não cotista, por região), subsídios, tetos, prazo e Pró-Cotista.
- É monitorada diariamente.

### 2.2 Fontes sem integração automatizada

| Fonte | Resultado do teste | Como fica |
|---|---|---|
| Open Finance da **Caixa**, **Sicoob** e **Bradesco** | `invalid peer certificate: Unknown`. Os três usam certificado de cadeia não reconhecida pelo ambiente do Supabase (provavelmente ICP-Brasil). | Esses bancos aparecem só com as médias do Banco Central. Correção possível: incluir a cadeia de certificados oficial na função, depois de validar a origem do certificado. |
| Diário Oficial da União (`in.gov.br`), página e busca | HTTP 404 para acesso a partir do servidor | Monitoramento manual. A fonte está cadastrada como não automatizada. |
| Tabela de municípios da Caixa (teto das Faixas 1 e 2 por município) | HTTP 403 | O teto fica registrado como faixa de R$ 210 mil a R$ 275 mil, com `depende_municipio: true`. |
| Simuladores dos bancos | Não testados de propósito: exigem navegação interativa, CAPTCHA ou login | Fora do escopo. A API não contorna autenticação nem mecanismos de segurança. |
| Conselho Curador do FGTS e CMN (resoluções) | Sem API pública de normativos identificada | As mudanças chegam pela página do MCID, que é monitorada. |
| Ofertas comerciais vigentes dos bancos | Nenhum banco publica API de taxa comercial vigente | O campo `oferta_comercial_vigente` é sempre `null`. |

## 3. Natureza das taxas (importante para o motor)

| Tipo | De onde vem | O que é | O que **não** é |
|---|---|---|---|
| `media_historica_bcb` | Banco Central, mensal | Taxa média efetivamente praticada pela instituição no mês de referência, por modalidade | Oferta vigente ou taxa garantida |
| `faixa_praticada_publicada_pelo_banco` | Open Finance | Faixa mínima e máxima e distribuição de clientes, publicadas pelo banco | Proposta personalizada |
| Regras MCMV, Classe Média e Pró-Cotista | Ministério das Cidades | Taxas **nominais** anuais do programa, definidas em norma | Taxa efetiva ou CET (a fonte não informa) |
| Proposta personalizada | Só o banco, após análise de crédito | Não disponível via API | |

Unidade do Open Finance: os campos vêm como fração decimal (0,0093 = 0,93%). A resposta não declara a periodicidade. Os valores batem com taxa mensal (o Santander publica 0,93% a 1,05% no SFH com TR, e o Banco Central mede 0,97% a.m. para o mesmo banco), mas trate como dado informativo.

## 4. Endpoints

Erros seguem o formato `{"erro":{"codigo":"...","mensagem":"..."}}`.

| Endpoint | Parâmetros | Retorna |
|---|---|---|
| `GET /v1/health` | nenhum | Situação da API e da última execução de cada rotina. Não conta no limite. |
| `GET /v1/indicadores` | `codigo` (opcional), `historico` (1 a 120, exige `codigo`) | Os 16 indicadores com valor, unidade, data de referência, série, fonte, URL oficial, última consulta e situação |
| `GET /v1/bancos` | `todas=1` (opcional) | As 7 instituições com médias do Banco Central e faixas do Open Finance. `todas=1` inclui o ranking de todas as instituições do mês. |
| `GET /v1/mcmv` | `incluir_pendentes=1` (opcional) | Regras vigentes de MCMV e Classe Média |
| `GET /v1/pro-cotista` | `incluir_pendentes=1` (opcional) | Regras vigentes do Pró-Cotista |
| `GET /v1/regras` | `programa` (`mcmv`, `mcmv_classe_media`, `pro_cotista`), `situacao` (`vigente`, `pendente_validacao`, `substituida`, `rejeitada`) | Base versionada completa |
| `GET /v1/atualizacoes` | nenhum | Últimas 30 sincronizações, alterações detectadas e situação das fontes |
| `GET /v1/configuracao` | nenhum | Parâmetros consolidados para o motor: só regras vigentes e indicadores validados, mais a lista de pendências. Cabeçalho `X-Config-Versao`. |

Regras de validação dos parâmetros:

- Parâmetro desconhecido ou inválido retorna `400 parametro_invalido`.
- Rota inexistente retorna `404`.
- `POST`, `PUT`, `PATCH` e `DELETE` nas rotas públicas retornam `405`.

### 4.1 Situação de cada indicador

| `situacao` | Significado |
|---|---|
| `validado` | Valor conferido e dentro do prazo esperado |
| `desatualizado` | Última referência com mais de 7 dias (séries diárias) ou 100 dias (mensais). O valor exibido é o último válido. |
| `aguardando` | Ainda não houve leitura válida |

### 4.2 Administração (não usar no app)

Todas as rotas administrativas exigem `POST` com o token do cron no corpo ou `Authorization: Bearer {login de administrador do site}`. Sem isso, a resposta é `401`.

| Rota | Função |
|---|---|
| `POST /v1/admin/sync` `{"rotina":"tudo|indicadores|bancos|normas"}` | Executa a sincronização |
| `POST /v1/admin/alteracoes/{id}` `{"decisao":"aprovar|rejeitar","observacao":"..."}` | Decide uma alteração detectada. Aprovar um indicador suspeito aplica o valor. |
| `POST /v1/admin/regras` `{programa, chave, descricao, valor, fonte_id, url_oficial, ...}` | Cadastra uma nova versão de regra. Ela entra **sempre** como pendente. |
| `POST /v1/admin/regras/{id}/validar` ou `/rejeitar` | Validar torna a regra vigente e marca a anterior como substituída, com data de fim |

## 5. Exemplos reais

### 5.1 `GET /v1/health`

```json
{"status":"ok","versao":"1.0.0","ultima_sincronizacao":{"normas":{"status":"ok","concluido_em":"2026-12-03T20:53:10.746+00:00"},"indicadores":{"status":"ok","concluido_em":"2026-12-03T20:52:44.331+00:00"},"bancos":{"status":"parcial","concluido_em":"2026-12-03T20:49:06.3+00:00"}}}
```

`bancos` aparece como `parcial` por causa dos três bancos com certificado não reconhecido (seção 2.2).

### 5.2 `GET /v1/indicadores?codigo=tr_mensal&historico=3`

```json
{
  "dados": [
    {
      "codigo": "tr_mensal",
      "nome": "Taxa referencial (TR), primeiro dia do mês",
      "valor": 0.1705,
      "unidade": "% a.m.",
      "periodicidade": "mensal",
      "data_referencia": "2026-12-01",
      "data_fim": null,
      "serie_sgs": 7811,
      "fonte": { "id": "bcb_sgs", "nome": "Sistema Gerenciador de Séries Temporais (SGS)", "orgao": "Banco Central do Brasil" },
      "url_oficial": "https://api.bcb.gov.br/dados/serie/bcdata.sgs.7811/dados",
      "ultima_consulta": "2026-12-03T20:52:43.847+00:00",
      "atualizado_em": "2026-12-03T20:52:43.847+00:00",
      "situacao": "validado",
      "historico": [
        { "data_referencia": "2026-12-01", "valor": 0.1705, "data_fim": null },
        { "data_referencia": "2026-11-01", "valor": 0.1196, "data_fim": null },
        { "data_referencia": "2026-10-01", "valor": 0.1616, "data_fim": null }
      ]
    }
  ]
}
```

**Valores lidos em 03/12/2026**

| Indicador | Valor | Referência |
|---|---|---|
| Meta Selic | 13,75% a.a. | 03/12 |
| Selic efetiva | 13,65% a.a. | 02/12 |
| TR mensal | 0,1705% a.m. | 12/2026 |
| TR diária | 0,1688% a.m. | 02/12 |
| IPCA | 0,14% no mês; 4,63% em 12 meses | 10/2026 |
| INCC | 0,37% | 10/2026 |
| INCC-M | 0,30% | 11/2026 |
| Taxa média imobiliária (PF) | 14,05% a.a. mercado; 10,26% a.a. regulada; 10,69% a.a. total | 10/2026 |

### 5.3 `GET /v1/bancos` (uma instituição; Open Finance com um produto)

```json
{
  "dados": {
    "aviso": "Médias do Banco Central são taxas médias já praticadas pela instituição em operações contratadas no mês de referência. Faixas do Open Finance são publicadas pelo próprio banco sobre operações realizadas. Nenhum dos dois é oferta comercial vigente nem proposta personalizada; a taxa do cliente depende de análise de crédito.",
    "periodo_bcb": "2026-10",
    "periodo_open_finance": "2026-12",
    "instituicoes": [
      {
        "chave": "santander",
        "nome": "Santander",
        "cnpj8": "90400888",
        "medias_bcb": {
          "natureza": "media_historica_bcb",
          "periodo_referencia": "2026-10",
          "modalidades": [
            { "modalidade": "903201 Financiamento imobiliário com taxas de mercado - Pós-fixado referenciado em TR", "tipo_taxa": "mercado", "indexador": "tr", "taxa_aa": 12.32, "taxa_am": 0.97, "posicao_ranking": 10, "unidade": "% a.a. e % a.m. (taxa média)" },
            { "modalidade": "905201 Financiamento imobiliário com taxas reguladas - Pós-fixado referenciado em TR", "tipo_taxa": "regulada", "indexador": "tr", "taxa_aa": 11.86, "taxa_am": 0.94, "posicao_ranking": 13, "unidade": "% a.a. e % a.m. (taxa média)" },
            { "modalidade": "903101 Financiamento imobiliário com taxas de mercado - Prefixado", "tipo_taxa": "mercado", "indexador": "prefixado", "taxa_aa": 14.98, "taxa_am": 1.17, "posicao_ranking": 2, "unidade": "% a.a. e % a.m. (taxa média)" }
          ],
          "disponivel": true,
          "url_oficial": "https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/odata/TaxasJurosMensalPorMes"
        },
        "open_finance": {
          "natureza": "faixa_praticada_publicada_pelo_banco",
          "periodo_coleta": "2026-12",
          "disponivel": true,
          "produtos": [
            {
              "modalidade": "FINANCIAMENTO_IMOBILIARIO_SISTEMA_FINANCEIRO_HABITACAO_SFH",
              "indexador": "POS_FIXADO_TR_TBF",
              "taxa_min": 0.91,
              "taxa_max": 1.05,
              "unidade": "% (convertido de fração decimal; a resposta não declara a periodicidade, valores compatíveis com taxa mensal)",
              "distribuicao": [
                { "taxa": 0.93, "faixa": "1_FAIXA", "clientes_pct": 65.04 },
                { "taxa": 0.95, "faixa": "2_FAIXA", "clientes_pct": 33.25 },
                { "taxa": 0.99, "faixa": "3_FAIXA", "clientes_pct": 0.73 },
                { "taxa": 1.05, "faixa": "4_FAIXA", "clientes_pct": 0.97 }
              ],
              "garantias": ["ALIENACAO_FIDUCIARIA"],
              "condicoes": "Financiamento destinado à Pessoa Física para aquisição de imóvel residencial ou comercial. (...)"
            }
          ],
          "url_oficial": "https://openbanking.api.santander.com.br/open-banking/opendata-financings/v1/personal-financings"
        },
        "oferta_comercial_vigente": null
      }
    ]
  }
}
```

**Taxa média do Banco Central em 10/2026 (% a.a.), pós-fixado em TR**

| Instituição | Mercado | Regulada | Open Finance |
|---|---|---|---|
| Caixa | 11,97 | 7,87 | indisponível (certificado) |
| Banco do Brasil | 14,42 | 10,56 | ok |
| Sicredi | 12,23 | 10,64 | ok |
| Sicoob | 10,93 | 9,89 | indisponível (certificado) |
| Bradesco | 12,27 | 11,78 | indisponível (certificado) |
| Itaú | 12,22 | 11,86 | ok |
| Santander | 12,32 | 11,86 | ok |

### 5.4 Uma regra vigente (`GET /v1/mcmv`, item)

```json
{
  "id": 9,
  "programa": "mcmv",
  "chave": "teto_imovel_faixa_3",
  "descricao": "Valor máximo do imóvel, Faixa 3",
  "valor": { "valor": 400000 },
  "unidade": "R$",
  "modalidade": "urbano",
  "versao": 1,
  "vigencia_inicio": null,
  "vigencia_fim": null,
  "publicado_em": null,
  "ato_normativo": "Aprovado pelo Conselho Curador do FGTS em 24/03/2026",
  "fonte_id": "mcid_mcmv_fgts",
  "url_oficial": "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts",
  "situacao": "vigente",
  "ultima_consulta": "2026-12-03T20:53:10.434+00:00",
  "validado_por": "carga inicial (texto oficial MCID)",
  "validado_em": "2026-12-03T20:43:05.983858+00:00",
  "observacao": "Em qualquer parte do país."
}
```

### 5.5 `GET /v1/configuracao` (resposta completa, real)

Resposta integral obtida em 2026-12-03T23:10:22.791Z (versão `16195486c5df2be3`), sem cortes. O app deve ler só esta rota no início da sessão e guardar o `versao_config` (também no cabeçalho `X-Config-Versao`).

```json
{
  "dados": {
    "versao_config": "16195486c5df2be3",
    "gerado_em": "2026-12-03T23:10:22.791Z",
    "indicadores": {
      "selic_meta": {
        "valor": 13.75,
        "unidade": "% a.a.",
        "data_referencia": "2026-12-03",
        "situacao": "validado"
      },
      "selic_efetiva": {
        "valor": 13.65,
        "unidade": "% a.a.",
        "data_referencia": "2026-12-03",
        "situacao": "validado"
      },
      "tr_mensal": {
        "valor": 0.1705,
        "unidade": "% a.m.",
        "data_referencia": "2026-12-01",
        "situacao": "validado"
      },
      "tr_diaria": {
        "valor": 0.1688,
        "unidade": "% a.m.",
        "data_referencia": "2026-12-02",
        "situacao": "validado"
      },
      "ipca_mensal": {
        "valor": 0.14,
        "unidade": "var. % mensal",
        "data_referencia": "2026-10-01",
        "situacao": "validado"
      },
      "ipca_12m": {
        "valor": 4.63,
        "unidade": "%",
        "data_referencia": "2026-10-01",
        "situacao": "validado"
      },
      "incc_mensal": {
        "valor": 0.37,
        "unidade": "var. % mensal",
        "data_referencia": "2026-10-01",
        "situacao": "validado"
      },
      "incc_m_mensal": {
        "valor": 0.3,
        "unidade": "var. % mensal",
        "data_referencia": "2026-11-01",
        "situacao": "validado"
      }
    },
    "mercado": {
      "taxa_media_imobiliario_mercado_aa": {
        "valor": 14.05,
        "unidade": "% a.a.",
        "data_referencia": "2026-10-01",
        "situacao": "validado"
      },
      "taxa_media_imobiliario_regulado_aa": {
        "valor": 10.26,
        "unidade": "% a.a.",
        "data_referencia": "2026-10-01",
        "situacao": "validado"
      },
      "taxa_media_imobiliario_total_aa": {
        "valor": 10.69,
        "unidade": "% a.a.",
        "data_referencia": "2026-10-01",
        "situacao": "validado"
      },
      "por_instituicao": [
        {
          "chave": "caixa",
          "nome": "Caixa Econômica Federal",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "regulada",
              "indexador": "prefixado",
              "taxa_aa": 10.94
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 7.87
            },
            {
              "tipo_taxa": "mercado",
              "indexador": "prefixado",
              "taxa_aa": 10.94
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "ipca",
              "taxa_aa": 4.84
            },
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 11.97
            }
          ]
        },
        {
          "chave": "bb",
          "nome": "Banco do Brasil",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 14.42
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 10.56
            }
          ]
        },
        {
          "chave": "sicredi",
          "nome": "Sicredi",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 12.23
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 10.64
            }
          ]
        },
        {
          "chave": "sicoob",
          "nome": "Sicoob",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "mercado",
              "indexador": "ipca",
              "taxa_aa": 10.28
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 9.89
            },
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 10.93
            }
          ]
        },
        {
          "chave": "bradesco",
          "nome": "Bradesco",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 12.27
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 11.78
            }
          ]
        },
        {
          "chave": "itau",
          "nome": "Itaú Unibanco",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 11.86
            },
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 12.22
            }
          ]
        },
        {
          "chave": "santander",
          "nome": "Santander",
          "periodo_referencia": "2026-10",
          "taxas_medias": [
            {
              "tipo_taxa": "mercado",
              "indexador": "tr",
              "taxa_aa": 12.32
            },
            {
              "tipo_taxa": "regulada",
              "indexador": "tr",
              "taxa_aa": 11.86
            },
            {
              "tipo_taxa": "mercado",
              "indexador": "prefixado",
              "taxa_aa": 14.98
            }
          ]
        }
      ],
      "aviso": "Médias do Banco Central são taxas médias já praticadas pela instituição em operações contratadas no mês de referência. Faixas do Open Finance são publicadas pelo próprio banco sobre operações realizadas. Nenhum dos dois é oferta comercial vigente nem proposta personalizada; a taxa do cliente depende de análise de crédito."
    },
    "mcmv": {
      "faixas": [
        {
          "faixa": 1,
          "renda": {
            "max": 3200,
            "min": 0
          },
          "teto_imovel": {
            "max": 275000,
            "min": 210000,
            "regra": "maior valor entre as Tabelas A e B do Anexo I",
            "tabela": "fin_municipios (Caixa, vigência 01/01/2026)",
            "depende_municipio": true
          },
          "taxas_nominais_aa": [
            {
              "faixa": 1,
              "cotista": {
                "n_ne": 4,
                "s_se_co": 4.25
              },
              "renda_max": 2160,
              "renda_min": 0,
              "nao_cotista": {
                "n_ne": 4.5,
                "s_se_co": 4.75
              }
            },
            {
              "faixa": 1,
              "cotista": {
                "n_ne": 4.25,
                "s_se_co": 4.5
              },
              "renda_max": 2850,
              "renda_min": 2160.01,
              "nao_cotista": {
                "n_ne": 4.75,
                "s_se_co": 5
              }
            },
            {
              "faixa": 1,
              "cotista": {
                "n_ne": 4.5,
                "s_se_co": 4.75
              },
              "renda_max": 3200,
              "renda_min": 2850.01,
              "nao_cotista": {
                "n_ne": 5,
                "s_se_co": 5.25
              }
            }
          ]
        },
        {
          "faixa": 2,
          "renda": {
            "max": 5000,
            "min": 3200.01
          },
          "teto_imovel": {
            "max": 275000,
            "min": 210000,
            "regra": "maior valor entre as Tabelas A e B do Anexo I",
            "tabela": "fin_municipios (Caixa, vigência 01/01/2026)",
            "depende_municipio": true
          },
          "taxas_nominais_aa": [
            {
              "faixa": 2,
              "cotista": {
                "n_ne": 4.75,
                "s_se_co": 5
              },
              "renda_max": 3500,
              "renda_min": 3200.01,
              "nao_cotista": {
                "n_ne": 5.25,
                "s_se_co": 5.5
              }
            },
            {
              "faixa": 2,
              "cotista": {
                "n_ne": 5.5,
                "s_se_co": 5.5
              },
              "renda_max": 4000,
              "renda_min": 3500.01,
              "nao_cotista": {
                "n_ne": 6,
                "s_se_co": 6
              }
            },
            {
              "faixa": 2,
              "cotista": {
                "n_ne": 6.5,
                "s_se_co": 6.5
              },
              "renda_max": 5000,
              "renda_min": 4000.01,
              "nao_cotista": {
                "n_ne": 7,
                "s_se_co": 7
              }
            }
          ]
        },
        {
          "faixa": 3,
          "renda": {
            "max": 9600,
            "min": 5000.01
          },
          "teto_imovel": {
            "valor": 400000
          },
          "taxas_nominais_aa": [
            {
              "faixa": 3,
              "cotista": {
                "n_ne": 7.66,
                "s_se_co": 7.66
              },
              "renda_max": 9600,
              "renda_min": 5000.01,
              "nao_cotista": {
                "n_ne": 8.16,
                "s_se_co": 8.16
              }
            }
          ]
        }
      ],
      "subsidio_maximo": {
        "area": "Habitação Popular",
        "norte": 65000,
        "renda_max": 5000,
        "observacao": "Valor depende da fórmula do agente operador; não é calculado por esta API",
        "redutores_pct": {
          "unipessoal": 70,
          "imovel_usado": 50,
          "lote_proprio": 20,
          "imovel_retomado": 30
        },
        "demais_regioes": 55000
      },
      "prazo_maximo": {
        "anos": 35,
        "meses": 420
      },
      "elegibilidade": {
        "itens": [
          "Renda dentro dos limites do programa",
          "Não possuir outro imóvel",
          "Não possuir financiamento habitacional ativo",
          "Análise de crédito aprovada por instituição financeira habilitada",
          "Saldo no FGTS não é obrigatório (exceto Pró-Cotista); saldo existente pode reduzir a entrada"
        ],
        "imovel": [
          "novo",
          "em construção",
          "usado",
          "construção em terreno próprio",
          "terreno + construção"
        ]
      },
      "cotas_financiamento": {
        "SAC": 90,
        "base": "valor_venda",
        "PRICE": 80,
        "origem": "contrapartida mínima de 20%, reduzida a 10% com SAC",
        "tambem_limitado_por": [
          "capacidade_de_pagamento",
          "limite_municipal_ou_nacional",
          "Res. CMN 4.676"
        ]
      },
      "teto_opcional_renda_ate_5000": {
        "valor": 400000,
        "condicao": "taxa do item 8.2.1.3, sem descontos"
      },
      "reducao_taxa_cotista": {
        "requisito": "3 anos de trabalho sob regime do FGTS",
        "reducao_pp": 0.5
      },
      "limite_municipal": {
        "tabela_versao": "01JAN2026",
        "vigencia_inicio": "2026-01-01",
        "municipios": 5571,
        "fonte": "https://www.caixa.gov.br/Downloads/fgts-tabela-municipios/TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx",
        "consulta": "/v1/municipios?ibge={codigo_ibge}"
      }
    },
    "mcmv_classe_media": {
      "renda": {
        "max": 13000,
        "min": 9600.01
      },
      "taxa_nominal_aa": {
        "taxa": 10,
        "composicao": {
          "teto": 10,
          "diferencial_max": 3.5,
          "remuneracao_fgts": 6.5
        }
      },
      "teto_imovel": {
        "valor": 600000,
        "nacional": true
      },
      "prazo_maximo": {
        "anos": 35,
        "meses": 420
      },
      "cotas_financiamento": {
        "novo": {
          "SAC": 90,
          "base": "valor_avaliacao",
          "PRICE": 80,
          "origem": "Res. CMN 4.676 art. 6º"
        },
        "usado": {
          "N": {
            "SAC": 90,
            "base": "valor_avaliacao",
            "PRICE": 80
          },
          "S": {
            "SAC": 60,
            "base": "valor_venda",
            "PRICE": 60
          },
          "CO": {
            "SAC": 90,
            "base": "valor_avaliacao",
            "PRICE": 80
          },
          "NE": {
            "SAC": 90,
            "base": "valor_avaliacao",
            "PRICE": 80
          },
          "SE": {
            "SAC": 60,
            "base": "valor_venda",
            "PRICE": 60
          }
        },
        "em_construcao": {
          "SAC": 90,
          "base": "valor_avaliacao",
          "PRICE": 80,
          "origem": "Res. CMN 4.676 art. 6º"
        }
      },
      "elegibilidade": {
        "itens": [
          "Renda familiar mensal bruta até R$ 13.000",
          "Não possuir outro imóvel",
          "Não possuir financiamento habitacional ativo",
          "Aprovação na análise de crédito da instituição financeira habilitada"
        ],
        "imoveis": [
          "novo",
          "em_construcao",
          "usado"
        ],
        "inscricao": false,
        "prioridade_orcamentaria": [
          "cotista do FGTS",
          "imóvel novo",
          "recursos próprios"
        ]
      },
      "sistema_amortizacao": {
        "permitidos": [
          "SAC",
          "PRICE"
        ],
        "sac_obrigatorio_entre_opcoes": true
      },
      "orcamento": {
        "valor": 15000000000,
        "restrito": true
      }
    },
    "pro_cotista": {
      "taxa_nominal_aa": {
        "taxa": 8.66
      },
      "renda": {
        "novo": {
          "max": null,
          "sem_limite": true
        },
        "usado": {
          "max": 12000
        },
        "em_construcao": {
          "max": null,
          "sem_limite": true
        }
      },
      "teto_imovel": {
        "base": "valor_avaliacao",
        "valor": 2250000
      },
      "elegibilidade": {
        "area": [
          "urbana",
          "rural"
        ],
        "conta": {
          "ativa": "contrato de trabalho ativo, mesmo sem saldo",
          "inativa": "saldo em conta inativa de pelo menos 10% do valor de avaliação"
        },
        "consecutivos": false,
        "participantes": {
          "tempo_fgts": "ao menos um participante",
          "demais_requisitos": "todos os participantes"
        },
        "tempo_fgts_anos": 3,
        "sem_imovel_residencial": {
          "onde": "município de residência ou de ocupação principal",
          "inclui": [
            "proprietário",
            "promitente comprador",
            "arrendatário"
          ]
        },
        "abrangencia_financiamento": "todo o Brasil",
        "sem_financiamento_sfh_ativo": true,
        "operacoes_ativas_por_proponente": 1
      },
      "cotas_financiamento": {
        "novo": {
          "SAC": 90,
          "base": "valor_avaliacao",
          "PRICE": 80
        },
        "usado": {
          "SAC": 50,
          "base": "menor_entre_venda_e_avaliacao",
          "PRICE": 50
        },
        "em_construcao": {
          "SAC": 90,
          "base": "valor_avaliacao",
          "PRICE": 80
        }
      },
      "contrapartida_minima": {
        "SAC": 10,
        "base": "valor_avaliacao",
        "PRICE": 20
      },
      "composicao_taxa": {
        "taxa_max": 8.66,
        "diferencial_max": 2.16,
        "remuneracao_fgts": 6.5
      },
      "orcamento": {
        "restrito": true,
        "distribuicao": "por região"
      }
    },
    "mcmv_rural": {
      "renda_anual_faixas": {
        "faixa_1": {
          "max": 50000
        },
        "faixa_2": {
          "max": 70900,
          "min": 50000.01
        },
        "faixa_3": {
          "max": 134000,
          "min": 70900.01
        },
        "periodicidade": "anual"
      },
      "aviso": "Renda ANUAL. Não usar junto com as faixas urbanas de renda mensal."
    },
    "sfh": {
      "cota_maxima": {
        "SAC": 90,
        "base": "valor_avaliacao",
        "PRICE": 80,
        "SACRE": 90
      },
      "teto_avaliacao": {
        "valor": 2250000
      },
      "cet_maximo_aa": {
        "valor": 12
      }
    },
    "condicoes_comerciais": [
      {
        "id": 1,
        "camada": "comercial_anunciada",
        "banco": "bb",
        "banco_nome": "Banco do Brasil",
        "programa": "pro_cotista",
        "modalidade": "Pró-Cotista FGTS",
        "tipo_imovel": "residencial",
        "condicao_imovel": "novo",
        "sistema": "qualquer",
        "indexador": null,
        "taxa": 9,
        "taxa_max": null,
        "tipo_taxa": "efetiva",
        "periodicidade_taxa": "a.a.",
        "taxa_a_partir_de": false,
        "cota_max_pct": 80,
        "base_cota": "valor_avaliacao",
        "prazo_max_meses": 420,
        "renda_min": null,
        "renda_max": null,
        "valor_imovel_max": null,
        "valor_avaliacao_max": 2250000,
        "regioes": null,
        "restricoes": [
          "Somente imóvel urbano",
          "Na planta só se o empreendimento for financiado pelo BB"
        ],
        "fonte": {
          "id": "bb_pro_cotista",
          "url": "https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/"
        },
        "data_referencia": "2026-09-02",
        "data_consulta": "2026-12-02",
        "validade": "2027-01-31",
        "status_validacao": "validada",
        "observacao": "Página com data de 02/09/2026. Condição comercial do banco; sujeita a análise de crédito.",
        "aviso": "Condição anunciada pelo banco ou negociada com gerente, sujeita a análise de crédito. Não é oferta garantida nem proposta personalizada."
      },
      {
        "id": 2,
        "camada": "comercial_anunciada",
        "banco": "bb",
        "banco_nome": "Banco do Brasil",
        "programa": "pro_cotista",
        "modalidade": "Pró-Cotista FGTS",
        "tipo_imovel": "residencial",
        "condicao_imovel": "usado",
        "sistema": "qualquer",
        "indexador": null,
        "taxa": 9,
        "taxa_max": null,
        "tipo_taxa": "efetiva",
        "periodicidade_taxa": "a.a.",
        "taxa_a_partir_de": false,
        "cota_max_pct": 50,
        "base_cota": "valor_avaliacao",
        "prazo_max_meses": 420,
        "renda_min": null,
        "renda_max": 12000,
        "valor_imovel_max": null,
        "valor_avaliacao_max": 2250000,
        "regioes": null,
        "restricoes": [
          "Somente imóvel urbano"
        ],
        "fonte": {
          "id": "bb_pro_cotista",
          "url": "https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/"
        },
        "data_referencia": "2026-09-02",
        "data_consulta": "2026-12-02",
        "validade": "2027-01-31",
        "status_validacao": "validada",
        "observacao": "Página com data de 02/09/2026. Condição comercial do banco; sujeita a análise de crédito.",
        "aviso": "Condição anunciada pelo banco ou negociada com gerente, sujeita a análise de crédito. Não é oferta garantida nem proposta personalizada."
      },
      {
        "id": 3,
        "camada": "comercial_anunciada",
        "banco": "sicoob",
        "banco_nome": "Sicoob",
        "programa": "pro_cotista",
        "modalidade": "Pró-Cotista FGTS",
        "tipo_imovel": "residencial",
        "condicao_imovel": "novo",
        "sistema": "SAC",
        "indexador": null,
        "taxa": null,
        "taxa_max": null,
        "tipo_taxa": "nao_informado",
        "periodicidade_taxa": "a.a.",
        "taxa_a_partir_de": false,
        "cota_max_pct": 90,
        "base_cota": "nao_informado",
        "prazo_max_meses": 420,
        "renda_min": null,
        "renda_max": null,
        "valor_imovel_max": null,
        "valor_avaliacao_max": 2250000,
        "regioes": null,
        "restricoes": [
          "Conta FGTS ativa ou inativa",
          "Mínimo de 3 anos de FGTS"
        ],
        "fonte": {
          "id": "sicoob_pro_cotista",
          "url": "https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760"
        },
        "data_referencia": null,
        "data_consulta": "2026-12-02",
        "validade": "2027-01-31",
        "status_validacao": "validada",
        "observacao": "Taxa não divulgada na página. Teto escrito com extenso divergente (ver divergência).",
        "aviso": "Condição anunciada pelo banco ou negociada com gerente, sujeita a análise de crédito. Não é oferta garantida nem proposta personalizada."
      },
      {
        "id": 4,
        "camada": "comercial_anunciada",
        "banco": "sicoob",
        "banco_nome": "Sicoob",
        "programa": "pro_cotista",
        "modalidade": "Pró-Cotista FGTS",
        "tipo_imovel": "residencial",
        "condicao_imovel": "novo",
        "sistema": "PRICE",
        "indexador": null,
        "taxa": null,
        "taxa_max": null,
        "tipo_taxa": "nao_informado",
        "periodicidade_taxa": "a.a.",
        "taxa_a_partir_de": false,
        "cota_max_pct": 80,
        "base_cota": "nao_informado",
        "prazo_max_meses": 420,
        "renda_min": null,
        "renda_max": null,
        "valor_imovel_max": null,
        "valor_avaliacao_max": 2250000,
        "regioes": null,
        "restricoes": [
          "Conta FGTS ativa ou inativa",
          "Mínimo de 3 anos de FGTS"
        ],
        "fonte": {
          "id": "sicoob_pro_cotista",
          "url": "https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760"
        },
        "data_referencia": null,
        "data_consulta": "2026-12-02",
        "validade": "2027-01-31",
        "status_validacao": "validada",
        "observacao": "Taxa não divulgada na página.",
        "aviso": "Condição anunciada pelo banco ou negociada com gerente, sujeita a análise de crédito. Não é oferta garantida nem proposta personalizada."
      },
      {
        "id": 5,
        "camada": "comercial_anunciada",
        "banco": "sicoob",
        "banco_nome": "Sicoob",
        "programa": "pro_cotista",
        "modalidade": "Pró-Cotista FGTS",
        "tipo_imovel": "residencial",
        "condicao_imovel": "usado",
        "sistema": "qualquer",
        "indexador": null,
        "taxa": null,
        "taxa_max": null,
        "tipo_taxa": "nao_informado",
        "periodicidade_taxa": "a.a.",
        "taxa_a_partir_de": false,
        "cota_max_pct": 50,
        "base_cota": "nao_informado",
        "prazo_max_meses": 420,
        "renda_min": null,
        "renda_max": null,
        "valor_imovel_max": null,
        "valor_avaliacao_max": 2250000,
        "regioes": null,
        "restricoes": [
          "Conta FGTS ativa ou inativa",
          "Mínimo de 3 anos de FGTS"
        ],
        "fonte": {
          "id": "sicoob_pro_cotista",
          "url": "https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760"
        },
        "data_referencia": null,
        "data_consulta": "2026-12-02",
        "validade": "2027-01-31",
        "status_validacao": "validada",
        "observacao": "Taxa não divulgada na página.",
        "aviso": "Condição anunciada pelo banco ou negociada com gerente, sujeita a análise de crédito. Não é oferta garantida nem proposta personalizada."
      }
    ],
    "motor_regras": {
      "endpoint": "/v1/avaliar",
      "camadas_de_limite": [
        "normativo",
        "comercial",
        "capacidade_pagamento",
        "avaliacao"
      ],
      "criterio": "menor limite entre os comprovadamente aplicáveis; desconhecido fica null"
    },
    "divergencias_em_aberto": [
      {
        "fonte": "fgts_financiamentos",
        "resumo": "A página de financiamentos do FGTS ainda mostra renda de R$ 8.000, limites de R$ 135 mil a R$ 264 mil e taxas de 4,20% a 6%. O Manual de Fomento v035 (12/11/2026) prevalece.",
        "detectado_em": "2026-12-03T21:33:13.820609+00:00"
      },
      {
        "fonte": "sicoob_pro_cotista",
        "resumo": "A página do Sicoob escreve \"R$ 2.250.000,00 (um milhão e quinhentos mil reais)\": número e extenso não batem. Considerado o limite normativo de R$ 2.250.000.",
        "detectado_em": "2026-12-03T21:33:13.820609+00:00"
      },
      {
        "fonte": "agenciagov_rural_2026",
        "resumo": "A notícia oficial da Portaria MCID 333/2026 cita renda bruta familiar anual de até R$ 162,5 mil sem identificar a faixa. Não cadastrado até confirmação no DOU.",
        "detectado_em": "2026-12-03T21:33:13.820609+00:00"
      },
      {
        "fonte": "caixa_tabela_municipios",
        "resumo": "A tabela de municípios de 01/01/2026 traz R$ 350 mil (renda acima de R$ 4.700) e R$ 500 mil (Classe Média). Esses valores foram superados pela Res. CCFGTS 1.148/2026 (R$ 400 mil e R$ 600 mil). Só a coluna das Faixas 1 e 2 é usada como limite municipal.",
        "detectado_em": "2026-12-03T21:33:13.820609+00:00"
      }
    ],
    "sistemas_amortizacao": [
      "SAC",
      "PRICE"
    ],
    "pendencias_validacao": [],
    "avisos": [
      "Só entram aqui regras vigentes e indicadores validados. Itens pendentes não devem ser usados como regra no cálculo.",
      "Taxas do MCMV e do Pró-Cotista são nominais ao ano; a fonte oficial não informa a taxa efetiva nem o CET.",
      "O teto das Faixas 1 e 2 depende do município (R$ 210 mil a R$ 275 mil): consulte /v1/municipios pelo código IBGE.",
      "Condições comerciais são anunciadas pelos bancos ou negociadas com gerentes; não são ofertas garantidas e saem do cálculo quando vencem.",
      "\"Pronto para morar\" não significa imóvel novo: informe novo ou usado para fechar as cotas."
    ],
    "fontes_principais": [
      "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts",
      "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1",
      "https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf",
      "https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf",
      "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados",
      "https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/odata/TaxasJurosMensalPorMes"
    ]
  }
}
```

### 5.6 `GET /v1/avaliar` (resposta completa, real)

`/v1/avaliar?programa=mcmv_classe_media&renda=12000&valor_imovel=500000&ibge=4208906&condicao_imovel=usado&sistema=SAC&cotista=sim&comprometimento_pct=30`

```json
{
  "dados": {
    "entrada": {
      "programa": "mcmv_classe_media",
      "renda": 12000,
      "renda_anual": null,
      "valor_imovel": 500000,
      "valor_avaliacao": null,
      "ibge": 4208906,
      "regiao": null,
      "condicao_imovel": "usado",
      "sistema": "SAC",
      "cotista": "sim",
      "banco": null,
      "parcela_max": null,
      "comprometimento_pct": 30,
      "prazo_meses": null,
      "regiao_usada": "S",
      "condicao_normativa": "usado"
    },
    "programa": "mcmv_classe_media",
    "faixa": 4,
    "municipio": {
      "ibge": 4208906,
      "nome": "Jaraguá do Sul",
      "uf": "SC",
      "regiao": "S",
      "limite_faixas_1_2": 225000,
      "tabela_versao": "01JAN2026",
      "vigencia": "2026-01-01",
      "fonte": "https://www.caixa.gov.br/Downloads/fgts-tabela-municipios/TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx"
    },
    "elegibilidade": {
      "status": "elegivel_sujeito_a_analise",
      "motivos": [],
      "em_aberto": [],
      "impedimentos_no_banco": [],
      "verificar_no_banco": []
    },
    "teto_imovel": {
      "valor": 600000,
      "origem": "Teto nacional do MCMV Classe Média",
      "aplicavel": true
    },
    "taxa_normativa": {
      "natureza": "normativa",
      "unidade": "% a.a. nominal",
      "aplicada": 10,
      "fonte": "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1",
      "observacao": "Teto normativo. A fonte oficial não informa taxa efetiva nem CET."
    },
    "prazo_max_meses": 420,
    "limites": [
      {
        "tipo": "normativo",
        "nome": "Cota MCMV Classe Média usado na região S (SAC)",
        "percentual": 60,
        "base": "valor_venda",
        "base_valor": 500000,
        "financiamento_max": 300000,
        "aplicavel": true,
        "motivo": "Imóvel usado no Sul e Sudeste: até 60% do valor de venda.",
        "fonte": {
          "ato": "Página MCID (28/10/2026); IN MCID 30 art. 5-A (compilada na IN 17); Manual v035 9.1.3.1; Res. CMN 4.676 art. 6º I e §1º",
          "url": "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1"
        }
      },
      {
        "tipo": "normativo",
        "nome": "Cota máxima do SFH, Res. CMN 4.676 (SAC)",
        "percentual": 90,
        "base": "valor_avaliacao",
        "base_valor": 500000,
        "financiamento_max": 450000,
        "aplicavel": true,
        "motivo": "Valor de avaliação não informado: usado o valor de compra como referência.",
        "fonte": {
          "ato": "Res. CMN 4.676 art. 6º I e §1º (redação Res. CMN 5.197)",
          "url": "https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf"
        }
      },
      {
        "tipo": "avaliacao",
        "nome": "Valor do imóvel (menor entre compra e avaliação)",
        "financiamento_max": 500000,
        "percentual": 100,
        "base": "valor_venda",
        "base_valor": 500000,
        "aplicavel": true,
        "motivo": null,
        "fonte": {
          "ato": null,
          "url": null
        }
      },
      {
        "tipo": "capacidade_pagamento",
        "nome": "Capacidade de pagamento (SAC)",
        "percentual": null,
        "base": "parcela_max",
        "base_valor": 3600,
        "financiamento_max": 336000,
        "aplicavel": true,
        "motivo": "Parcela de R$ 3.600 a 10% a.a. nominal em 420 meses, sem seguros, tarifas e TR.",
        "fonte": {
          "ato": null,
          "url": null
        }
      }
    ],
    "resultado": [
      {
        "sistema": "SAC",
        "financiamento_max": 300000,
        "limite_determinante": {
          "tipo": "normativo",
          "nome": "Cota MCMV Classe Média usado na região S (SAC)"
        },
        "definitivo": true,
        "limites_em_aberto": [],
        "entrada_minima": 200000
      }
    ],
    "condicoes_comerciais": [],
    "disponibilidade": {
      "status": "nao_verificavel",
      "motivo": "Saldo orçamentário dos programas e apetite do banco não são publicados em tempo real."
    },
    "avisos": [
      "Orçamento do MCMV Classe Média é limitado; a disponibilidade no banco não é verificável por dados públicos."
    ],
    "fonte_regras": "Somente regras vigentes e condições validadas não vencidas.",
    "gerado_em": "2026-12-03T23:10:24.789Z"
  }
}
```

## 6. Regras carregadas

### 6.1 Vigentes

São 16 regras, todas conferidas no texto oficial do MCID em 03/12/2026.

| Programa | Regra | Valor |
|---|---|---|
| MCMV | Faixa 1 urbana | até R$ 3.200 |
| MCMV | Faixa 2 urbana | R$ 3.200,01 a R$ 5.000 |
| MCMV | Faixa 3 urbana | R$ 5.000,01 a R$ 9.600 |
| Classe Média | Faixa 4 | até R$ 13.000 |
| MCMV | Taxas nominais | 7 linhas por renda, com cotista e não cotista, N/NE e S/SE/CO: de 4,00% a 8,16% a.a. |
| Classe Média | Taxa nominal | 10,00% a.a. |
| MCMV | Subsídio máximo (renda até R$ 5.000) | R$ 65.000 no Norte; R$ 55.000 nas demais regiões |
| MCMV | Teto Faixas 1 e 2 | R$ 210 mil a R$ 275 mil, conforme município |
| MCMV | Teto Faixa 3 | R$ 400 mil |
| Classe Média | Teto | R$ 600 mil |
| MCMV | Prazo máximo | 35 anos (420 meses) |
| MCMV | Elegibilidade e tipos de imóvel | novo, em construção, usado, construção e terreno + construção |
| Pró-Cotista | Taxa nominal | 8,66% a.a. |
| Pró-Cotista | Renda | sem limite |
| Pró-Cotista | Teto | R$ 2,25 milhões |
| Pró-Cotista | Requisito | ser cotista do FGTS |

Limites de renda: Portaria MCID nº 333, de 30/03/2026, publicada no DOU em 01/04/2026. Tetos das Faixas 3 e 4: aprovados pelo Conselho Curador do FGTS em 24/03/2026.

### 6.2 Pendentes de validação

Em 03/12/2026 não há regra pendente. As cinco pendências da versão 1.0.0 foram resolvidas na complementação (seção 14): três foram substituídas por versões conferidas no Manual de Fomento v035 e na página do MCID, uma (tempo de FGTS) foi incorporada à elegibilidade do Pró-Cotista e a renda rural virou o programa `mcmv_rural`, com renda anual. As regras vigentes passaram de 16 para 32 (`GET /v1/regras?situacao=vigente`).

## 7. Estrutura das tabelas

Todas têm prefixo `fin_`, RLS ligada e nenhum acesso para `anon` e `authenticated`. Só a função lê e grava.

| Tabela | Conteúdo | Campos principais |
|---|---|---|
| `fin_fontes` | Fontes oficiais e secundárias | id, nome, órgão, url, tipo, periodicidade, automatizada, observação, última consulta, último status, último erro |
| `fin_indicadores` | Último valor válido de cada indicador | código, nome, série SGS, valor, unidade, periodicidade, data de referência, data fim, fonte, url oficial, faixa plausível, variação máxima, situação, última consulta, atualizado em |
| `fin_indicadores_historico` | Pontos validados por data | código, data de referência, valor, data fim, coletado em |
| `fin_taxas_bancos` | Médias BCB e faixas Open Finance | instituição, CNPJ base, fonte, natureza, modalidade, tipo de taxa, indexador, período, taxa a.a., taxa a.m., mínima, máxima, unidade, ranking, detalhes, url oficial, situação, última consulta |
| `fin_regras` | Regras versionadas | programa, chave, descrição, valor (JSON), unidade, modalidade, versão, início e fim de vigência, data de publicação, ato normativo, fonte, url oficial, situação, última consulta, validado por, validado em, observação |
| `fin_alteracoes_pendentes` | Mudanças detectadas aguardando decisão | fonte, tipo (`normativa`, `indicador_suspeito`, `regra`), referência, resumo, antes, depois, detectado em, situação, decidido por, decidido em |
| `fin_monitor` | Estado do monitor de páginas | fonte, hash SHA-256 do texto, conteúdo, verificado em, alterado em |
| `fin_sync_log` | Log de cada execução | rotina, origem, início, fim, status (`ok`, `parcial`, `erro`), itens ok e com erro, detalhes por item |
| `fin_api_limites` | Contador do limite por IP (hash) | chave, janela, contagem |

Migration: `supabase/migrations/022_api_financeira.sql`. O SQL de reversão está no fim do arquivo.

## 8. Atualização automática

| Rotina (pg_cron) | Horário (Brasília) | O que faz |
|---|---|---|
| `fin_indicadores` | 07:20 e 19:20, todo dia | Lê as 16 séries SGS |
| `fin_bancos` | 08:35, terças e sextas | Médias do Banco Central (dado mensal) e Open Finance |
| `fin_normas` | 07:50, todo dia | Página MCMV-FGTS do MCID |

As rotinas chamam a função com o token já usado pelas demais rotinas do projeto.

**Regras de proteção, todas testadas**

1. **Ponto inválido descartado.** Antes de usar um ponto, a rotina descarta:
   - data inválida;
   - data futura (a Meta Selic vem preenchida até a próxima reunião do Copom);
   - valor fora da faixa plausível da série.
2. **Sem dado válido, nada muda.** Se a fonte falhar ou não houver nenhum ponto válido, o valor vigente é mantido e a falha fica no log.
3. **Variação acima do limite vai para validação.** O valor anterior é mantido e é aberta uma `alteracao` do tipo `indicador_suspeito`. Limites: 3 p.p. para Selic e IPCA 12 meses, 0,5 p.p. para TR e 4 p.p. para taxas anuais.
4. **Página oficial alterada vai para validação.** Quando o texto oficial muda, é aberta uma alteração `normativa` com a lista de valores removidos e incluídos. As regras **não** são alteradas automaticamente.
5. **Conferência diária.** A rotina verifica se os valores vigentes continuam aparecendo na página oficial (renda, taxas, tetos, subsídios, prazo) e registra os ausentes.
6. **Regra nova entra pendente.** Só vira vigente com `/validar`, e a versão anterior fica guardada como `substituida`.

## 9. Testes executados (03/12/2026)

### 9.1 Suíte automatizada

Arquivo: `scripts/testar-api-financeira.mjs`. Resultado: **18 de 18 ok**.

- health com as três rotinas registradas;
- CORS para a origem Cloudflare e preflight;
- CORS negado para origem desconhecida;
- `Cache-Control: max-age=300` e `X-Config-Versao`;
- 16 indicadores completos, com fonte e URL, e Meta Selic sem data futura;
- histórico por código;
- 7 instituições, natureza rotulada e `oferta_comercial_vigente` sempre `null`;
- ranking completo;
- regras do MCMV com URL oficial;
- pendentes só aparecem quando pedidos;
- Pró-Cotista;
- filtros de regras e validação;
- `/atualizacoes`;
- `/configuracao` só com vigentes e pendências sinalizadas;
- parâmetros inválidos (`400`) e rota inexistente (`404`);
- escrita pública bloqueada (`405`);
- administração sem token ou com token errado (`401`);
- tabelas `fin_*` inacessíveis pela chave pública.

### 9.2 Fontes externas, testadas a partir do Supabase

- **SGS:** as 16 séries responderam e foram gravadas.
- **OData taxaJuros:** as 6 modalidades responderam, com mês de referência 10/2026.
- **Open Finance:** BB, Sicredi, Itaú e Santander ok. Caixa, Sicoob e Bradesco falharam com erro de certificado.
- **Página do MCID:** ok. Todos os 14 valores conferidos estavam presentes.

### 9.3 Indisponibilidade de fonte

Troquei a série do INCC-M por um código inexistente e rodei a sincronização.

- A consulta expirou e o log registrou `parcial`.
- O valor 0,30 (11/2026) foi mantido.
- Depois a série foi restaurada.

### 9.4 Variação suspeita

Gravei 5% como Meta Selic anterior e rodei a sincronização.

- A API leu 13,75%, **não** substituiu o valor e abriu a alteração nº 1.
- Rejeitei a alteração pelo endpoint administrativo, restaurei o valor e a sincronização seguinte voltou a `ok`.

### 9.5 Detecção normativa

Alterei a cópia guardada da página (8,66% passou a 8,50%) e rodei o monitor.

- Ele abriu a alteração nº 2: "Valores removidos: 8,50%. Valores incluídos: 8,66%".
- A regra vigente do Pró-Cotista continuou intacta.
- A alteração foi rejeitada como teste.

### 9.6 Navegador

Os testes rodaram na página do Crédito Expresso PRO publicado no Cloudflare.

- Os 8 endpoints responderam `200`, sem erro no console e sem falha na aba Network.
- Limite de requisições: com 70 requisições simultâneas, o excedente recebeu `429` com `Retry-After: 60` legível pelo JavaScript.
- O contador também foi conferido no banco.

As duas alterações de teste (nº 1 e nº 2) ficam no histórico como `rejeitada`, com a observação de teste.

## 10. Integração no app (fetch)

```js
const FIN = 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira';

async function fin(caminho) {
  const r = await fetch(FIN + caminho, { headers: { Accept: 'application/json' } });
  if (r.status === 429) throw new Error(`Muitas consultas. Aguarde ${r.headers.get('Retry-After') || 60} segundos.`);
  const corpo = await r.json().catch(() => null);
  if (!r.ok) throw new Error(corpo?.erro?.mensagem || `Erro ${r.status}`);
  return corpo.dados;
}

// Carregue uma vez por sessão; guarde a versão para mostrar no relatório
const cfg = await fin('/v1/configuracao');
const tr = cfg.indicadores.tr_mensal?.valor;                 // % a.m.
const faixa3 = cfg.mcmv.faixas.find((f) => f.faixa === 3);   // renda, teto, taxas nominais
const proCotista = cfg.pro_cotista.taxa_nominal_aa?.taxa;    // 8.66
// cfg.pendencias_validacao: mostrar como "a confirmar", não usar como regra
```

Taxa nominal anual para efetiva mensal (capitalização mensal): `i_m = taxa_nominal_aa / 12 / 100`. Taxa efetiva anual: `(1 + i_m)^12 - 1`. Os bancos calculam o CET com seguros e tarifas, que esta API não fornece.

## 11. Limitações

1. **Open Finance da Caixa, Sicoob e Bradesco indisponíveis** (certificado não validado nem pelo Chrome; ver 14.6). Os três ficam com médias do Banco Central e condições anunciadas.
2. **Médias do Banco Central chegam com cerca de dois meses de defasagem** (em 03/12/2026, a última é 10/2026). IPCA e INCC também são mensais.
3. **Não existe fonte automatizável de oferta comercial vigente** nem de proposta personalizada.
4. **Tabela de municípios** carregada (01/01/2026), mas a Caixa bloqueia download automatizado: novas versões entram pelo importador administrativo (14.3).
5. **DOU e resoluções do Conselho Curador** não são monitorados automaticamente; o monitor cobre a página oficial do MCID.
6. **Subsídio do FGTS não é calculado**: a API informa tetos e redutores; o valor depende da fórmula do agente operador.
7. **Taxas dos programas são nominais.** A fonte não publica taxa efetiva nem CET.
8. **Unidade do Open Finance** sem periodicidade declarada; trate como informativo.
9. **Limite por IP.** Escritório com vários usuários na mesma rede divide as 60 consultas por minuto.
10. **Detecção normativa** compara o texto principal da página. Uma mudança de layout pode gerar alteração sem mudança de regra, que é rejeitada na validação.

## 12. Consumo estimado de recursos do Supabase

| Recurso | Estimativa mensal | Referência |
|---|---|---|
| Invocações de Edge Function pelas rotinas | cerca de 100 (60 indicadores + 9 bancos + 30 normas) | Plano gratuito: 500 mil por mês |
| Invocações pelo app | 1 a 3 por sessão de uso (a configuração fica em cache 5 min) | |
| Tempo das rotinas | indicadores 5 s, bancos 5 s, normas menos de 1 s | Medido nos logs |
| Banco de dados | menos de 1 MB por mês (cerca de 150 pontos de histórico, 50 linhas de taxas, 100 logs) | |
| Saída de dados | `/configuracao` cerca de 7,5 KB; `/bancos` cerca de 21 KB | |
| Chamadas externas | cerca de 16 SGS por execução, 6 OData, 8 Open Finance e 1 MCID | Todas públicas, sem custo |

## 13. Publicação e reversão

**Publicação**
- Função: `api-financeira`, `verify_jwt = false`, já publicada.
- Migration 022: já aplicada.
- Rotinas `fin_*`: já agendadas.
- Variáveis opcionais em Edge Functions > Secrets:

| Variável | Padrão |
|---|---|
| `FIN_API_ORIGENS` | as três origens listadas na seção 1 |
| `FIN_API_LIMITE_MIN` | `60` |

**Reversão**
1. `select cron.unschedule('fin_indicadores'); select cron.unschedule('fin_bancos'); select cron.unschedule('fin_normas');`
2. `select cron.unschedule('fin_expirar_condicoes');` (complementação).
3. Apagar a função `api-financeira`.
4. Reverter a migration 023 (`drop table fin_condicoes_historico, fin_condicoes, fin_municipios, fin_municipios_versoes; drop function fin_expirar_condicoes;` e excluir as regras com `validado_por = 'migracao_023'`, reativando as versões `substituida`).
5. Rodar o SQL de reversão da migration 022.

A API de imóveis não é afetada em nenhum passo.

## 14. Complementação (versão 1.1.0, 03/12/2026)

### 14.1 Fontes conferidas e o que cada uma sustenta

Regra geral: **limite normativo** vem de ato ou manual oficial; **condição comercial** vem da página do banco e nunca substitui o limite normativo.

| Fonte | Situação | O que sustenta |
|---|---|---|
| [Página MCMV Classe Média (MCID, atualizada em 28/10/2026)](https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1) | Lida e monitorada diariamente | Renda até R$ 13.000; imóvel até R$ 600.000 em todo o Brasil; 10,00% a.a. nominal; 420 meses; usado no Sul e Sudeste 60%; demais casos 80% PRICE e 90% SAC |
| [IN MCID 17/2026 compilada](https://www.gov.br/cidades/pt-br/acesso-a-informacao/institucional/base-juridica/instrucoes-normativas/2026/20260409_InstruoNormativan.17_Compilada.pdf) | Lida; PDF monitorado por hash | Renda (art. 3º), composição da taxa 6,5% + até 3,5% com teto de 10% (arts. 15 e 16), SAC obrigatório entre as opções (art. 18), usado S/SE 60% (IN 30 art. 5-A), orçamento de R$ 15 bilhões (Anexo I) |
| [Manual de Fomento Habitação v035, vigente desde 12/11/2026](https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf) | Lido (193 páginas) no navegador; bloqueia acesso automatizado | Pró-Cotista: cotas 80% PRICE / 90% SAC (9.1.2.1), usado 50% do menor valor entre venda e avaliação (9.1.2.1.3), avaliação até o limite do SFH (9.1.2.1.1), renda até R$ 12.000 só no usado (6.4.6), elegibilidade (6.4.1 a 6.4.5), taxa 6,50% + até 2,16% (8.2.2 e 9.5.1.2). Faixas 1 a 3: contrapartida mínima 20%, ou 10% com SAC (9.3.1); limite municipal (2.3.1.1 a 2.3.1.5); opção pelo limite de R$ 400 mil (2.3.1.2); subsídios (Capítulo V) |
| [Res. CMN 4.676, versão consolidada v17](https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf) | Lida; v18 e v19 não existem | Cota 80%, até 90% com SAC/SACRE (art. 6º); avaliação até R$ 2.250.000 e CET até 12% a.a. no SFH (art. 13) |
| [FGTS: financiamentos](https://www.fgts.gov.br/Paginas/subpaginas/financiamentos.aspx) | Lida no navegador; bloqueia acesso automatizado | Confirma a elegibilidade do Pró-Cotista. Valores de MCMV estão desatualizados (divergência registrada) |
| [BB Pró-Cotista](https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/) | Lida e monitorada | Condição comercial: 9% a.a. efetiva, 420 meses, novo 80% e usado 50% da avaliação, só imóvel urbano |
| [Sicoob Pró-Cotista](https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760) | Lida e monitorada | Condição comercial: novo 80% PRICE / 90% SAC, usado 50%, 420 meses, taxa não divulgada |
| [Agência Gov: Portaria MCID 333/2026](https://agenciagov.ebc.com.br/noticias/202604/portaria-atualiza-limites-renda-minha-casa-minha-vida) | Lida; o DOU não abriu nem no navegador | Rural, renda ANUAL: Faixa 1 até R$ 50.000; Faixa 2 até R$ 70.900; Faixa 3 até R$ 134.000 |

**Divergências registradas** (aparecem em `divergencias_em_aberto` na configuração):

1. A página de financiamentos do FGTS ainda mostra renda de R$ 8.000, limites de R$ 135 mil a R$ 264 mil e taxas de 4,20% a 6%. Prevalece o Manual v035.
2. O Sicoob escreve "R$ 2.250.000,00 (um milhão e quinhentos mil reais)". Considerado o limite normativo de R$ 2.250.000.
3. A notícia da Portaria 333 cita renda anual de até R$ 162,5 mil sem dizer a faixa. Não foi cadastrada.
4. A tabela de municípios de 01/01/2026 traz R$ 350 mil e R$ 500 mil em colunas superadas pela Res. CCFGTS 1.148/2026 (R$ 400 mil e R$ 600 mil). Só a coluna das Faixas 1 e 2 vira limite.

O Manual v035 não tem regra de 65% para usado; a cota de usado em vigor para a Classe Média no Sul e Sudeste é 60%.

### 14.2 Tabela oficial de municípios

- Arquivo: `TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx` (775.801 bytes), o mais recente na pasta oficial da Caixa em 03/12/2026.
- **Caminho manual de download**: [caixa.gov.br/Downloads/fgts-tabela-municipios/TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx](https://www.caixa.gov.br/Downloads/fgts-tabela-municipios/TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx). Abre no navegador; o servidor devolve 403 para o Supabase.
- Carregada como versão `01JAN2026`: 5.571 municípios, 27 UFs, 295 de SC, nenhuma linha rejeitada.
- Chave: código IBGE. Campos: município, UF, região, recorte, grupo regional, tipo de território, hierarquia REGIC, capital, região metropolitana, população estimada, limite das Faixas 1 e 2, colunas originais superadas, fonte, versão e vigência.
- O limite **não é inferido pela população**: vem da coluna oficial da tabela. Jaraguá do Sul (4208906): R$ 225.000.

Consulta pública: `GET /v1/municipios?ibge=4208906`, `?uf=SC` ou `?busca=jaragua`.

### 14.3 Importador administrativo (CSV/XLSX)

O arquivo é lido no navegador do administrador (SheetJS para XLSX, ou CSV) e enviado em lotes de até 2.000 linhas. Nada é publicado sem validação.

| Rota (POST, token do cron ou login de admin) | O que faz |
|---|---|
| `/v1/admin/municipios/importar` | `{versao, arquivo, fonte_url, vigencia_inicio, cabecalho[], linhas[][], mapa?}`. Grava em staging. Valida IBGE x UF, região x UF, limite entre R$ 100 mil e R$ 400 mil e nome. Reconhece as colunas da Caixa pelo nome; `mapa` resolve nomes diferentes |
| `/v1/admin/municipios/{versao}/validar` | Confere total (5.500 a 5.700), 27 UFs, ao menos 290 municípios de SC, limites acima do teto da regra e diferenças contra a versão vigente (com amostra de SC). Abre registro em `fin_alteracoes_pendentes` |
| `/v1/admin/municipios/{versao}/publicar` | Só com validação sem erros e sem mudança depois dela. A versão anterior vira `substituida` (histórico preservado) |
| `/v1/admin/municipios/{versao}/rejeitar` | Descarta a versão em staging |

Testado em produção: publicar antes de validar devolveu 422; validação retornou `ok: true`; publicação ativou a versão.

### 14.4 Condições bancárias em 4 camadas

`GET /v1/condicoes?banco=&programa=&camada=` devolve, por banco:

1. `media_bcb`: média do Banco Central de operações já contratadas;
2. `open_finance`: faixa publicada pelo banco (ou `indisponivel_motivo`);
3. `comercial_anunciada`: condição da página oficial do banco;
4. `negociada_manual`: condição negociada com gerente, sempre com validade.

Campos das camadas 3 e 4: banco, programa, modalidade, tipo e condição do imóvel, sistema, indexador, taxa (e `taxa_max`), `tipo_taxa` (nominal, efetiva ou não informado), `taxa_a_partir_de`, periodicidade, cota máxima e base da cota, prazo máximo, renda mínima e máxima, valor máximo do imóvel e da avaliação, regiões, restrições, fonte, data de referência, data de consulta, validade e status de validação.

Taxa "a partir de" sai com o aviso de piso de vitrine; nenhuma condição é apresentada como oferta garantida. `/v1/bancos` mantém `oferta_comercial_vigente: null` por compatibilidade e ganhou `condicoes_comerciais`.

Carregadas em 03/12/2026: BB Pró-Cotista (novo e usado) e Sicoob Pró-Cotista (novo SAC, novo PRICE, usado), validade 31/01/2027.

### 14.5 Administração das condições (sem dados de clientes)

| Rota (POST, token do cron ou login de admin) | O que faz |
|---|---|
| `/v1/admin/condicoes` | Cadastra camada 3 ou 4. Entra como `pendente_validacao` |
| `/v1/admin/condicoes/{id}/editar` | `{campos:{...}}`. Toda edição volta para validação |
| `/v1/admin/condicoes/{id}/validar` | Recusa condição já vencida |
| `/v1/admin/condicoes/{id}/expirar` e `/rejeitar` | Encerram a condição |
| `/v1/admin/condicoes/listar` | Lista todas, inclusive pendentes e expiradas |

Proteção de dados: só campos da lista permitida são aceitos; CPF, e-mail e telefone em qualquer campo são recusados com 422 (testado). Toda ação fica em `fin_condicoes_historico`. A rotina diária `fin_expirar_condicoes` (10h05 UTC) e a rotina `normas` expiram vencidas, registram em `fin_alteracoes_pendentes` e avisam 15 dias antes.

**Painel administrativo existente**: as rotas aceitam o login de administrador já usado em `andersoncostaimoveis.com.br/admin` (mesma verificação `eh_admin`). A integração recomendada é uma aba nova, isolada, que só chama essas rotas com o token da sessão, sem tocar nas abas atuais. Não foi feita nesta etapa para não arriscar o painel em uso; enquanto isso, as rotas funcionam por chamada direta.

### 14.6 Open Finance da Caixa, Sicoob e Bradesco

Investigação de 03/12/2026, sem desligar validação TLS e sem certificado não verificado:

| Teste | Caixa | Sicoob | Bradesco |
|---|---|---|---|
| Edge Function (Deno) | certificado desconhecido | certificado desconhecido | certificado desconhecido |
| pg_net (libcurl) | erro de conexão SSL | erro de conexão SSL | erro de conexão SSL |
| Chrome do administrador | "Erro de privacidade" | "Erro de privacidade" | "Erro de privacidade" |
| crt.sh (transparência de certificados) | nenhum certificado público para o host | certificados Sectigo para o host, não apresentados no endpoint | certificados DigiCert para outros hosts |

Conclusão: os endpoints apresentam certificado que nenhuma cadeia pública valida (provavelmente cadeia ICP-Brasil, que não está nos repositórios do Chrome nem do Deno). Um Cloudflare Worker usa o mesmo tipo de repositório e falharia igual. A única saída técnica seria confiar manualmente numa raiz fora do padrão, o que a especificação proíbe. **Fallback ativo**: médias do BCB e condições anunciadas, com o motivo em `open_finance.indisponivel_motivo`.

### 14.7 Motor de regras: `GET /v1/avaliar`

| Parâmetro | Valores |
|---|---|
| `programa` (obrigatório) | `mcmv`, `mcmv_classe_media`, `pro_cotista`, `mcmv_rural`, `sfh` |
| `renda` | mensal bruta familiar (não aceito no rural) |
| `renda_anual` | só no `mcmv_rural` |
| `valor_imovel`, `valor_avaliacao` | R$ com ponto decimal |
| `ibge` | 7 dígitos; define município, região e limite municipal |
| `regiao` | `N`, `NE`, `CO`, `SE`, `S` (o município prevalece) |
| `condicao_imovel` | `novo`, `usado`, `em_construcao`, `na_planta`, `pronto_para_morar`, `desconhecido` |
| `sistema` | `SAC` ou `PRICE` (sem ele, calcula os dois) |
| `cotista` | `sim`, `nao`, `desconhecido` |
| `banco` | chave do banco; só então a condição comercial vira aplicável |
| `parcela_max` ou `comprometimento_pct` | ativa o limite por capacidade de pagamento |
| `prazo_meses` | limitado ao prazo do programa |

Regras do motor:

- Cada limite sai separado, com `tipo` (normativo, comercial, capacidade_pagamento, avaliacao), base de cálculo, fonte e `aplicavel` (`true`, `null` quando depende de dado desconhecido).
- `resultado[].financiamento_max` é o **menor** entre os limites comprovadamente aplicáveis; `definitivo` só é `true` sem limites em aberto.
- Inelegível: `financiamento_max` fica `null` e o valor calculado vai para `limite_calculado_se_elegivel`.
- `pronto_para_morar` **não** vira imóvel novo: as cotas que dependem disso ficam em aberto.
- Na planta segue a regra de imóvel em construção.
- Elegibilidade, teto do imóvel e disponibilidade (orçamento, sempre `nao_verificavel`) saem em campos próprios.
- Sem laudo, a base "avaliação" usa o valor de compra e o motivo diz isso.

### 14.8 Monitoramento

A rotina `normas` (diária, 10h50 UTC) agora monitora 5 fontes, sem alterar regra sozinha:

| Fonte | Modo |
|---|---|
| MCMV-FGTS (MCID) | texto principal + valores vigentes que precisam aparecer |
| MCMV Classe Média (MCID) | texto principal + valores vigentes |
| IN MCID 17 compilada | hash do PDF |
| BB Pró-Cotista | assinatura dos valores (R$, %, meses, anos) |
| Sicoob Pró-Cotista | assinatura dos valores |

Mudança vira pendência (`normativa` ou `comercial`); valor vigente que some da fonte vira `divergencia`; falha de fonte fica no log e mantém o último dado válido. Manual de Fomento, página do FGTS, pasta de municípios da Caixa e DOU bloqueiam acesso automatizado: conferência manual a cada nova versão.

Primeira execução (03/12/2026 23h): 6 itens, 6 ok; linhas de base registradas para as 4 fontes novas.

### 14.9 Testes em produção (03/12/2026)

`node scripts/testar-api-financeira.mjs`: **31 ok, 0 falhas**. Os 13 novos:

| Teste | Resultado |
|---|---|
| Municípios: Jaraguá R$ 225.000, 295 de SC, IBGE inválido 400, inexistente 404 | ok |
| Classe Média novo em SC: SAC R$ 450.000, PRICE R$ 400.000 (imóvel de R$ 500.000) | ok |
| Classe Média usado em SC: R$ 300.000 nos dois; usado no NE: 90%/80% | ok |
| `pronto_para_morar` fica indeterminado, não vira novo | ok |
| Renda R$ 12.999,99 e R$ 13.000 elegíveis; R$ 13.000,01 inelegível | ok |
| Imóvel R$ 599.999,99 e R$ 600.000 elegíveis; R$ 600.000,01 inelegível | ok |
| Faixa 2: teto municipal R$ 225.000, acima vira inelegível com aviso do item 2.3.1.2; sem município fica indeterminado; Faixa 3 usa R$ 400.000 nacional | ok |
| Pró-Cotista: BB limita a 80% (comercial abaixo do normativo de 90%); Sicoob 90% SAC; usado com renda acima de R$ 12.000 inelegível; banco sem condição usa o normativo; avaliação R$ 2.250.000 ok e R$ 2.250.000,01 inelegível | ok |
| Condições em 4 camadas; Caixa sem Open Finance com motivo e com média BCB | ok |
| Condição negociada vencida sai da API e do cálculo | ok |
| Rural: renda anual R$ 134.000 na Faixa 3, acima inelegível, renda mensal recusada | ok |
| Parâmetros inválidos 400 e CORS da origem Cloudflare nas rotas novas | ok |
| Administração exige token ou admin; tabelas novas fechadas para a chave pública | ok |

Também executados:

- **Conflito normativo x comercial**: condição negociada de teste (Caixa, 70%) ficou abaixo do normativo de 90% e virou o limite determinante (R$ 350.000). Depois foi expirada e saiu do cálculo.
- **Administração**: cadastro 201, e-mail na observação 422, campo `cpf_cliente` 422, validar condição vencida 422, sem token 401.
- **Navegador, a partir de `https://mute-snow-ee4b.andercst.workers.dev`**: `/v1/configuracao`, `/v1/municipios`, `/v1/condicoes`, `/v1/avaliar`, `/v1/bancos` e `/v1/indicadores` responderam 200 com CORS liberado.
- **Compatibilidade**: as 18 verificações anteriores continuam passando. `oferta_comercial_vigente` segue `null`. A API de imóveis não foi alterada; sua suíte segue com 21 de 22, e a falha é anterior (fotos de DM-512 e DM-533 ausentes no armazenamento).

### 14.10 Pendências

| Situação | Item |
|---|---|
| Resolvido | Classe Média validada e cadastrada (cotas por condição, sistema e região) |
| Resolvido | Pró-Cotista: cotas, elegibilidade, renda do usado, avaliação, contrapartida, composição da taxa |
| Resolvido | Faixas 1 a 3: cotas pela contrapartida mínima e limite municipal por IBGE |
| Resolvido | Rural separado, com renda anual |
| Resolvido | Tabela de municípios carregada, com importador, histórico e validação |
| Resolvido | Condições em 4 camadas, administração protegida e expiração automática |
| Resolvido | Motor de regras e monitoramento ampliado |
| Em aberto | Open Finance de Caixa, Sicoob e Bradesco (certificado; depende dos bancos) |
| Em aberto | Faixa de R$ 162,5 mil do rural e texto do DOU da Portaria 333 |
| Em aberto | Taxas, cotas e tetos específicos do MCMV Rural |
| Em aberto | Tabelas A e B do Anexo I, documento separado do Manual |
| Em aberto | Valor do subsídio (fórmula do agente operador) |
| Ação manual | Conferir a pasta de municípios da Caixa e o Manual de Fomento a cada nova versão; importar pelo admin |
| Ação manual | Apagar no painel do Supabase a função temporária `tmp-receber-texto` (já desativada, responde 410) e a tabela `fin_tmp_textos` |
| Ação manual | Revalidar as condições do BB e do Sicoob até 31/01/2027 |
| Opcional | Aba de condições e municípios no painel administrativo |
