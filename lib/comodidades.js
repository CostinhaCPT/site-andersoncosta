// Comodidades que viram filtro no site. A chave é a gravada em imoveis.comodidades pela função "comodidades",
// que cruza a ficha da Domus, a do Rafael Sartori e o nosso anúncio. Ordem = ordem dos botões.
export const COMODIDADES = [
  ['piscina', 'Piscina'],
  ['espaco_piscina', 'Espaço para piscina'],
  ['elevador', 'Elevador'],
  ['mobiliado', 'Mobiliado'],
  ['semimobiliado', 'Semimobiliado'],
  ['area_gourmet', 'Área gourmet'],
  ['sacada', 'Sacada'],
  ['academia', 'Academia'],
  ['salao_festas', 'Salão de festas'],
  ['playground', 'Playground'],
  ['espaco_pet', 'Espaço pet'],
  ['portaria', 'Portaria'],
  ['condominio_fechado', 'Condomínio fechado'],
  ['quintal', 'Quintal'],
  ['energia_solar', 'Energia solar'],
  ['ar_condicionado', 'Ar-condicionado'],
  ['vista', 'Vista'],
  ['lareira', 'Lareira'],
];
export const NOME_COMODIDADE = Object.fromEntries(COMODIDADES);
/** O imóvel tem todas as comodidades pedidas? */
export const temTodas = (i, pedidas) => !pedidas.length || pedidas.every((c) => (i.comodidades || []).includes(c));
