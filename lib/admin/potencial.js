// Potencial de compra do lead: uso interno do Anderson (a Lu nunca informa crédito ao cliente).
// Capacidade = se consegue comprar (renda, entrada, idade, dívidas). Interesse = se quer comprar agora.
// Regras de mercado: lib/financiamento.js (taxas editáveis no painel, em config "credito").
import { BANCOS, TETO_SFH, IDADE_MAX_FIM, COMPROMETIMENTO } from '@/lib/financiamento';

export const LTV_SAC = 0.8; // Caixa voltou a financiar até 80% no SAC (out/2025)
export const CUSTOS_PCT = 0.035; // ITBI de 2% + cartório: reserva de 3,5% do preço
export const FOLGA_SEGUROS = 0.93; // parte da parcela máxima que sobra depois de seguros (MIP/DFI) e tarifa: estimativa
export const PRAZO_MAX_MESES = 420;
// Minha Casa Minha Vida (urbano), desde abr/2026. Faixas 1 e 2: teto varia por município (até R$ 275.000).
export const MCMV = [
  { faixa: 1, renda: 3200, teto: 275000 },
  { faixa: 2, renda: 5000, teto: 275000 },
  { faixa: 3, renda: 9600, teto: 400000 },
  { faixa: 4, renda: 13000, teto: 600000 },
];
export const REGIMES = [['clt', 'CLT'], ['servidor', 'Servidor público'], ['autonomo', 'Autônomo / profissional liberal'], ['empresario', 'Empresário (pró-labore)'], ['aposentado', 'Aposentado'], ['misto', 'Misto']];
export const RESTRICAO = [['nao', 'Nome limpo'], ['nao_sabe', 'Não sabe'], ['sim', 'Tem restrição']];

