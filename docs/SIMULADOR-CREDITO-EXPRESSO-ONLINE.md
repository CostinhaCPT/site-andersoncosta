# Simulador de compra (Crédito Expresso Online), Fase 1

## Atualização 1.1 (04/12/2026): layout novo e explicação do limite

- **Layout refeito.** Desktop em duas colunas (apresentação e cartão das etapas), celular com o cartão no topo depois de começar. Campo de valor com R$ fixo e milhar automático, entrada em três opções claras, botão de voltar no cartão, resultado em painel (potencial, "o que define o seu limite", imóveis, conversa e escolhas).
- **Erro de layout corrigido.** A página usava a classe `.sim`, que o site já usa na calculadora do imóvel (grade de 4 colunas): no computador o conteúdo ficava espremido numa coluna estreita. Agora o prefixo é `cx-`.
- **Topo pulando ao rolar (site inteiro).** O topo encolhia ao passar de 40 px; encolher mudava a altura da página, a rolagem voltava para baixo do limite e o topo crescia de novo, sem parar. Agora há histerese: encolhe acima de 90 px e só volta abaixo de 10 px (`components/Topo.js`).
- **Regra de negócio explicada (motor 1.1.1).** Renda de R$ 15.000 com R$ 50.000 de entrada dá R$ 250.000, e renda de R$ 7.000 com a mesma entrada dá R$ 262.396. Não é erro de cálculo: nos bancos o financiamento cobre até 80% do imóvel, então R$ 50.000 sustentam no máximo R$ 250.000, mesmo com renda alta; com R$ 7.000, a pessoa se enquadra no MCMV Faixa 3, que financia até 90% com SAC. O resultado agora mostra as duas contas (pela renda e pela entrada), destaca a que limita e diz quanto de entrada seria preciso para usar toda a renda (ex.: R$ 121.946 para chegar a R$ 609.727).
- **Arredondamento.** A entrada exibida passou a ser potencial menos financiamento (antes podia aparecer R$ 50.001).
- Paridade com o PRO V4.6 refeita depois da mudança: 12.385 comparações, 0 diferenças. Função: 14 PASS. Página: 57 PASS (2 ajustes de teste, sem defeito na página).

Versão 1.0, 04/12/2026. Branch `simulador` (não publicada). Referência: Briefing mestre v1.0 de 04/12/2026.

## 1. O que a Fase 1 entrega

| Item | Onde | Situação |
|---|---|---|
| Motor de cálculo único (portado do PRO V4.6) | `supabase/functions/_shared/simulador-motor.js` | Pronto, 12.385 comparações de paridade sem divergência |
| Função de cadastro e simulação no servidor | `supabase/functions/simulador/index.ts` | Publicada no Supabase (versão 1), testada |
| Tabelas de simulação, consentimentos e tentativas | `supabase/migrations/024_simulador_compra.sql` | Aplicada (só cria tabelas novas) |
| Página `/simulador-financiamento-imobiliario/` | `app/simulador-financiamento-imobiliario/`, `components/Simulador.js` | Na branch, com `noindex`, fora do menu e do sitemap |
| Etiqueta no cartão do pipeline | `components/admin/Pipeline.js` (`TagSimulador`) | Na branch |
| Testes | `scripts/simulador/` | 10 de motor, 14 da função, 55 de página: todos PASS |

Ficam para a Fase 2: link no menu, na home, no rodapé e na página do imóvel; exit pop-up; PDF do PRO; troca do PRO pelo motor único; exportação de públicos.

## 2. Diagnóstico do que já existia (resumo)

- Site em Next.js com exportação estática; publicação automática a cada commit na `main` (workflow "Publicar site", também a cada 30 minutos). Por isso o trabalho está numa branch.
- Aviso de cookies próprio (`components/Cookies.js`) com categorias Medição e Anúncios, ligado ao Consent Mode do Google; GTM `GTM-N45VQ3KJ`; API de Conversões da Meta só com a categoria Anúncios aceita (`lib/whats.js`). O simulador reaproveita tudo isso, sem segundo banner.
- CRM: `leads` (negócio), `contatos` (pessoa, criado por gatilho a partir do lead), `atividades` (linha do tempo), `conversas` e `mensagens` (WhatsApp), `automacao_log` (cliques de WhatsApp com código), `notificacoes` (avisos no app). Telefone gravado como dígitos com DDI (ex.: 5547...).
- Duplicidade: não há índice único por telefone e o cadastro do chat do site cria lead novo a cada vez. O simulador não cria duplicata: reaproveita o negócio aberto do mesmo telefone.
- Atendimento: conversa com `status = 'anderson'` faz o robô ficar em silêncio e avisa o Anderson. O simulador usa isso para o atendimento direto.

