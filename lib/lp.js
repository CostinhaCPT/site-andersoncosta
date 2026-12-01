// Landing page blocks. Header, hero and footer are fixed; everything in between is
// a list of blocks the admin can add, remove, reorder and edit.

export const BLOCOS = {
  imoveis: {
    nome: 'Imóveis selecionados', desc: 'Cards com foto, preço e o motivo de cada escolha. Na curadoria, o lead reage a cada um.',
    novo: () => ({ titulo: 'Os imóveis que separei', intro: '', itens: [], reacoes: true }),
  },
  imovel_destaque: {
    nome: 'Imóvel em destaque', desc: 'Galeria, ficha completa e descrição de um imóvel.',
    novo: () => ({ codigo: '' }),
  },
  analise: {
    nome: 'Análise de compra', desc: 'Preço por m² comparado ao bairro e simulação de financiamento.',
    novo: () => ({ codigo: '' }),
  },
  texto: {
    nome: 'Texto', desc: 'Título e parágrafos livres.',
    novo: () => ({ titulo: '', texto: '' }),
  },
  lista: {
    nome: 'Lista de pontos', desc: 'Destaques curtos em tópicos.',
    novo: () => ({ titulo: '', itens: [''] }),
  },
  video: {
    nome: 'Vídeo', desc: 'Vídeo do YouTube (tour ou vídeo honesto).',
    novo: () => ({ titulo: '', url: '' }),
  },
  metodo: {
    nome: 'Método Compra Segura', desc: 'Os 3 passos do método: curadoria, análise e visita comigo.',
    novo: () => ({ titulo: 'Como eu trabalho' }),
  },
  sobre: {
    nome: 'Sobre o Anderson', desc: 'Apresentação curta com foto.',
    novo: () => ({ titulo: 'Quem vai te atender', texto: 'Sou o Anderson Costa, corretor em Jaraguá do Sul (CRECI SC 68594). Antes de ser corretor, passei quase 20 anos em marketing e vendas. Trabalho com poucos clientes por vez para conseguir entender cada família, comparar com números e ser honesto sobre cada imóvel.' }),
  },
  faq: {
    nome: 'Perguntas frequentes', desc: 'Perguntas e respostas.',
    novo: () => ({ titulo: 'Perguntas frequentes', itens: [{ p: '', r: '' }] }),
  },
  galeria: {
    nome: 'Galeria de fotos', desc: 'Fotos soltas (ex.: do bairro ou de um imóvel de parceiro).',
    novo: () => ({ titulo: '', fotos: [] }),
  },
  formulario: {
    nome: 'Formulário de contato', desc: 'Nome e WhatsApp. O lead entra direto no pipeline.',
    novo: () => ({ titulo: 'Quer receber sua curadoria?', texto: 'Deixe seu nome e WhatsApp que eu te chamo pessoalmente.', botao: 'Quero falar com o Anderson' }),
  },
  letreiro: {
    nome: 'Letreiro animado', desc: 'Faixa com frases curtas rolando (destaques do imóvel ou do bairro).',
    novo: () => ({ itens: ['Destaque 1', 'Destaque 2', 'Destaque 3'], fundo: 'escuro' }),
  },
  numeros: {
    nome: 'Números grandes', desc: 'Área, terreno, quartos e vagas em números grandes. Pode puxar do imóvel.',
    novo: () => ({ codigo: '', itens: [] }),
  },
  ambientes: {
    nome: 'Ambientes em abas', desc: 'Foto grande e texto que trocam ao clicar: “como é morar aqui”.',
    novo: () => ({ titulo: 'Como é morar aqui', itens: [{ titulo: '', texto: '', foto: '' }] }),
  },
  bairro: {
    nome: 'Bairro com foto no texto', desc: 'Nome do bairro gigante preenchido pela foto, texto e tempos até os pontos importantes.',
    novo: () => ({ nome: '', texto: '', foto: '', codigo: '', distancias: [] }),
  },
  analise_rapida: {
    nome: 'Análise em 30 segundos', desc: 'Formulário escuro com renda e entrada por faixa. Vira lead no Pipeline com o potencial preenchido.',
    novo: () => ({ titulo: 'Saiba se cabe no seu bolso em 30 segundos.', texto: 'Preço por m² comparado com o bairro e uma simulação com os números da sua família. Eu mando a análise completa no seu WhatsApp.', botao: 'Receber minha análise' }),
  },
  html: {
    nome: 'HTML livre', desc: 'Cole um código (widget, mapa, calculadora). Roda isolado, sem acesso ao resto da página.',
    novo: () => ({ codigo: '', altura: 480 }),
  },
  final: {
    nome: 'Chamada final grande', desc: 'Título enorme sobre foto, com botão de WhatsApp.',
    novo: () => ({ titulo: 'Vem ver de perto.', foto: '', botao: 'Agendar pelo WhatsApp', mensagem: 'Oi, Anderson! Quero agendar uma visita.' }),
  },
  cta: {
    nome: 'Chamada para ação', desc: 'Faixa escura com um botão de WhatsApp.',
    novo: () => ({ titulo: 'Vamos conversar?', texto: '', botao: 'Falar no WhatsApp', mensagem: 'Oi, Anderson! Vi a página e quero conversar.' }),
  },
};