const num = (v) => { const d = String(v ?? '').replace(/[^\d,]/g, '').replace(',', '.'); return d === '' ? null : Number(d); };
export const brl = (v) => (v == null || Number.isNaN(v) ? '' : Math.round(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
const arred = (v, passo = 1000) => Math.floor(v / passo) * passo;

/** Parcela inicial SAC por real financiado, para taxa anual (%) e prazo em meses. */
const fatorSac = (taxa, n) => 1 / n + (Math.pow(1 + taxa / 100, 1 / 12) - 1);

export function calcular(d, { bancos = BANCOS, alvo = null } = {}) {
  const renda = num(d.renda), dividas = num(d.dividas) || 0, entrada = num(d.entrada) || 0, fgtsBruto = num(d.fgts) || 0;
  const idade = num(d.idade);
  if (!renda || renda <= 0) return { incompleto: true, falta: ['renda familiar'] };
  const falta = [];
  if (d.entrada === '' || d.entrada == null) falta.push('entrada');
  if (!idade) falta.push('idade de quem vai financiar (o mais velho)');
  if (!d.restricao) falta.push('se tem restrição no nome');

  const banco = [...bancos].sort((a, b) => a.taxa - b.taxa)[0];
  const prazoIdade = idade ? Math.floor((IDADE_MAX_FIM - idade) * 12) : PRAZO_MAX_MESES;
  const n = Math.max(0, Math.min(PRAZO_MAX_MESES, prazoIdade));
  const parcelaMax = Math.max(0, renda * COMPROMETIMENTO - dividas);
  const parcelaUtil = parcelaMax * FOLGA_SEGUROS;
  const finRenda = n >= 60 ? parcelaUtil / fatorSac(banco.taxa, n) : 0;

  // FGTS só entra se o comprador tiver direito e o imóvel estiver no teto do SFH
  const fgts = d.fgts_direito ? fgtsBruto : 0;
  const recursos = entrada + fgts;
  const c = CUSTOS_PCT;
  // Preço máximo: o financiamento cobre até 80% e o resto (mais ITBI e cartório) sai dos recursos próprios
  const tetoPorRenda = (finRenda + recursos) / (1 + c);
  const tetoPorEntrada = recursos / (1 + c - LTV_SAC);
  const teto = Math.max(0, Math.min(tetoPorRenda, tetoPorEntrada));
  const limitante = tetoPorRenda <= tetoPorEntrada ? 'renda' : 'entrada';

  const out = {
    banco: banco.nome, taxa: banco.taxa, prazoMeses: n, parcelaMax, finRenda, recursos, fgtsUsado: fgts,
    teto: arred(teto), limitante, tetoPorRenda: arred(tetoPorRenda), tetoPorEntrada: arred(tetoPorEntrada), falta,
    mcmv: MCMV.find((f) => renda <= f.renda) || null, sfh: true,
  };

  // Imóvel que o cliente quer: o que falta, e quanto precisaria
  const precoAlvo = typeof alvo?.preco === 'number' ? alvo.preco : num(alvo?.preco ?? d.alvo);
  if (precoAlvo) {
    const fin = Math.min(precoAlvo * LTV_SAC, Math.max(0, precoAlvo * (1 + c) - recursos));
    const precisaRecursos = precoAlvo * (1 + c) - Math.min(precoAlvo * LTV_SAC, finRenda);
    const parcelaFin = fin * fatorSac(banco.taxa, n || PRAZO_MAX_MESES);
    out.alvo = {
      preco: precoAlvo, codigo: alvo?.codigo || null, financiamento: fin, parcela: parcelaFin,
      faltaEntrada: Math.max(0, precoAlvo * (1 + c) - precoAlvo * LTV_SAC - recursos),
      rendaNecessaria: (parcelaFin / FOLGA_SEGUROS + dividas) / COMPROMETIMENTO,
      faltaRenda: Math.max(0, (parcelaFin / FOLGA_SEGUROS + dividas) / COMPROMETIMENTO - renda),
      precisaRecursos, cobre: teto >= precoAlvo, sfh: precoAlvo <= TETO_SFH,
      financiaAceita: alvo?.aceita_financiamento,
    };
    out.sfh = precoAlvo <= TETO_SFH;
  }

  // Nota de capacidade (0 a 100)
  let nota;
  if (out.alvo) {
    const r = teto / out.alvo.preco;
    nota = r >= 1.1 ? 92 : r >= 1 ? 85 : r >= 0.95 ? 72 : r >= 0.85 ? 58 : r >= 0.7 ? 40 : 20;
  } else nota = teto >= 200000 ? 70 : teto >= 120000 ? 55 : 35;
  if (d.restricao === 'sim') nota = Math.min(nota, 25);
  else if (d.restricao === 'nao_sabe') nota -= 8;
  if (['autonomo', 'empresario', 'misto'].includes(d.regime)) nota -= 5;
  if (n < 180) nota -= 10;
  if (falta.length) nota -= 5 * falta.length;
  out.nota = Math.max(0, Math.min(100, Math.round(nota)));
  out.faixa = out.nota >= 75 ? ['pronto', 'Pronto para o correspondente'] : out.nota >= 45 ? ['ajuste', 'Possível com ajuste'] : ['preparar', 'Sem perfil hoje: plano de preparação'];
  out.saidas = saidas(d, out, renda, dividas);
  return out;
}

function saidas(d, r, renda, dividas) {
  const s = [];
  const a = r.alvo;
  if (d.restricao === 'sim') s.push('Regularizar a restrição no nome antes de pedir crédito. Enquanto isso, não mandar ao correspondente.');
  if (a?.financiaAceita === false) s.push(`O imóvel ${a.codigo || ''} não aceita financiamento: só serve para compra com recursos próprios.`);
  if (a && !a.cobre) {
    if (a.faltaEntrada > 0) s.push(`Faltam cerca de ${brl(a.faltaEntrada)} de recursos próprios (entrada mais ITBI e cartório). Opções: juntar a diferença, usar FGTS${d.fgts_direito ? '' : ' (se tiver 3 anos de carteira e não tiver imóvel na cidade)'} ou vender um bem.`);
    if (a.faltaRenda > 0) s.push(`Para a parcela caber, a renda precisaria ser de cerca de ${brl(a.rendaNecessaria)} (faltam ${brl(a.faltaRenda)}). Opções: somar a renda de outra pessoa que entre no contrato, ou dar uma entrada maior para financiar menos.`);
    if (a.preco > r.teto && r.teto > 0) s.push(`Mostrar imóveis do catálogo até ${brl(r.teto)}, que cabem hoje no perfil.`);
  }
  if (dividas > 0 && r.limitante === 'renda') s.push(`Quitar ou reduzir as parcelas que já paga (${brl(dividas)} por mês) libera margem: sem elas, o teto subiria cerca de ${brl(dividas * FOLGA_SEGUROS / fatorSac(r.taxa, r.prazoMeses || PRAZO_MAX_MESES))}.`);
  if (r.mcmv && (!a || a.preco <= r.mcmv.teto)) s.push(`Pela renda, enquadra no Minha Casa Minha Vida faixa ${r.mcmv.faixa} (imóvel até ${brl(r.mcmv.teto)}${r.mcmv.faixa <= 2 ? ', conforme o município' : ''}), com juros menores que o SBPE. Simular com o correspondente.`);
  if (r.prazoMeses < 420 && r.prazoMeses >= 60) s.push(`Pela idade, o prazo máximo fica em ${Math.round(r.prazoMeses / 12)} anos. Incluir um comprador mais novo no contrato pode alongar o prazo.`);
  if (['autonomo', 'empresario', 'misto'].includes(d.regime)) s.push('Renda sem holerite: separar declaração de IR e extratos dos últimos 6 a 12 meses para comprovar.');
  if (a && a.sfh === false) s.push('Imóvel acima do teto do SFH (R$ 2.250.000): financiamento pelo SFI e sem uso de FGTS.');
  s.push('Se a avaliação do banco vier abaixo do preço, o financiamento é calculado sobre o menor valor. Use o laudo para negociar o preço com o proprietário.');
  return s;
}

const PESO_ETAPA = { visita_agendada: 30, visita_realizada: 30, proposta: 35, curadoria_enviada: 20, qualificado: 20, em_conversa: 10, novo: 5 };
const PESO_PRAZO = { ate_3m: 30, '3_6m': 20, '6_12m': 10, mais_12m: 3, pesquisando: 0 };
/** Interesse (0 a 100): etapa, prazo, atividade recente, visitas e sinais do lead. */
export function interesse(l, visitas = 0) {
  let n = (PESO_ETAPA[l.etapa] || 0) + (PESO_PRAZO[l.prazo_compra] || 0);
  const ult = Date.parse(l.ultima_atividade || l.atualizado_em || l.criado_em || 0);
  const dias = (Date.now() - ult) / 864e5;
  n += dias <= 3 ? 20 : dias <= 7 ? 10 : dias <= 30 ? 3 : 0;
  if (visitas > 0) n += 10;
  if (l.motivacao_forte) n += 10;
  if (l.decisores_alinhados) n += 5;
  return Math.max(0, Math.min(100, n));
}

export function quadrante(cap, int) {
  if (cap == null) return 'Complete os dados para ver a capacidade.';
  if (cap >= 75 && int >= 50) return 'Prioridade: visita e envio ao correspondente.';
  if (cap >= 75) return 'Pode comprar, mas ainda sem urgência: nutrir com os imóveis certos e descobrir o motivo.';
  if (int >= 50) return 'Quer comprar, mas o crédito não fecha hoje: trabalhar as saídas abaixo antes do correspondente.';
  return 'Acompanhamento mensal com conteúdo e imóveis no perfil. Não mandar ao correspondente agora.';
}

/** Texto para o correspondente bancário (só com autorização do cliente). */
export function resumoCorrespondente(lead, d, r) {
  const l = [
    `Cliente: ${lead.nome || ''}${lead.whatsapp ? ` · ${lead.whatsapp}` : ''}`,
    `Renda familiar bruta: ${brl(num(d.renda))}${d.compoe ? ` (compõe com: ${d.compoe})` : ''} · ${(REGIMES.find((x) => x[0] === d.regime) || ['', 'regime não informado'])[1]}`,
    `Parcelas atuais: ${brl(num(d.dividas) || 0)} · Restrição: ${(RESTRICAO.find((x) => x[0] === d.restricao) || ['', 'não informado'])[1]}`,
    `Entrada: ${brl(num(d.entrada) || 0)} · FGTS: ${brl(num(d.fgts) || 0)}${d.fgts_direito ? ' (tem direito)' : ''} · Idade do mais velho: ${d.idade || 'não informado'}`,
    r?.alvo ? `Imóvel: ${r.alvo.codigo ? `${r.alvo.codigo}, ` : ''}${brl(r.alvo.preco)} · financiamento estimado ${brl(r.alvo.financiamento)}` : '',
    `Estimativa interna: teto de ${brl(r?.teto)} pela ${r?.limitante === 'renda' ? 'renda' : 'entrada'}${r?.mcmv ? ` · pode enquadrar no MCMV faixa ${r.mcmv.faixa}` : ''}`,
    'Cliente autorizou o compartilhamento destes dados para a análise de crédito.',
  ];
  return l.filter(Boolean).join('\n');
}