### Problemas encontrados nos HTML

1. **Município nunca reconhecido (PRO e Online).** `/v1/municipios` responde `{municipio, sigla_regiao, limites.faixas_1_2.valor}`, mas os dois HTML leem `{nome, regiao, limite_faixas_1_2}` (formato do `/v1/avaliar`). Resultado: com a API ao vivo, o Online nunca aplica Minha Casa, Minha Vida nem Classe Média, e o botão de município do PRO sempre falha. Corrigido no motor (`normalizarMunicipio`).
2. **Taxa fixa sem fonte no PRO.** Banco sem média do BCB na configuração ficava com o valor digitado no HTML (Caixa 11,97%). O motor deixa esse banco de fora. Na configuração atual a Caixa tem média, então não há diferença hoje.
3. **Imóvel com aceitação de financiamento desconhecida.** A prévia exigia `true`; o PRO tratava `null` como aceito. O motor marca "a confirmar" e mostra esses imóveis só depois dos confirmados.
4. **Prévia Online** calcula pelo maior potencial entre imóvel novo e usado. O motor mostra o menor (conservador) e informa o maior como possibilidade em imóvel novo.

## 3. Arquitetura

```
Página (navegador)                     Função "simulador" (servidor)             CRM
1 renda, nome, cidade, entrada  ──►  (prévia local com o mesmo motor,
                                       só para a frase de transição)
2 WhatsApp + e-mail opcional    ──►  registrar: valida (libphonenumber), limita
                                      tentativas, recalcula com o motor,          leads (reaproveita pelo telefone)
                                      busca imóveis na api-imoveis,               contatos (gatilho)
                                      grava simulação                     ──►    atividades + notificação
3 resultado (números do servidor)◄──  id opaco + chave secreta
4 consentimentos, interesse,    ──►  consentimento / interesse / atendimento ──► trilha de consentimentos,
  "Falar com Anderson"                (exigem id + chave)                         conversa com status "anderson"
```

- Os números exibidos são os do servidor. A página nunca confia em valor calculado pelo navegador.
- Nada de dado pessoal em URL, localStorage, cookie ou dataLayer. Eventos: `simulator_view`, `simulation_started`, `simulation_step_completed` (só o número da etapa), `generate_lead` (só com cadastro confirmado), `simulation_completed`, `property_interest` (código público), `whatsapp_click`.
- Mensagem do WhatsApp: texto genérico com código opaco de 4 letras. Sem renda, entrada ou nome.

## 4. Contrato da função `simulador`

`POST https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/simulador`, JSON, sem chave. CORS só para `andersoncostaimoveis.com.br` e `www`. Corpo até 8 KB.

| acao | Entrada | Saída |
|---|---|---|
| `registrar` | `idem` (UUID da tentativa), `nome`, `telefone`, `email` (opcional), `renda`, `entrada` (null = não definida, 0 = não tem), `cidade` ({ibge} ou {nome, uf}), `imovel` (código público, opcional), `origem` (UTMs), `site` (honeypot) | `id`, `chave`, potencial, parcela, entrada, modalidade, premissas, até 2 imóveis, cenário do imóvel de origem |
| `consentimento` | `id`, `chave`, `finalidade` (atendimento, publicidade), `status` (concedido, recusado, revogado) | `ok` |
| `interesse` | `id`, `chave`, `codigo` (só imóveis desta simulação) | `ok` |
| `atendimento` | `id`, `chave` | `codigo`, `whatsapp` |

Limites: 8 registros por hora por IP (hash com sal), 60 outras ações por hora. Reenvio com o mesmo `idem` devolve a mesma simulação.

### Regras de CRM

- Telefone: `libphonenumber-js` 1.13.16 (porta oficial dos metadados do libphonenumber do Google). No Brasil, só celular. De fora, celular. Grava E.164 na simulação e só dígitos no lead (padrão do CRM).
- Lead aberto (funil compra, fora de venda e perdido) com o mesmo telefone: é atualizado sem sobrescrever nada que já existe (nome, e-mail, faixa máxima, regiões e crédito só se estiverem vazios). Recebe a etiqueta `campos.simulador` (`retorno: true`), uma atividade "Voltou pelo simulador do site" e uma notificação "Lead voltou pelo simulador".
- Lead novo: canal "Simulador", etapa "novo", faixa máxima = potencial, região = cidade. Nasce com a automação pausada: nenhuma abordagem automática até a pessoa autorizar.
- Consentimento de atendimento concedido libera a automação do lead criado pelo simulador; revogado pausa a automação de qualquer lead. Publicidade atualiza `consentimento_marketing` do lead e do contato. Toda escolha fica na trilha `simulacoes_consentimentos`, com versão do texto.
- "Falar com Anderson": registra o código no `automacao_log`, deixa a conversa do WhatsApp com status "anderson" (o robô não responde) e avisa o Anderson. Se a pessoa escrever de outro número, a Lu atende como hoje.
- A Lu passa a ver, nos campos que já usa, faixa máxima, região e crédito preenchidos, e a linha do tempo mostra a simulação: base para o follow-up.