// Pares de fontes (Google Fonts servidas pelo próprio site, sem mandar o IP do visitante ao Google)
export const FONTES = {
  marca: { nome: 'Marca', titulo: 'Syncopate', corpo: 'Montserrat', desc: 'A identidade do site' },
  manchete: { nome: 'Manchete', titulo: 'Anton', corpo: 'Montserrat', rotulo: 'JetBrains Mono', desc: 'Condensada, impacto de revista' },
  cartaz: { nome: 'Cartaz', titulo: 'Bebas Neue', corpo: 'Inter', rotulo: 'JetBrains Mono', desc: 'Alta e limpa' },
  editorial: { nome: 'Editorial', titulo: 'Playfair Display', corpo: 'Inter', desc: 'Serifada elegante, alto padrão' },
  classico: { nome: 'Clássico', titulo: 'Cormorant Garamond', corpo: 'Manrope', desc: 'Luxo discreto' },
  boutique: { nome: 'Boutique', titulo: 'DM Serif Display', corpo: 'Manrope', desc: 'Serifada marcante' },
  autoral: { nome: 'Autoral', titulo: 'Fraunces', corpo: 'Inter', desc: 'Serifada moderna com personalidade' },
  moderno: { nome: 'Moderno', titulo: 'Space Grotesk', corpo: 'Inter', rotulo: 'JetBrains Mono', desc: 'Geométrica, tecnológica' },
  industrial: { nome: 'Industrial', titulo: 'Oswald', corpo: 'Inter', desc: 'Condensada e firme' },
};
export const FUNDOS = { claro: 'Claro', papel: 'Papel', escuro: 'Escuro' };

export const ORDEM_BLOCOS = Object.keys(BLOCOS);
export const novoId = () => Math.random().toString(36).slice(2, 10);
export const novoBloco = (tipo) => ({ id: novoId(), tipo, dados: BLOCOS[tipo].novo() });

export const MODELOS = {
  curadoria: () => ({
    hero: { eyebrow: 'Curadoria Compra Segura', titulo: '{nome}, separei estes imóveis para vocês', subtitulo: 'Escolhi pensando no que vocês me contaram. Para cada um, digo por que entrou na lista e o que merece atenção.', cta_texto: 'Ver os imóveis', cta_acao: 'rolar' },
    blocos: [novoBloco('imoveis'), novoBloco('metodo'), novoBloco('cta')],
    opcoes: { chat: false },
  }),
  imovel: () => ({
    hero: { estilo: 'manchete', eyebrow: '', titulo: '', subtitulo: '', cta_texto: 'Quero visitar', cta_acao: 'whatsapp', card: true },
    blocos: [novoBloco('letreiro'), novoBloco('numeros'), novoBloco('ambientes'), novoBloco('bairro'), novoBloco('analise_rapida'), novoBloco('metodo'), novoBloco('final')],
    opcoes: { chat: false, tema: { fonte: 'manchete', fundo: 'papel' } },
  }),
  captacao: () => ({
    hero: { estilo: 'manchete', eyebrow: 'Para proprietários em Jaraguá do Sul', titulo: 'Venda seu imóvel pelo valor certo, para quem pode comprar', subtitulo: 'Avaliação com dados reais do bairro, fotos e vídeo profissionais e visitas só com compradores que já passaram por uma conversa de perfil.', cta_texto: 'Quero minha avaliação', cta_acao: 'formulario' },
    blocos: [novoBloco('formulario'), novoBloco('lista'), novoBloco('faq'), novoBloco('final')],
    opcoes: { chat: false, tema: { fonte: 'manchete', fundo: 'claro' } },
  }),
  campanha: () => ({
    hero: { eyebrow: 'Anderson Costa Imóveis', titulo: '', subtitulo: '', cta_texto: 'Quero ver as opções', cta_acao: 'formulario' },
    blocos: [novoBloco('imoveis'), novoBloco('metodo'), novoBloco('formulario'), novoBloco('faq')],
    opcoes: { chat: true },
  }),
};

// Codes referenced by a page's blocks
export function codigosDe(blocos = []) {
  const s = new Set();
  for (const b of blocos) {
    if (b.dados?.codigo) s.add(String(b.dados.codigo).toUpperCase());
    for (const it of b.dados?.itens || []) if (it?.codigo) s.add(String(it.codigo).toUpperCase());
  }
  return [...s];
}

export const slugAleatorio = (n = 10) => {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = ''; const r = crypto.getRandomValues(new Uint8Array(n));
  for (const x of r) s += a[x % a.length];
  return s;
};
