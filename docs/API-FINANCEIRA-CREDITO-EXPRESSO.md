# API financeira · Crédito Expresso PRO

API pública e somente leitura com os parâmetros financeiros do motor do Crédito Expresso PRO:

- indicadores econômicos do Banco Central;
- taxas de financiamento imobiliário por instituição;
- regras do Minha Casa, Minha Vida, Classe Média e Pró-Cotista.

É independente da API de imóveis: tem função, tabelas e rotinas próprias.

Tudo o que está aqui foi executado e conferido em **03/12/2026, entre 20h e 21h UTC**. Os exemplos são respostas reais. O documento não contém chaves, tokens nem credenciais.

## 1. Resumo

| Item | Valor |
|---|---|
| URL base | `https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira` |
| Versão | `v1` no caminho; `1.0.0` no `/v1/health` |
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

### 5.5 `GET /v1/configuracao` (trechos)

```json
{
  "dados": {
    "versao_config": "672e003f2f7b32da",
    "gerado_em": "2026-12-03T20:55:34.425Z",
    "indicadores": {
      "selic_meta": { "valor": 13.75, "unidade": "% a.a.", "data_referencia": "2026-12-03", "situacao": "validado" },
      "tr_mensal": { "valor": 0.1705, "unidade": "% a.m.", "data_referencia": "2026-12-01", "situacao": "validado" },
      "ipca_12m": { "valor": 4.63, "unidade": "%", "data_referencia": "2026-10-01", "situacao": "validado" },
      "incc_mensal": { "valor": 0.37, "unidade": "var. % mensal", "data_referencia": "2026-10-01", "situacao": "validado" }
    },
    "mercado": {
      "taxa_media_imobiliario_mercado_aa": { "valor": 14.05, "unidade": "% a.a.", "data_referencia": "2026-10-01", "situacao": "validado" },
      "taxa_media_imobiliario_regulado_aa": { "valor": 10.26, "unidade": "% a.a.", "data_referencia": "2026-10-01", "situacao": "validado" },
      "por_instituicao": [ { "chave": "caixa", "nome": "Caixa Econômica Federal", "periodo_referencia": "2026-10", "taxas_medias": [ { "tipo_taxa": "mercado", "indexador": "tr", "taxa_aa": 11.97 } ] } ]
    },
    "mcmv": {
      "faixas": [
        {
          "faixa": 1,
          "renda": { "min": 0, "max": 3200 },
          "teto_imovel": { "min": 210000, "max": 275000, "depende_municipio": true },
          "taxas_nominais_aa": [
            { "faixa": 1, "renda_min": 0, "renda_max": 2160, "cotista": { "n_ne": 4, "s_se_co": 4.25 }, "nao_cotista": { "n_ne": 4.5, "s_se_co": 4.75 } }
          ]
        }
      ],
      "subsidio_maximo": { "norte": 65000, "demais_regioes": 55000, "renda_max": 5000 },
      "prazo_maximo": { "anos": 35, "meses": 420 }
    },
    "mcmv_classe_media": { "renda": { "min": 9600.01, "max": 13000 }, "taxa_nominal_aa": { "taxa": 10 }, "teto_imovel": { "valor": 600000 } },
    "pro_cotista": { "taxa_nominal_aa": { "taxa": 8.66 }, "renda": { "limite": null, "sem_limite": true }, "teto_imovel": { "valor": 2250000 } },
    "sistemas_amortizacao": ["SAC", "PRICE"],
    "pendencias_validacao": [ { "programa": "pro_cotista", "chave": "cotas_financiamento", "descricao": "Pró-Cotista: cota máxima de financiamento por sistema e tipo de imóvel", "observacao": "Fonte secundária sem ato oficial citado; (...)" } ],
    "avisos": [
      "Só entram aqui regras vigentes e indicadores validados. Itens pendentes não devem ser usados como regra no cálculo.",
      "Taxas do MCMV e do Pró-Cotista são nominais ao ano; a fonte oficial não informa a taxa efetiva nem o CET.",
      "O teto das Faixas 1 e 2 depende do município (R$ 210 mil a R$ 275 mil); a tabela da Caixa não é acessível automaticamente."
    ]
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

Não entram na `/v1/configuracao`.

| Regra | Por que está pendente |
|---|---|
| Pró-Cotista: cotas por SAC e PRICE, novo e usado | Só em fonte secundária, e outra fonte secundária contesta |
| Pró-Cotista: 3 anos de FGTS | Só em fonte secundária |
| Classe Média: cotas (90% SAC, 80% PRICE, 60% usado S/SE) | Só em fonte secundária |
| Faixas 1 a 3: cotas e sistema de amortização | Nenhuma fonte informa |
| Limites de renda rurais | A notícia oficial traz números incoerentes entre si; falta o texto do DOU |

Diferenças entre imóvel novo e usado, regras regionais detalhadas e cotas por modalidade dependem do Manual de Fomento do FGTS e da Caixa. Ainda não estão confirmadas em fonte oficial acessível.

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

1. **Open Finance da Caixa, Sicoob e Bradesco indisponíveis** (certificado). Os três têm só as médias do Banco Central.
2. **Médias do Banco Central chegam com cerca de dois meses de defasagem** (em 03/12/2026, a última é 10/2026). IPCA e INCC também são mensais.
3. **Não existe fonte automatizável de oferta comercial vigente** nem de proposta personalizada.
4. **Teto das Faixas 1 e 2 por município** depende da tabela da Caixa, que bloqueia acesso automatizado.
5. **DOU e resoluções do Conselho Curador** não são monitorados automaticamente; o monitor cobre a página oficial do MCID.
6. **Cotas, novo versus usado e sistemas por faixa** estão pendentes de validação oficial.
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
2. Apagar a função `api-financeira`.
3. Rodar o SQL de reversão da migration 022.

A API de imóveis não é afetada em nenhum passo.