### Etiqueta no pipeline

No cartão: "Simulou no site · 04/12 · R$ 200.000" ou "Voltou pelo simulador · 04/12 · R$ 200.000 · 2x".

## 5. Testes (dados fictícios, apagados depois)

| Conjunto | Comando | Resultado |
|---|---|---|
| Paridade com o PRO V4.6 real (Chromium) | `node scripts/simulador/paridade-pro.mjs <PRO.html> <config.json>` | 12.385 comparações, 0 falhas, com a configuração ao vivo e com o snapshot de 03/12 |
| Motor | `node --test scripts/simulador/motor.test.mjs` | 10 PASS |
| Função | `node scripts/simulador/funcao.teste.mjs` | 14 PASS |
| Página (320, 390, 768 e 1280 px) | `node scripts/simulador/homologacao.mjs <pasta>` | 55 PASS |

Casos cobertos na paridade: rendas 2.160 a 150.000 com fronteiras de faixa (2.160,01; 3.200,01; 5.000,01; 9.600,01), entrada vazia, zero e declarada, novo e usado, Classe Média usado no Sul (60%), Pró-Cotista, idade 60, FGTS e subsídio informados, imóvel próprio, em construção, parcela desejada e 7 preços de imóvel (inclusive acima do SFH).

Na função: CORS de outro site, dados inválidos e XSS no nome, honeypot, renda infinita, idempotência, chave errada, consentimentos (concedido, recusado, revogado), interesse fora da simulação, atendimento sem dados pessoais, retorno do mesmo telefone, cidade inexistente, GET recusado. Acesso público às tabelas novas: negado (HTTP 401) para leitura e escrita.

Na página: foco no título a cada etapa, erros com `role="alert"`, renda "8.500" lida como oito mil e quinhentos, telefone fixo recusado, sugestão de e-mail sem trocar sozinho, telefone obrigatório antes do resultado, consentimentos desmarcados, salvamento com confirmação, interesse, links só do site em HTTPS, controles com 44 px, sem rolagem lateral, sem erro de JavaScript, `noindex` e canonical.

Não testado nesta fase: leitor de tela real (VoiceOver/TalkBack), iPhone físico, mensagem real chegando no WhatsApp com o código, revogação aplicada a uma fila de follow-up já agendada, carga acima de 60 requisições por minuto na api-imoveis.

## 6. Limitações conhecidas

- O cálculo não pergunta idade, FGTS, permuta nem condição do imóvel: o resultado deixa isso explícito e o atendimento confirma.
- Imóveis "prontos para morar" sem a informação novo ou usado só entram com o financiamento tradicional (as regras do MCMV dependem disso).
- A busca de imóveis consulta até 150 anúncios por cidade; a mensagem de "nenhum imóvel" diz que é entre os anúncios consultados.
- Retenção: a definir com o responsável pela LGPD (sugestão: apagar simulações sem atendimento após 12 meses).
- O telefone é obrigatório antes do resultado, como pede o briefing. Vale testar depois a versão com resultado básico antes do telefone.

## 7. Implantação e reversão

Implantar (quando o Anderson aprovar):
1. Juntar a branch `simulador` na `main` (pull request). O site publica sozinho.
2. Testar no site real com um telefone próprio e apagar o registro de teste.
3. Para liberar no Google: em `app/simulador-financiamento-imobiliario/page.js`, `LIBERADO = true`, e incluir a rota no `app/sitemap.js`.

Reverter:
- Página: reverter o merge na `main` (ou apagar a pasta da rota). O site volta ao que era.
- Função: desligar no painel do Supabase (Edge Functions, simulador) ou publicar uma versão que responda 503.
- Banco: `drop table if exists public.simulador_tentativas, public.simulacoes_consentimentos, public.simulacoes_compra;` (leads e contatos criados ficam, como qualquer lead).

Custo adicional: zero. Usa o Supabase, a Hostinger e o GitHub que já existem; a biblioteca de telefone é gratuita (MIT).

SQL para apagar dados de teste:
```sql
with s as (select id, lead_id from simulacoes_compra where primeiro_nome = 'Teste Simulador')
delete from atividades where negocio_id in (select lead_id from s);
-- repetir para conversas, automacao_log, notificacoes ('sim-'||id), simulacoes_compra, leads e contatos do telefone de teste
```
