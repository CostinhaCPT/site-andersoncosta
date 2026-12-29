// Manual do admin: fonte única da aba Ajuda, do botão "?" de cada tela e da IA "Pergunte ao admin".
// Ao mudar uma tela, atualize a seção dela aqui e registre a mudança em Novidades (tabela novidades).
// Cada seção: id (= aba do admin), titulo, resumo, passos (como usar), dicas (boas práticas) e faq [pergunta, resposta].

export const MANUAL = [
  {
    id: 'geral',
    titulo: 'Como o sistema funciona',
    resumo: 'O admin é o CRM da corretagem: site, Lu, WhatsApp, anúncios, imóveis da Domus e agenda conversam entre si. A regra geral é: o sistema prepara, você decide e envia.',
    passos: [
      'Dois números de WhatsApp: o 99610-9545 é o número do site e da Lu (API oficial). O 98913-3845 é o seu número, no app WhatsApp Business, ligado ao admin pela Telnyx (coexistência). Você pode responder pelo celular ou pelo admin; os dois ficam gravados.',
      'A Lu atende o site e o 9545 sozinha. No seu número ela só entra se a chave "Lu pode atender" estiver ligada no contato e você demorar.',
      'Tudo que chega vira ficha no Pipeline (negócio) e, quando faz sentido, contato em Contatos.',
      'O Meu dia junta o que precisa de você hoje: tarefas, conversas esperando, curadorias para validar, follow-ups para aprovar.',
      'Imóveis da Domus entram sozinhos (3 vezes ao dia), com fotos tratadas e texto escrito pela IA, e conferência de duplicados.',
    ],
    dicas: [
      'Comece o dia pelo Meu dia e tente zerar a seção "Decidir agora" antes de qualquer outra coisa.',
      'Nada sai em seu nome sem o seu toque: follow-ups, retomadas e sugestões de mensagem esperam você aprovar.',
      'Para mandar o link de um negócio para alguém (ou para você mesmo), use o endereço da ficha: /admin/?aba=pipeline&lead=ID.',
    ],
    faq: [
      ['Qual a diferença entre a Lu e eu responder?', 'A Lu fala como alguém do seu time, nunca como você, nunca passa endereço e nunca fala de aprovação de crédito. Quando você responde (pelo celular ou pelo admin), a Lu sai daquela conversa até você religar a chave.'],
      ['O que roda sozinho e quando?', 'Leitura das conversas e follow-ups preparados 2 vezes por dia (8h30 e 17h30, seg a sáb), antes dos resumos; fila de envios a cada 15 min; resumo no seu WhatsApp às 9h e fechamento às 18h; lembrete no WhatsApp só de visita (1 h antes); no celular só chegam avisos de lead e de atenção, o resto fica em Avisos; Domus 3 vezes ao dia; cópia da sua agenda a cada 10 min; conferência de fotos quebradas a cada hora.'],
      ['Meus dados estão seguros?', 'O admin exige senha e o código do app autenticador (duplo fator). Os dados de clientes só são lidos por quem é admin. Endereço de imóvel e dados pessoais nunca vão para o site, anúncios ou URLs.'],
    ],
  },
  {
    id: 'dia',
    titulo: 'Meu dia',
    resumo: 'A sua fila do dia: o que decidir agora, conversas esperando, curadorias para validar, follow-ups e retomadas para aprovar, e o restante das tarefas.',
    passos: [
      '"Decidir agora" mostra as 5 coisas mais importantes. Cada cartão tem o rascunho da mensagem já escrito a partir da conversa.',
      'Confira o texto, ajuste se quiser e toque em "Copiar". "Abrir no WhatsApp" abre a conversa do cliente já com o texto; envie pelo seu celular ou computador e toque em "Enviei" para tirar o item da lista. A mensagem que você manda pelo seu WhatsApp volta sozinha para o admin.',
      '"outra versão" pede um novo rascunho. "dar contexto" deixa você orientar a IA (ex.: "ele já visitou, quer negociar"). "+2 h" e "amanhã 8h" adiam. "Feito" conclui sem enviar.',
      'Em "Follow-ups e retomadas" ficam as mensagens para quem parou de responder: follow-up 1/3 (4 h depois), 2/3 (1 dia) e 3/3 (3 dias); retomada para quem está parado há mais tempo.',
      'A busca do topo acha cliente, contato ou imóvel (pelo nome, telefone ou código).',
      'O botão "Atualizar" confere a fila antes de recarregar: deixa uma ação por cliente (o pedido do cliente manda sobre a sugestão da leitura de conversas), tira follow-ups repetidos ou que ficaram velhos porque já saiu mensagem depois, e junta cadastros do mesmo telefone. Isso também roda sozinho a cada hora.',
      'No topo ficam as 3 filas da pré-venda: "Ligações marcadas" (a Lu já combinou o horário; "Ligar" abre o discador e "Feita" conclui), "Quentes sem horário" (termômetro alto, prazo de até 3 meses ou visita, ainda sem ligação marcada: chame você) e "Curiosos" (frios e sem prazo: a Lu segue nutrindo). A linha acima mostra os últimos 7 dias: leads, ligações feitas e visitas marcadas.',
    ],
    dicas: [
      'Responda primeiro quem está esperando você: o lead esfria rápido, e a primeira hora é a que mais converte.',
      'Mensagem para cliente nunca cita só o código do imóvel: tipo e bairro, com o link. Os rascunhos já vêm assim; confira quando editar.',
      'Leia o rascunho antes de enviar: a IA não inventa fatos, mas pode exagerar o tom ("tem tido muita procura"). Corte o que não for verdade.',
      'Se uma tarefa não faz mais sentido, use "Feito" em vez de deixar acumular: a fila limpa ajuda você a ver o que importa.',
    ],
    faq: [
      ['Por que apareceu "Na fila" depois de enviar?', 'O cliente não escreve há mais de 24 h e o WhatsApp exige modelo aprovado. A mensagem sai sozinha pelo seu número assim que der; você não precisa fazer nada.'],
      ['De onde vêm as tarefas automáticas?', 'Da leitura das conversas: depois que a conversa para por 10 min, o sistema lê o histórico e cria (ou atualiza) uma tarefa com o próximo passo. Cada lead tem no máximo uma dessas abertas.'],
      ['Uma mensagem citava imóvel vendido. Pode acontecer de novo?', 'A fila de envio trava mensagens que citam imóvel vendido ou indisponível e cria uma tarefa para você ajustar. Os rascunhos também conferem a situação do imóvel antes de escrever.'],
    ],
  },
  {
    id: 'negocios',
    titulo: 'Negócios',
    resumo: 'O que está na mesa e quanto pode virar de comissão: volume em negociação, comissão bruta e líquida (já sem o imposto e o fee) e a previsão de fechamento por mês.',
    passos: [
      'O valor de cada negócio vem do campo Valor do negócio, se você preencheu. Sem ele, vem do preço do imóvel do anúncio, do primeiro imóvel de interesse ou da faixa máxima do lead. A coluna Imóvel mostra de onde veio.',
      'Comissão bruta: o percentual do negócio (ou o padrão, 5%) sobre o valor. Comissão líquida: a bruta menos 6% de imposto e menos 15% de fee sobre o que sobra.',
      'Chance de fechar: a da etapa (ex.: proposta 60%, visita realizada 35%), ajustada pelo termômetro. Termômetro 0 corta pela metade; 50 mantém; 100 aumenta 50%. Previsão líquida = comissão líquida x chance.',
      'Mês provável: pelo prazo que o lead contou (até 3 meses, 3 a 6, 6 a 12...). Sem prazo, pelo tempo típico da etapa.',
      'Filtros na linha de cima: prazo de fechamento, funil, termômetro mínimo e só negócios com valor. Toque numa linha da tabela para abrir o negócio. "Ver tabela" mostra os números de cada gráfico. "Baixar CSV" exporta tudo.',
      'Em "Como a conta é feita", "Alterar percentuais" muda comissão padrão, imposto e fee para todo o painel.',
    ],
    dicas: [
      'Preencha o Valor do negócio quando a negociação tiver número real (proposta): ele passa na frente do preço do anúncio.',
      'Use a previsão dos próximos 90 dias para decidir verba de anúncio: ela é o caixa provável, não o volume.',
      'Dois leads no mesmo imóvel contam duas vezes no volume; só um vai comprar. Olhe a previsão, não o volume, para planejar.',
    ],
    faq: [
      ['Por que a previsão é tão menor que a comissão possível?', 'Porque cada negócio pesa pela chance de fechar. Lead em conversa e frio vale 2,5% a 5% da comissão; proposta quente vale até 90%.'],
      ['Posso mudar o imposto ou o fee?', 'Sim, em "Alterar percentuais", no fim da tela. Vale na hora para todos os negócios.'],
    ],
  },
  {
    id: 'pipeline',
    titulo: 'Pipeline',
    resumo: 'Os negócios (compra e captação) por etapa, com a ficha completa de cada lead: contato, o que procura, termômetro, conversa no WhatsApp, tarefas, curadorias, visitas e linha do tempo.',
    passos: [
      'Arraste ou mude a etapa na ficha. Etapas de compra: novo, em conversa, qualificado, curadoria enviada, visita agendada, visita realizada, proposta, venda ou perdido.',
      'O bloco "Conversa no WhatsApp" mostra as últimas mensagens dos dois números (áudios já transcritos, com 🎤) e tem a caixa para responder dali mesmo.',
      'O termômetro (0 a 100) é calculado sozinho: crédito, prazo, faixa, região, visitas, engajamento e decisores. Abaixo dele aparecem as ações que mais sobem a nota.',
      'O próximo passo (o que fazer e quando) aparece no topo da ficha; se vencer, fica vermelho.',
      'Cada negócio tem endereço próprio (?aba=pipeline&lead=ID): é o link que vai nos lembretes e resumos.',
    ],
    dicas: [
      'Todo negócio ativo precisa de próximo passo com data. Negócio sem próximo passo é negócio esquecido.',
      'Use o termômetro para escolher em quem gastar tempo: quente e morno primeiro, frio vai para follow-up.',
      'A leitura automática só preenche campo vazio. Se você corrigir algo na ficha, vale o que você escreveu.',
    ],
    faq: [
      ['Quem preenche o LPMAMA da ficha?', 'A Lu no pré-atendimento e a leitura automática das conversas (só com o que o cliente disse). Você completa ou corrige.'],
      ['O sistema muda a etapa sozinho?', 'Só para frente e só até "qualificado". Curadoria, visita e proposta são marcadas pelos fluxos próprios. Perda nunca é marcada sozinha: vira tarefa para você confirmar.'],
    ],
  },
  {
    id: 'whats',
    titulo: 'WhatsApp',
    resumo: 'As conversas dos dois números: "Meu número" (98913) e as conversas da Lu (9545), mais follow-ups da Lu e as travas.',
    passos: [
      'Em qualquer conversa (do seu número ou da Lu), o botão "Abrir negócio" leva direto ao card do cliente no Pipeline, para você atualizar etapa, valor e próximos passos sem procurar.',
      'Em "Meu número", cada contato tem uma classificação: lead, conhecido, sem origem ou bloqueado. Conhecidos e bloqueados nunca recebem nada automático.',
      'A chave "Lu pode atender" liga a Lu naquela conversa (só para leads). Quando você responde, ela sai.',
      'Abra a conversa e responda pela caixa embaixo das mensagens. O status da janela de 24 h aparece ao lado do botão.',
      '"Criar ficha no pipeline" transforma o contato em negócio.',
    ],
    dicas: [
      'Classifique os contatos "sem origem": isso decide quem a Lu pode atender e quem entra nos follow-ups.',
      'Prefira responder pelo admin: fica tudo gravado no card do lead e alimenta a leitura automática e o termômetro.',
    ],
    faq: [
      ['Os áudios aparecem?', 'Sim. Áudios recebidos e os que você grava no celular são transcritos em segundos e aparecem como texto com 🎤.'],
      ['Posso mandar mensagem para quem não fala comigo há dias?', 'Pode. Fora da janela de 24 h a mensagem sai pelo modelo de retomada aprovado ("Oi, Nome! Aqui é o Anderson Costa..." com o seu texto no meio).'],
    ],
  },
  {
    id: 'agenda',
    titulo: 'Agenda',
    resumo: 'Visitas marcadas, pedidos de visita para você validar e as que já aconteceram.',
    passos: [
      'A Lu oferece horários livres da sua Google Agenda (o sistema lê só livre/ocupado) dentro do horário de visitas definido em Ajustes.',
      'Como os imóveis dependem do proprietário, a visita chega como pedido em "Para você validar". Confirme ou proponha outro horário.',
      'Depois da visita, marque como realizada e registre o resumo no Roteiro de visita.',
    ],
    dicas: [
      'Confirme pedidos de visita no mesmo dia: visita confirmada sobe o termômetro e segura o lead.',
      'Mantenha a Google Agenda em dia (ligações e compromissos), porque é dela que a Lu tira os horários livres.',
    ],
    faq: [
      ['A Lu passa o endereço?', 'Nunca. Você passa depois de confirmar a visita.'],
      ['Por que a Lu não oferece horário?', 'Se a cópia da sua agenda ficar mais de 2 h sem atualizar, ela trata a agenda como indisponível e transforma em pedido para você confirmar.'],
    ],
  },
  {
    id: 'tarefas',
    titulo: 'Tarefas',
    resumo: 'Todas as tarefas abertas, atrasadas e concluídas, de todos os negócios e contatos.',
    passos: ['Crie com "+ Tarefa" no topo ou dentro da ficha do negócio.', 'Use "Registrar atendimento" para anotar ligação, café ou visita.'],
    dicas: ['Tarefa boa começa com verbo e tem data: "Ligar para a Ana às 17h".', 'Tarefas criadas pela leitura das conversas são atualizadas sozinhas enquanto você não conclui.'],
    faq: [['Recebo lembrete?', 'Sim, no seu WhatsApp, 30 min antes de ligações e tarefas e 1 h antes de visitas, com o link do negócio.']],
  },
  {
    id: 'contatos',
    titulo: 'Contatos',
    resumo: 'Pessoas (e empresas, opcional) com os negócios de cada uma, a conversa no WhatsApp, tarefas e linha do tempo.',
    passos: ['A ficha do contato mostra a conversa no WhatsApp com a caixa de resposta.', 'Marque os papéis (comprador, proprietário, parceiro) e "Não contatar" quando a pessoa pedir.'],
    dicas: ['"Não contatar" trava todos os negócios da pessoa: nenhuma automação fala com ela.'],
    faq: [['Preciso cadastrar empresa?', 'Não. Empresa é opcional, para holding de cliente, construtoras e parceiros.']],
  },
  {
    id: 'avisos',
    titulo: 'Avisos',
    resumo: 'Histórico de avisos do sistema (imóvel novo da Domus, duplicado, kit do dia, erros). Nada some ao clicar, só fica marcado como lido.',
    passos: ['Abra o aviso para ir direto à tela relacionada.'],
    dicas: ['Olhe os avisos uma vez por dia; os importantes também chegam no seu WhatsApp.'],
    faq: [],
  },
  {
    id: 'imoveis',
    titulo: 'Imóveis',
    resumo: 'O catálogo do site: imóveis da Domus (DM-) e próprios (AC-), com fotos, textos, situação e dados internos.',
    passos: [
      'Na lista, "Mais filtros" filtra por tipo, quartos, valor e comodidades (com a contagem de cada uma) e copia o link do site com os mesmos filtros, pronto para mandar ao lead.',
      'Comodidades (piscina, elevador, mobiliado, área gourmet...) são preenchidas sozinhas todo dia, cruzando a ficha da Domus, a do Rafael Sartori e o anúncio. Na ficha do imóvel você vê de onde veio cada uma e pode ligar ou desligar; a sua escolha fica valendo.',
      'Imóvel novo da Domus entra como rascunho, recebe fotos tratadas e texto da IA, passa pela conferência de duplicado e vai ao ar com aviso.',
      'No editor, "Escrever com IA" reescreve o texto para diferenciar do anúncio da Domus.',
      'Endereço e agenciador ficam só no admin; o site e a Lu nunca mostram.',
      'Textos públicos (título, resumo, descrição e destaques) mostram só pontos positivos. Ressalvas ficam em "Notas internas", que não aparecem no site nem nas páginas de curadoria, para você tratar na conversa. A função textos-imoveis reescreve sozinha, a cada 2 minutos, qualquer imóvel da Domus ou do Rafael que ainda não esteja nesse padrão (inclusive os novos).',
      'No site, o campo Bairro tem busca: aceita parte do nome, sem acento e com erro de digitação, mostra quantos imóveis há em cada bairro e a cidade quando o nome se repete (Centro, Amizade, Ilha da Figueira). O cliente pode escolher vários bairros, na home e no catálogo. Nome de bairro escrito diferente no cadastro (ex.: "RIBEIRÃO CAVALO" e "Ribeirão do Cavalo") vira dois bairros; vale padronizar no imóvel.',
      'Status: disponível, reservado, oculto, rascunho ou vendido. Vendido sai do site e trava mensagens que citem o imóvel.',
    ],
    dicas: [
      'Ficha completa vende mais: área construída, quartos, suítes, banheiros, vagas, condomínio (apartamento), IPTU e pelo menos 8 fotos. É isso que o lead pergunta primeiro.',
      'Quando a Domus avisar que vendeu, marque como vendido na hora: evita oferecer imóvel que já saiu.',
      'Preço divergente entre Domus e Rafael Sartori: vale o da Domus.',
    ],
    faq: [
      ['A foto de um imóvel sumiu. O que fazer?', 'O sistema confere de hora em hora e refaz sozinho as fotos a partir dos originais da Domus. Se persistir, avise.'],
      ['Como evito imóvel duplicado?', 'Cada imóvel tem uma impressão digital de 3 fotos; duplicado fica em rascunho e gera aviso.'],
    ],
  },
  {
    id: 'potencial',
    titulo: 'Potencial de compra',
    resumo: 'Análise interna de crédito e potencial de compra, para um lead ou avulsa.',
    passos: ['Escolha o lead ou faça uma análise avulsa com renda, entrada, FGTS e imóvel na troca.', 'O resultado alimenta a curadoria: de 3 a 5 imóveis entre 10% abaixo e 15% acima do potencial.'],
    dicas: ['Use antes de mandar pedido ao correspondente bancário: evita gastar análise com quem não tem perfil.'],
    faq: [['O cliente vê essa análise?', 'Esta tela é de uso interno: a Lu só pergunta e guarda; nunca dá resposta de crédito. Já a simulação do site (Simulador) é do cliente: ela gera um link único da análise, que abre o mesmo resultado por 90 dias.'], ['Como mando para o cliente a simulação que fiz no site?', 'No resultado do simulador, use "Copiar link" ou "Enviar no WhatsApp". O link também fica na linha do tempo do lead e no bloco "Simulações do site" da ficha. Ele abre só com os 4 últimos números do WhatsApp do cliente, vale 30 dias, trava depois de 5 erros e pode ser desativado ou trocado por um novo na ficha.'], ['O que é "Telefone não confirmado"?', 'A pessoa ainda não mandou nenhuma mensagem pelo WhatsApp (9545 ou 98913). Pode ser número de outra pessoa ou simulação de brincadeira. O selo some sozinho na primeira mensagem dela.']],
  },
  {
    id: 'visita',
    titulo: 'Roteiro de visita',
    resumo: 'Roteiro para antes e durante a visita e registro do que aconteceu, gravado na ficha, na linha do tempo e em tarefas.',
    passos: ['Ache o cliente pelo WhatsApp ou nome.', 'Veja as curadorias que ele já recebeu.', 'Depois da visita, registre o resumo e o próximo passo com data.'],
    dicas: ['Registre a visita no mesmo dia: a impressão do cliente é o que mais ajuda na negociação.'],
    faq: [],
  },
  {
    id: 'lps',
    titulo: 'Páginas (landing pages e curadorias)',
    resumo: 'Construtor de páginas por blocos com modelos premium, e as páginas de curadoria criadas por lead.',
    passos: [
      'Na Curadoria inteligente, o campo Lead busca por nome ou número nos negócios e nos contatos do seu WhatsApp. Contato do seu WhatsApp sem negócio vira negócio na hora, ligado à conversa, para a curadoria ler o que vocês falaram.',
      'Busca do site: o lead descreve o que procura, vê 2 ou 3 imóveis e pede a curadoria. Ela aparece aqui como "Sai sozinha às HH:MM". Publique para mandar na hora, edite à vontade, ou arquive para cancelar. Se ninguém mexer, em 30 minutos ela vai ao ar e a Lu manda o link pelo WhatsApp (se você já estiver conversando com a pessoa, ela não manda e te avisa).',
      'Curadoria aprovada vira uma página por lead (/curadoria/nome-xxxx) com os imóveis, o porquê de cada um e o botão para combinar a visita. O sistema registra quando o lead abre e reage.',
      'Para landing page de anúncio, crie a página por blocos, escolha o visual e confira a prévia em celular e computador.',
      'A busca por lead mostra as páginas já enviadas para cada cliente.',
      'No "Topo da página", escolha o imóvel do banner e toque na foto que quer usar. Na lista de imóveis, cada item mostra a foto e o preço; "Trocar" abre a busca por bairro, tipo, código ou nome.',
      '"Desfazer" e "Refazer" ficam na barra de baixo (ou Ctrl/⌘ + Z fora dos campos de texto).',
      'Em cada imóvel da lista, "✦ Escrever com IA" escreve o "Por que escolhi" com base no imóvel e no perfil do lead; se já houver texto, o botão vira "Melhorar com IA".',
    ],
    dicas: [
      'Curadoria nunca em links soltos: sempre a página do lead, para você saber se ele abriu.',
      'Página de anúncio: uma ação principal (WhatsApp ou formulário), repetida e sempre visível no celular.',
    ],
    faq: [
      ['Sei se o cliente abriu a curadoria?', 'Sim. A abertura e as reações aparecem no resumo da manhã e no card do lead.'],
      ['Quando sai o editor completo?', 'Está planejado em 3 entregas (camadas e propriedades; edição direta e desfazer; aba Resultados). Veja Novidades.'],
    ],
  },
  {
    id: 'estudio',
    titulo: 'Estúdio',
    resumo: 'Agendamento e publicação do Instagram e do Facebook, o kit do dia para Marketplace e Status do WhatsApp, e o controle do que está no ar.',
    passos: ['Programe posts do feed sempre com o Stories junto.', 'O kit do dia chega no seu WhatsApp às 7h30: imagem para o Status e título para o Marketplace.', 'Marque o que publicou para o sistema controlar vendidos.'],
    dicas: ['Todo dia: 1 post de imóvel e 1 de notícia ou conteúdo, de preferência com fotos sem marca d\'água.', 'Antes de agendar, confira se o imóvel ainda está disponível.', 'Stories de imóvel (modelo novo): capa na fachada, sala ou área gourmet, nunca quarto ou banheiro; tipo, bairro, até 4 dados, preço completo e a chamada "Responda e eu te mando o vídeo". Para trocar a foto, ajuste a foto da capa da peça.', 'A área só aparece se o valor por m² for plausível (entre R$ 2.000 e R$ 10.000); fora disso, confira o cadastro.'],
    faq: [],
  },
  {
    id: 'blog',
    titulo: 'Blog',
    resumo: 'Artigos e perguntas frequentes do site. Nada vai ao ar sem "Aprovar e publicar".',
    passos: ['Revise, edite e aprove. O site puxa os publicados a cada 30 min, das 7h às 22h.'],
    dicas: ['Notícia da região só com fonte oficial ou veículo confiável.'],
    faq: [],
  },
  {
    id: 'anuncios',
    titulo: 'Anúncios',
    resumo: 'Visão da conta da Meta com o custo por lead real (gasto da Meta cruzado com os leads do CRM) e mergulho por campanha, conjunto e anúncio.',
    passos: ['Veja o dia a dia, os pontos de atenção e o desempenho por anúncio.', 'Leads, temperatura e visitas vêm do CRM, pelo anúncio de origem.'],
    dicas: ['Julgue anúncio por lead que vira conversa e visita, não só pelo custo por lead.', 'Dê pelo menos 3 a 5 dias e algumas dezenas de leads antes de cortar um anúncio.'],
    faq: [['Lead do formulário da Meta entra onde?', 'Direto no Pipeline, com as respostas mapeadas (prazo, crédito) e uma tarefa de prioridade alta para você ligar.']],
  },
  {
    id: 'relatorios',
    titulo: 'Relatórios do proprietário',
    resumo: 'Relatório para o dono do imóvel: site, Instagram, anúncios, interessados, visitas e mercado, com a análise escrita na sua voz.',
    passos: ['Gere, revise a análise e só então libere o link e envie pelo WhatsApp.'],
    dicas: ['Mande todo mês para os proprietários: é a melhor forma de manter a exclusividade e ajustar preço com dados.'],
    faq: [],
  },
  {
    id: 'config',
    titulo: 'Ajustes',
    resumo: 'Horário de visitas, Google Agenda, assistente do site, app no iPhone e no Mac, notificações e segurança.',
    passos: ['Horário de visitas: dias, início e fim, duração e antecedência mínima.', 'Instale o admin como app no iPhone e no Mac para receber notificações.'],
    dicas: ['Mantenha o duplo fator ativo e não compartilhe o código.'],
    faq: [],
  },
];

// Texto corrido do manual para a IA de ajuda
export function manualTexto() {
  return MANUAL.map((s) => [
    `## ${s.titulo} (aba: ${s.id})`, s.resumo,
    s.passos.length ? 'Como usar:\n' + s.passos.map((p) => '- ' + p).join('\n') : '',
    s.dicas.length ? 'Boas práticas:\n' + s.dicas.map((p) => '- ' + p).join('\n') : '',
    s.faq.length ? 'Perguntas frequentes:\n' + s.faq.map(([p, r]) => `- ${p} ${r}`).join('\n') : '',
  ].filter(Boolean).join('\n')).join('\n\n');
}
