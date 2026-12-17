# Decisões (o porquê de cada escolha)

Formato: data, decisão, motivo. A mais nova em cima.

## Dezembro de 2026
- **17/12 Semáforo no lugar do "Decidir agora".** O Anderson achou repetido ter semáforo e "Decidir agora" juntos. O semáforo virou a lista principal do Meu dia e saíram os indicadores, o bloco "Agora", "Clientes esperando você" e "Mais tarde hoje": cada item aparece uma vez, na sua cor. Curadorias, perguntas e esfriando continuam nos blocos próprios, com atalho no amarelo.
- **17/12 Semáforo no Meu dia.** O topo do Meu dia separa a fila em vermelho (cliente esperando resposta, tarefa atrasada ou alta, visita sem confirmar), amarelo (próximas tarefas, curadorias, perguntas, esfriando) e verde (mais tarde hoje, no prazo). O botão "Checar agora" chama de novo a ação `fila` da função `assistente`; nada novo no banco nem na função, a classificação é feita no admin (`components/admin/Semaforo.js`).
- **15/12 Economia de IA e menos avisos.** Cache de prompt em todas as chamadas da Lu e do assistente (a parte repetida custa ~10%). Leitura das conversas no Haiku e, com os follow-ups, só às 8h30 e 17h30. Resumos às 9h e 18h; lembrete por WhatsApp só de visita; convite de agenda só de tarefa manual e visita; no celular só avisos de lead e de atenção. Funções em produção carregam o código do Storage com hash fixo (pasta `producao/` de cada função).
- **15/12 Ajuda do admin.** O manual mora em `lib/admin/manual.js` e é a fonte única da aba Ajuda, do botão "?" de cada tela e da IA "Pergunte ao admin" (função `ajuda`, só admin, manual inteiro no contexto, sem banco de busca). Toda publicação com mudança visível para o Anderson ganha uma linha na tabela `novidades`, em português, e a seção da tela no manual é atualizada no mesmo commit.
- **14/12 Roteiro de visita no admin.** A visita é registrada na ficha do lead (colunas de qualificação e `campos.roteiro_visita`), na jornada (`atividades`, tipo nota) e em tarefas com data. Nenhuma coluna ou tabela nova: reaproveita o que o Pipeline já usa. Busca por WhatsApp (últimos 8 dígitos) ou nome, e mostra as curadorias (`lps` tipo curadoria) já enviadas. Não guarda nada no navegador além da sessão do admin.
- **05/12 Fotos sem marca d'água no site.** Domus e Rafael Sartori são parceiros e autorizaram. Preferência: fotos limpas do Drive; sem pasta no Drive em 24 h, usa as da Domus com a marca removida (modelo LaMa) e ajuste de luz e cor. Selo do Anderson só nos imóveis próprios já publicados assim.
- **05/12 Nunca duplicar imóvel.** Impressão digital de 3 fotos por imóvel; duplicado fica em rascunho e avisa. AC-0027 é a mesma casa que DM-600 (DM-600 oculto).
- **05/12 Domus publica sozinha.** Entra como rascunho, IA escreve, fotos prontas, checa duplicado e vai ao ar com aviso no admin. Sincroniza 3 vezes ao dia.
- **05/12 Agenciador da Domus só no admin.** Nome, CRECI, WhatsApp e e-mail ficam em `campos` (não público). O site nunca cita parceiro nem corretor.
- **05/12 Construtor de páginas.** O desenho completo (camadas, propriedades por elemento, edição direta, desfazer, resultados) ainda não existe; o que está no ar desde 30/11 é o construtor por blocos com modelos premium. Construir o editor em 3 entregas, limitado às cores, fontes e espaçamentos da marca.
- **04/12 Lu manda fotos e lê a ficha completa.** Nunca dizer que não consegue mandar foto. Fotos em WebP (imóveis AC) não vão pelo WhatsApp: manda o link da galeria.
- **04/12 Meu dia.** Contatos pessoais ("Conhecido") do número do Anderson não entram na fila; cada conversa abre na aba do canal dela.
- **04/12 IA: `tool_choice` sempre `auto`** e pedir no system para responder pela ferramenta (o modelo atual recusa `tool`/`any`).

## Novembro de 2026
- **Simulador**: curadoria de 3 a 5 imóveis entre 10% abaixo e 15% acima do potencial, no máximo 2 por bairro; imóvel na troca aparece como cenário separado; validação de WhatsApp e e-mail ao vivo.
- **Google Ads segurado** até a estratégia estar madura.
