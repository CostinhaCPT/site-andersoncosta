'use client';
// Previsão de negócios: valor de cada negócio, comissão bruta e líquida, chance de fechar e mês provável.
// O valor vem do próprio negócio; sem ele, do imóvel do anúncio, do primeiro imóvel de interesse ou da faixa do lead.
import { PROBABILIDADE } from './crm';

export const AJUSTES_PADRAO = { imposto_pct: 6, fee_pct: 15, comissao_pct: 5 };

// Prazo que o lead contou, em dias até o fechamento provável
const DIAS_PRAZO = { ate_3m: 60, '3_6m': 135, '6_12m': 270, mais_12m: 450, pesquisando: 240 };
// Sem prazo contado: tempo típico até fechar a partir da etapa
const DIAS_ETAPA = { novo: 180, em_conversa: 180, qualificado: 120, curadoria_enviada: 120, visita_agendada: 75, visita_realizada: 60, proposta: 30,
  cap_contato: 150, cap_avaliacao: 120, cap_acm: 100, cap_negociacao: 80, cap_autorizado: 120, cap_anunciado: 90 };

export const FONTES = { negocio: 'Valor do negócio', imovel: 'Imóvel do anúncio', interesse: 'Imóvel de interesse', faixa: 'Faixa do lead', nenhum: 'Sem valor' };

/** Termômetro (0 a 100) ajusta a chance da etapa: 0 corta pela metade, 50 mantém, 100 aumenta 50%. */
export const fatorTermometro = (t) => (t == null ? 1 : 0.5 + Math.min(100, Math.max(0, Number(t))) / 100);

export function calcular(lead, precos, aj) {
  const pr = (c) => (c && precos[String(c).toUpperCase()]) || null;
  let valor = 0, fonte = 'nenhum', imovel = null;
  if (Number(lead.valor) > 0) { valor = Number(lead.valor); fonte = 'negocio'; imovel = pr(lead.imovel_codigo); }
  else if (pr(lead.imovel_codigo)?.preco > 0) { imovel = pr(lead.imovel_codigo); valor = Number(imovel.preco); fonte = 'imovel'; }
  else {
    const int = (lead.imoveis_interesse || []).map(pr).find((i) => i?.preco > 0);
    if (int) { imovel = int; valor = Number(int.preco); fonte = 'interesse'; }
    else if (Number(lead.faixa_max) > 0) { valor = Number(lead.faixa_max); fonte = 'faixa'; }
  }
  const pct = Number(lead.comissao_pct ?? aj.comissao_pct ?? 5);
  const bruta = valor * pct / 100;
  const liquida = bruta * (1 - aj.imposto_pct / 100) * (1 - aj.fee_pct / 100);
  const base = PROBABILIDADE[lead.etapa] ?? 0.05;
  const chance = Math.min(0.95, base * fatorTermometro(lead.termometro));
  const dias = lead.etapa === 'proposta' ? 30 : DIAS_PRAZO[lead.prazo_compra] ?? DIAS_ETAPA[lead.etapa] ?? 180;
  const fecha = new Date(Date.now() + dias * 864e5);
  return { ...lead, valor_calc: valor, fonte, imovel, pct, bruta, liquida, chance, ponderada: liquida * chance, fecha, mes: fecha.toISOString().slice(0, 7) };
}

export const mesRotulo = (ym) => new Date(ym + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');
