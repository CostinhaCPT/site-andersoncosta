// Motor de cálculo único do Crédito Expresso (simulador do site, função "simulador" e testes de paridade com o PRO V4.6).
// Funções puras: nada de DOM, rede ou banco. Recebe a configuração da api-financeira (/v1/configuracao -> dados)
// e um perfil explícito. Portado do PRO V4.6 (makeRows, scenario, powerAt, hypotheticalAt, propertyEstimate).
// Correções em relação ao PRO estão marcadas com "CORREÇÃO" e cobertas por testes (scripts/simulador/testes).

export const MOTOR_VERSAO = '1.3.0';

// Bancos do PRO, na mesma ordem. A taxa vem da média do BCB na configuração (mercado, indexador TR).
// CORREÇÃO: banco sem taxa média na configuração fica de fora (o PRO usava um valor fixo sem fonte, ex.: Caixa 11,97%).
export const BANCOS = [['sicoob', 'Sicoob'], ['caixa', 'Caixa'], ['sicredi', 'Sicredi'], ['bradesco', 'Bradesco'], ['bb', 'Banco do Brasil'], ['itau', 'Itaú'], ['santander', 'Santander']];
export const TIPOS_RESIDENCIAIS = ['casa', 'casa-geminada', 'apartamento', 'cobertura', 'sobrado'];
export const REGIAO_UF = { AC: 'N', AP: 'N', AM: 'N', PA: 'N', RO: 'N', RR: 'N', TO: 'N', AL: 'NE', BA: 'NE', CE: 'NE', MA: 'NE', PB: 'NE', PE: 'NE', PI: 'NE', RN: 'NE', SE: 'NE', DF: 'CO', GO: 'CO', MT: 'CO', MS: 'CO', ES: 'SE', MG: 'SE', RJ: 'SE', SP: 'SE', PR: 'S', RS: 'S', SC: 'S' };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const finito = (x) => typeof x === 'number' && Number.isFinite(x);
export const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

/** Taxa mensal: nominal anual / 12, ou efetiva anual convertida por (1 + i)^(1/12) - 1. */
export function taxaMensal(taxaAA, nominal) {
  return nominal ? taxaAA / 1200 : Math.expm1(Math.log1p(taxaAA / 100) / 12);
}
/** Fator da primeira parcela: SAC 1/n + i; PRICE i / (1 - (1 + i)^-n); taxa zero sem divisão por zero. */
export function fator(j, n, s) {
  return s === 'SAC' ? 1 / n + j : j === 0 ? 1 / n : j / (-Math.expm1(-n * Math.log1p(j)));
}
export function totalPago(f, j, n, s) {
  return s === 'SAC' ? f * (1 + j * (n + 1) / 2) : f * fator(j, n, s) * n;
}
export function capacidade(parcela, j, n, s) {
  return Math.max(0, parcela) / fator(j, n, s);
}

/**
 * Município da api-financeira em formato único. Aceita o formato de /v1/municipios
 * ({municipio, sigla_regiao, limites.faixas_1_2.valor}) e o de /v1/avaliar ({nome, regiao, limite_faixas_1_2}).
 * CORREÇÃO: o PRO e a prévia Online liam só o segundo formato e não reconheciam a resposta de /v1/municipios.
 */
export function normalizarMunicipio(x) {
  if (!x || typeof x !== 'object') return null;
  const nome = x.nome ?? x.municipio ?? null;
  const uf = x.uf ?? null;
  const regiao = ['N', 'NE', 'CO', 'SE', 'S'].includes(x.sigla_regiao) ? x.sigla_regiao : ['N', 'NE', 'CO', 'SE', 'S'].includes(x.regiao) ? x.regiao : (uf ? REGIAO_UF[uf] : null) ?? null;
  const limite = Number(x.limite_faixas_1_2 ?? x.limites?.faixas_1_2?.valor);
  if (!nome || !uf) return null;
  return { ibge: Number(x.ibge) || null, nome, uf, regiao, limite_faixas_1_2: limite > 0 ? limite : null };
}

/**
 * Perfil com os padrões do PRO V4.6: comprometimento 30%, reserva de seguros e tarifas R$ 150, custos 0%,
 * hipótese de entrada 20%, prazo 420 meses, SAC e PRICE. Nada de FGTS, subsídio ou idade presumidos.
 * entrada: null = não informada (usa a hipótese de 20%); 0 = declarou que não tem; número = valor declarado.
 */
export function perfil(p = {}) {
  const idade = finito(p.idade) && p.idade > 0 ? p.idade : null;
  const limiteIdade = idade ? Math.max(0, Math.min(420, Math.floor((80.5 - idade) * 12))) : 420;
  const renda = Math.max(0, Number(p.renda) || 0);
  const entrada = p.entrada === null || p.entrada === undefined || p.entrada === '' ? null : Math.max(0, Number(p.entrada) || 0);
  const ativoVenda = Math.max(0, Number(p.bemVendido) || 0);
  return {
    r: renda,
    n: Math.min(clamp(Math.floor(finito(p.prazo) ? p.prazo : 420), 1, 420), limiteIdade),
    prazoIdade: limiteIdade,
    ratio: clamp(finito(p.comprometimento) ? p.comprometimento : 30, 1, 50) / 100,
    ins: finito(p.reserva) ? Math.max(0, p.reserva) : 150,
    debt: Math.max(0, Number(p.dividas) || 0),
    cash: (entrada ?? 0) + ativoVenda,
    entradaConhecida: entrada !== null || ativoVenda > 0,
    fg: Math.max(0, Number(p.fgts) || 0),
    subInformado: Math.max(0, Number(p.subsidio) || 0),
    cost: clamp(Number(p.custos) || 0, 0, 100) / 100,
    pct: clamp(finito(p.entradaPct) ? p.entradaPct : 20, 20, 80) / 100,
    permutaPendente: Math.max(0, Number(p.permutaPendente) || 0),
    parcelaDesejada: Math.max(0, Number(p.parcelaDesejada) || 0),
    idadeInvalida: idade !== null && (idade < 18 || idade > 100),
    cotista: ['sim', 'nao'].includes(p.cotista) ? p.cotista : 'desconhecido',
    proCotista: p.proCotista === 'sim' ? 'sim' : 'desconhecido',
    imovelProprio: p.imovelProprio === 'sim' ? 'sim' : p.imovelProprio === 'nao' ? 'nao' : 'desconhecido',
    imovelLocal: p.imovelLocal === 'sim' ? 'sim' : p.imovelLocal === 'nao' ? 'nao' : 'desconhecido',
    financiamentoAtivo: p.financiamentoAtivo === 'sim' ? 'sim' : p.financiamentoAtivo === 'nao' ? 'nao' : 'desconhecido',
    sistemas: Array.isArray(p.sistemas) && p.sistemas.length ? p.sistemas.filter((s) => s === 'SAC' || s === 'PRICE') : ['SAC', 'PRICE'],
    // Ajustes manuais do PRO (cota e prazo por banco); a taxa vem da configuração
    bancos: p.bancos || {},
    tetoManual: Math.max(0, Number(p.tetoManual) || 0),
  };
}

/** Subsídio aplicável: informado, limitado ao máximo do MCMV na região (o PRO nunca presume subsídio). */
function subsidio(cfg, c, municipio) {
  return Math.min(c.subInformado, cfg?.mcmv?.subsidio_maximo?.[municipio?.regiao === 'N' ? 'norte' : 'demais_regioes'] || 0);
}

function hojeSP(hoje) {
  return hoje || new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

/** Condições comerciais validadas e vigentes (camadas 3 e 4) que batem com a modalidade (igual ao liveConditions do PRO). */
function condicoesVivas(cfg, c, { programa, cond, regiao, sistema, banco, preco, avaliacao, hoje }) {
  return (cfg.condicoes_comerciais || []).filter((x) => x.programa === programa && x.banco === banco && x.status_validacao === 'validada' && x.validade && x.validade >= hoje
    && (!x.regioes || x.regioes.includes(regiao)) && (!x.condicao_imovel || x.condicao_imovel === 'qualquer' || x.condicao_imovel === cond)
    && (!x.sistema || x.sistema === 'qualquer' || x.sistema === sistema) && (!x.tipo_imovel || x.tipo_imovel === 'residencial')
    && (x.renda_min == null || c.r >= x.renda_min) && (x.renda_max == null || c.r <= x.renda_max)
    && (x.valor_imovel_max == null || (preco > 0 && preco <= x.valor_imovel_max)) && (x.valor_avaliacao_max == null || !avaliacao || avaliacao <= x.valor_avaliacao_max));
}

/**
 * Modalidades calculáveis (porta do makeRows do PRO).
 * op: { cond, regiao, municipio, preco, avaliacao, residencial, bloqueado, imovel, aoVivo, condicoesComerciais, hoje }
 * aoVivo = configuração recém-consultada (cache antigo não aplica condições comerciais, como no PRO).
 */
export function modalidades(cfg, c, op = {}) {
  const out = [];
  let cond = op.cond;
  const regiao = op.regiao ?? null, municipio = op.municipio ?? null;
  const preco = op.preco || 0, avaliacao = op.avaliacao ?? preco;
  const conhecida = ['novo', 'usado', 'em_construcao', 'na_planta'].includes(cond);
  if (cond === 'na_planta') cond = 'em_construcao';
  if (!cfg || !c.r || !c.n || c.idadeInvalida || op.bloqueado || op.residencial === false) return out;
  const budget = Math.max(0, c.r * c.ratio - c.debt - c.ins);
  const aoVivo = op.aoVivo !== false;

  function add(name, rate, nom, q, cap, sub, tag, max = 420, program = 'sfh', bank = null, condData = null) {
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return;
    for (const s of c.sistemas) {
      const quota = typeof q === 'function' ? q(s) : q;
      if (!Number.isFinite(quota) || quota <= 0 || quota > 1) continue;
      const n = Math.min(c.n, Math.floor(max));
      if (n < 1) continue;
      const j = taxaMensal(rate, nom), fac = fator(j, n, s);
      const credit = Math.min(cap * quota, capacidade(budget, j, n, s));
      out.push({ id: name + ' ' + s, name, s, j, n, q: quota, cap, sub, tag, rate, nom, max: Math.min(c.n, max), factor: fac, credit, program, bank, cond, region: regiao, municipio, condData,
        provisional: !conhecida || cond === 'em_construcao' || !aoVivo });
    }
  }

  for (const [chave, nome] of BANCOS) {
    const inst = cfg.mercado?.por_instituicao?.find((x) => x.chave === chave);
    const taxa = inst?.taxas_medias?.find((x) => x.tipo_taxa === 'mercado' && x.indexador === 'tr')?.taxa_aa;
    const aj = c.bancos[chave] || {};
    const cotaManual = clamp(finito(aj.cota) ? aj.cota : 80, 1, 100);
    add(nome, taxa, false, (s) => Math.min(cotaManual / 100, (cfg.sfh?.cota_maxima?.[s] ?? (s === 'SAC' ? 90 : 80)) / 100),
      cfg.sfh?.teto_avaliacao?.valor ?? 2250000, false, `Média BCB ${inst?.periodo_referencia || ''}; cota bancária hipotética; TR não incluída`.replace('  ', ' '),
      finito(aj.prazoMax) ? aj.prazoMax : 420, 'sfh', chave);
  }
  if (!conhecida || !regiao) return out;

  const m = cfg.mcmv, cm = cfg.mcmv_classe_media, pc = cfg.pro_cotista, r = c.r;
  const rk = ['N', 'NE'].includes(regiao) ? 'n_ne' : 's_se_co';
  const cot = c.cotista === 'sim' ? 'cotista' : 'nao_cotista';
  const impedido = c.imovelProprio === 'sim' || c.imovelLocal === 'sim' || c.financiamentoAtivo === 'sim';
  const f = m?.faixas?.find((x) => r >= x.renda.min && r <= x.renda.max);
  const t = f?.taxas_nominais_aa?.find((x) => r >= x.renda_min && r <= x.renda_max);
  if (f && t && !impedido) {
    const cap = f.faixa <= 2 ? (municipio?.limite_faixas_1_2 || (!op.imovel ? c.tetoManual : 0)) : f.teto_imovel.valor;
    if (cap) add('MCMV Faixa ' + f.faixa, t[cot][rk], true, (s) => m.cotas_financiamento[s] / 100, cap, f.faixa <= 2, 'Limite normativo; elegibilidade, cota bancária e disponibilidade a confirmar', m.prazo_maximo.meses, 'mcmv');
  }
  if (cm && r >= cm.renda.min && r <= cm.renda.max && !impedido) {
    const q = cond === 'usado' ? cm.cotas_financiamento.usado[regiao] : cm.cotas_financiamento[cond];
    if (q) add('MCMV Classe Média', cm.taxa_nominal_aa.taxa, true, (s) => q[s] / 100, cm.teto_imovel.valor, false, 'Cota normativa; disponibilidade e banco a confirmar', cm.prazo_maximo.meses, 'mcmv_classe_media');
  }
  if (pc && c.proCotista === 'sim' && c.cotista !== 'nao' && c.imovelLocal !== 'sim' && c.financiamentoAtivo !== 'sim' && (cond !== 'usado' || r <= pc.renda.usado.max)) {
    const q = pc.cotas_financiamento[cond];
    if (q) add('Pró-Cotista', pc.taxa_nominal_aa.taxa, true, (s) => q[s] / 100, pc.teto_imovel.valor, false, 'Teto normativo; elegibilidade informada; orçamento e banco a confirmar', 420, 'pro_cotista');
  }
  if (op.condicoesComerciais && aoVivo) {
    const hoje = hojeSP(op.hoje);
    for (const norm of [...out]) {
      const banks = norm.bank ? [norm.bank] : [...new Set((cfg.condicoes_comerciais || []).map((x) => x.banco))];
      for (const bank of banks) {
        const cc = condicoesVivas(cfg, c, { programa: norm.program, cond, regiao, sistema: norm.s, banco: bank, preco, avaliacao, hoje });
        for (const x of cc.filter((x) => Number.isFinite(x.taxa) && x.periodicidade_taxa === 'a.a.' && ['nominal', 'efetiva'].includes(x.tipo_taxa) && !x.taxa_a_partir_de)) {
          const limit = Math.min(norm.q, (x.cota_max_pct ?? 100) / 100);
          const cap = Math.min(norm.cap, x.valor_avaliacao_max ?? Infinity, x.valor_imovel_max ?? Infinity);
          if (preco && preco > cap) continue;
          const label = x.banco_nome + ' ' + (norm.program === 'sfh' ? 'SFH condição ' + x.id : norm.name + (cc.length > 1 ? ' condição ' + x.id : ''));
          add(label, x.taxa, x.tipo_taxa === 'nominal', (ss) => (ss === norm.s ? limit : NaN), cap, norm.sub, 'Condição ' + x.camada + ' até ' + x.validade + '; ' + (x.restricoes || []).join('; ') + '; confirmação do banco necessária', Math.min(norm.n, x.prazo_max_meses ?? 420), norm.program, bank, x);
        }
      }
    }
  }
  return out;
}

/** Cenário de compra de um preço (porta do scenario do PRO). */
export function cenario(row, c, preco, avaliacao = preco, permitirSub = true, permuta = 0, sub = 0) {
  const known = c.entradaConhecida || permuta > 0;
  const q = Math.min(row.q, known ? 1 : 1 - c.pct);
  const limit = Math.min(preco, avaliacao) * q;
  const eligible = row.program === 'pro_cotista' || row.program === 'sfh' ? avaliacao <= row.cap : preco <= row.cap;
  const f = eligible ? Math.min(row.credit, limit, preco) : 0;
  const subsidy = row.sub && permitirSub ? Math.min(sub, Math.max(0, preco - f)) : 0;
  const costs = preco * c.cost;
  const required = Math.max(0, preco - f - subsidy);
  const own = c.cash + c.fg + permuta;
  const gap = known ? Math.max(0, required + costs - own, costs - c.cash) : null;
  const needed = known ? Math.max(0, preco - Math.max(0, own - costs) - subsidy) : limit;
  const possible = eligible && known && c.cash >= costs && needed <= limit + 0.01 && needed <= row.credit + 0.01;
  const actual = known && possible ? needed : f;
  const first = actual ? actual * row.factor + c.ins : 0;
  return {
    eligible, f: actual, required: Math.max(0, preco - actual - subsidy), gap, needed, possible, first,
    total: totalPago(needed, row.j, row.n, row.s) + (needed ? c.ins * row.n : 0),
    income: Math.max(0, ((needed ? needed * row.factor + c.ins : 0) + c.debt) / c.ratio - c.r),
    quotaGap: Math.max(0, needed - limit), subsidy, costs, known, permuta,
  };
}

/** Potencial com recursos declarados (porta do powerAt). */
export function potencial(a, c, credito, sub = 0, extra = 0) {
  const recursos = c.cash + c.fg + extra + (a.sub ? sub : 0);
  return Math.max(0, Math.min(a.cap, credito + recursos, recursos / Math.max(1e-12, 1 - a.q + c.cost), (credito + recursos) / (1 + c.cost), c.cost > 0 ? c.cash / c.cost : Infinity));
}
/** Potencial com a entrada hipotética (porta do hypotheticalAt). */
export function potencialHipotetico(a, c, credito) {
  return Math.max(0, Math.min(a.cap, credito / Math.min(a.q, 1 - c.pct)));
}
/** Exemplo principal: valor, financiamento, entrada e parcela (porta do mainExample). */
export function exemplo(a, c, sub = 0) {
  const known = c.entradaConhecida;
  const v = known ? potencial(a, c, a.credit, sub) : potencialHipotetico(a, c, a.credit);
  const q = Math.min(a.q, 1 - c.pct);
  const recursos = c.cash + c.fg + (a.sub ? sub : 0);
  const f = known ? Math.min(a.credit, v * a.q, Math.max(0, v * (1 + c.cost) - recursos)) : Math.min(a.credit, v * q);
  return { known, v, f, e: Math.max(0, v - f), q: v ? f / v : q, pay: f ? f * a.factor + c.ins : 0 };
}

/** Resumo geral do PRO para uma condição (calc): linhas, melhor linha e potencial. */
export function diagnostico(cfg, c, op = {}) {
  const sub = subsidio(cfg, c, op.municipio);
  const rows = modalidades(cfg, c, op);
  for (const a of rows) {
    a.d = op.preco ? cenario(a, c, op.preco, op.avaliacao ?? op.preco, true, 0, sub) : null;
    a.hyp = potencialHipotetico(a, c, a.credit);
    a.power = potencial(a, c, a.credit, sub);
  }
  const best = [...rows].sort((a, b) => (c.entradaConhecida ? b.power - a.power : b.hyp - a.hyp) || b.credit - a.credit)[0] || null;
  return { rows, best, sub, exemplo: best ? exemplo(best, c, sub) : null };
}

/**
 * Estimativa para um imóvel do catálogo (porta do propertyEstimate + propertyInfo, sem DOM).
 * imovel: formato da api-imoveis ({ valores.venda, condicao, tipo, cidade, estado, condicoes_comerciais }) ou { preco, ... }.
 * CORREÇÃO: aceita_financiamento null fica "a confirmar" (não é tratado como aceito nem como recusado).
 */
export function estimarImovel(cfg, c, imovel, ctx = {}) {
  const preco = Number(imovel.preco ?? imovel.valores?.venda) || 0;
  const avaliacao = Number(imovel.avaliacao) || preco;
  const cond = imovel.condicao || 'desconhecido';
  const uf = String(imovel.estado || imovel.uf || '').trim().toUpperCase();
  const municipio = ctx.municipio && normalizar(ctx.municipio.nome) === normalizar(imovel.cidade) && (!uf || ctx.municipio.uf === uf) ? ctx.municipio : null;
  const regiao = municipio?.regiao || REGIAO_UF[uf] || null;
  const aceita = imovel.condicoes_comerciais?.aceita_financiamento ?? imovel.aceitaFinanciamento ?? null;
  const info = {
    cidade: imovel.cidade || '', uf, municipio, regiao, cond,
    permuta: imovel.permutaConfirmada ? c.permutaPendente : 0,
    residencial: !imovel.tipo || TIPOS_RESIDENCIAIS.includes(imovel.tipo),
    bloqueado: aceita === false, financiamentoAConfirmar: aceita !== true && aceita !== false, avaliacao,
  };
  const sub = subsidio(cfg, c, municipio);
  const candidatos = modalidades(cfg, c, { cond, regiao, municipio, preco, avaliacao, residencial: info.residencial, bloqueado: info.bloqueado, imovel: true, aoVivo: ctx.aoVivo, condicoesComerciais: ctx.condicoesComerciais, hoje: ctx.hoje });
  const todos = candidatos.map((a) => ({ a, x: cenario(a, c, preco, avaliacao, false, info.permuta, sub) })).filter((o) => o.x.eligible && (o.x.f > 0 || o.x.possible));
  const desejada = c.parcelaDesejada;
  todos.sort((u, v) => Number(v.x.possible) - Number(u.x.possible) || (desejada > 0 ? Number(v.x.first <= desejada + 0.01) - Number(u.x.first <= desejada + 0.01) : 0) || v.x.f - u.x.f || u.x.first - v.x.first);
  const z = todos[0];
  if (!z) return { preco, info, status: info.bloqueado ? 'Financiamento não aceito no anúncio' : info.residencial ? 'Sem cenário de crédito calculado' : 'Tipo de imóvel fora da simulação residencial' };
  const { a, x } = z;
  const acima = desejada > 0 && x.first > desejada + 0.01;
  const incerto = !['novo', 'usado'].includes(cond) || !regiao || ctx.aoVivo === false;
  let status = x.known ? (x.possible ? (incerto ? 'Possível, dados a confirmar' : acima ? 'Possível, acima da parcela desejada' : 'Compatível na simulação') : 'Possibilidade mediante ajuste na entrada ou renda') : 'Entrada a confirmar';
  if (!x.known && x.required > preco * c.pct + 0.01) status += '; entrada maior que a escolhida';
  if (info.permuta > 0) status += '; permuta confirmada pelo corretor';
  if (info.financiamentoAConfirmar) status += '; aceitação de financiamento a confirmar';
  return { preco, info, a, x, status, acima };
}

/**
 * Simulação pública (página do simulador e função "simulador"): mesmo motor do PRO com os padrões dele,
 * sem condições comerciais especiais, sem FGTS, subsídio, idade ou permuta presumidos.
 * Condição do imóvel desconhecida: calcula para novo e usado e mostra o MENOR potencial (conservador),
 * informando o maior como possibilidade em imóvel novo.
 */
export function simularPublico(cfg, entrada, municipio, ctx = {}) {
  const c = perfil({ renda: entrada.renda, entrada: entrada.entrada });
  const m = normalizarMunicipio(municipio);
  const regiao = m?.regiao || null;
  const porCond = ['usado', 'novo'].map((cond) => {
    const d = diagnostico(cfg, c, { cond, regiao, municipio: m, aoVivo: ctx.aoVivo, condicoesComerciais: false });
    return { cond, ...d, valor: d.best ? (c.entradaConhecida ? d.best.power : d.best.hyp) : 0 };
  });
  const [usado, novo] = porCond;
  const base = usado.valor <= novo.valor ? usado : novo;
  const ex = base.exemplo;
  const linha = base.best;
  const premissas = [];
  if (linha) premissas.push(`${linha.n} meses, ${linha.s}, ${linha.rate.toLocaleString('pt-BR')}% ao ano ${linha.nom ? 'nominal' : 'efetiva (média do Banco Central, não é oferta)'}`);
  premissas.push('Parcela limitada a 30% da renda, com reserva de R$ 150 por mês para seguros e tarifas');
  premissas.push(c.entradaConhecida ? (c.cash > 0 ? 'Entrada declarada por você' : 'Sem entrada disponível no momento') : 'Entrada de 20% como hipótese de planejamento');
  premissas.push('Idade, FGTS, subsídio, custos da compra, TR, seguros e aprovação do banco precisam ser confirmados');
  const limite = explicarLimite(base, c);
  return {
    motor_versao: MOTOR_VERSAO,
    config_versao: cfg?.versao_config || null,
    config_gerada_em: cfg?.gerado_em || null,
    entrada_conhecida: c.entradaConhecida,
    entrada_declarada: c.entradaConhecida ? c.cash : null,
    municipio: m,
    potencial: Math.floor(base.valor || 0),
    potencial_imovel_novo: novo.valor > base.valor + 1 ? Math.floor(novo.valor) : null,
    condicao_base: base.cond,
    modalidade: linha ? { nome: linha.name, programa: linha.program, sistema: linha.s, taxa_aa: linha.rate, nominal: linha.nom, prazo_meses: linha.n, cota: linha.q, credito_pela_renda: Math.floor(linha.credit) } : null,
    financiamento: ex ? Math.floor(ex.f) : 0,
    entrada: ex ? Math.max(0, Math.floor(base.valor || 0) - Math.floor(ex.f)) : 0, // potencial menos financiamento, sem resíduo de arredondamento
    parcela: ex ? Math.ceil(ex.pay) : 0,
    acima_sfh: (base.valor || 0) >= (cfg?.sfh?.teto_avaliacao?.valor ?? 2250000) - 1 || (c.cash > (cfg?.sfh?.teto_avaliacao?.valor ?? 2250000)),
    premissas,
    limite,
    _perfil: c,
  };
}

/**
 * O que limita a compra (explicação para a pessoa, versão 1.1.0):
 * - "entrada": com a entrada declarada, o banco não financia o suficiente para usar toda a renda (cota máxima, ex.: 80%);
 * - "renda": a parcela que cabe em 30% da renda limita o financiamento;
 * - "teto": o teto do programa (ex.: MCMV) limita o valor do imóvel.
 * potencial_pela_renda: imóvel máximo se a entrada não limitasse (melhor modalidade); entrada_para_potencial_renda: entrada para chegar nele.
 */
export function explicarLimite(base, c) {
  const rows = base?.rows || [];
  const linha = base?.best;
  if (!rows.length || !linha) return null;
  const porRenda = rows.map((a) => ({ a, P: Math.min(a.cap, a.credit / a.q) })).sort((x, y) => y.P - x.P || x.P * (1 - x.a.q) - y.P * (1 - y.a.q))[0];
  const v = base.valor || 0;
  let limitante = 'renda';
  if (v >= linha.cap - 1) limitante = 'teto';
  else if (c.entradaConhecida && c.cash / Math.max(1e-12, 1 - linha.q) < linha.credit + c.cash - 1) limitante = 'entrada';
  const qMax = Math.max(...rows.map((a) => a.q));
  return {
    limitante,
    potencial_pela_renda: Math.floor(porRenda.P),
    entrada_para_potencial_renda: Math.ceil(porRenda.P * (1 - porRenda.a.q)),
    modalidade_pela_renda: porRenda.a.name,
    cota_pela_renda: porRenda.a.q,
    potencial_pela_entrada: c.entradaConhecida ? Math.floor(c.cash / Math.max(1e-12, 1 - qMax)) : null,
    cota_maxima: qMax,
    parcela_maxima: Math.max(0, Math.floor(c.r * c.ratio - c.debt - c.ins)),
    programa: linha.program,
    teto: Number.isFinite(linha.cap) ? linha.cap : null,
  };
}

/**
 * Curadoria de 3 a 5 imóveis reais na faixa de 10% abaixo a 15% acima do potencial.
 * Até o potencial e com cenário possível: "potencial". Acima do potencial (ou sem cenário fechado): "negociar",
 * nunca chamado de compatível, com o valor a complementar. Estoque curto: completa até 3 com o que cabe logo abaixo ("folga").
 * Financiamento aceito no anúncio vem antes de "a confirmar"; depois, o mais perto do potencial.
 * Variedade (1.3.0): no máximo 2 imóveis do mesmo bairro, salvo quando faltaria para chegar a 3.
 */
export const FAIXA_CURADORIA = { abaixo: 0.10, acima: 0.15, minimo: 3, maximo: 5, maxAcima: 2, porBairro: 2 };
// Tipos agrupados para o filtro do resultado (casa ou apartamento)
export const GRUPO_TIPO = { casa: 'casa', 'casa-geminada': 'casa', sobrado: 'casa', apartamento: 'apartamento', cobertura: 'apartamento' };
export function faixaCuradoria(potencial, f = FAIXA_CURADORIA) {
  const P = Number(potencial) || 0;
  return { piso: Math.floor(P * (1 - f.abaixo)), teto: Math.floor(P * (1 + f.acima)) };
}

export function recomendar(cfg, resultado, imoveis, ctx = {}) {
  const c = resultado._perfil;
  const P = Number(resultado.potencial) || 0;
  if (!(P > 0)) return [];
  const F = { ...FAIXA_CURADORIA, ...(ctx.faixa || {}) };
  const { piso, teto } = faixaCuradoria(P, F);
  const vistos = new Set();
  const todos = [];
  for (const p of imoveis || []) {
    if (p.status && p.status !== 'disponivel') continue;
    if (p.finalidade && p.finalidade !== 'venda') continue;
    const cod = p.codigo || p.id;
    if (vistos.has(cod)) continue;
    vistos.add(cod);
    const z = estimarImovel(cfg, c, p, { municipio: resultado.municipio, aoVivo: ctx.aoVivo, condicoesComerciais: false });
    if (!z.a || !(z.preco > 0) || z.preco > teto) continue;
    const cabe = z.preco <= P && (z.x.known ? z.x.possible : z.x.required <= z.preco * c.pct + 0.01);
    todos.push({ p, z, cabe, dist: Math.abs(z.preco - P) });
  }
  const ordem = (u, v) => Number(u.z.info.financiamentoAConfirmar) - Number(v.z.info.financiamentoAConfirmar) || u.dist - v.dist;
  const naFaixa = todos.filter((o) => o.z.preco >= piso);
  const dentro = naFaixa.filter((o) => o.cabe).sort(ordem);
  const negociar = naFaixa.filter((o) => !o.cabe).sort(ordem);
  // Variedade: no máximo F.porBairro imóveis do mesmo bairro, salvo quando faltaria para chegar ao mínimo
  const escolha = [];
  const porBairro = {};
  const bairro = (o) => normalizar(o.p.bairro || '') || 'sem-bairro:' + (o.p.codigo || o.p.id); // sem bairro informado: não limita
  const cabeNoBairro = (o) => (porBairro[bairro(o)] || 0) < F.porBairro;
  const pegar = (o, extra) => { escolha.push(extra ? { ...o, ...extra } : o); porBairro[bairro(o)] = (porBairro[bairro(o)] || 0) + 1; };
  const vagasAcima = Math.min(F.maxAcima, negociar.filter(cabeNoBairro).length);
  for (const o of dentro) { if (escolha.length >= F.maximo - vagasAcima) break; if (cabeNoBairro(o)) pegar(o); }
  let acima = 0;
  for (const o of negociar) { if (acima >= F.maxAcima || escolha.length >= F.maximo) break; if (cabeNoBairro(o)) { pegar(o); acima++; } }
  for (const o of [...dentro, ...negociar]) { if (escolha.length >= F.maximo) break; if (!escolha.includes(o) && cabeNoBairro(o)) pegar(o); }
  if (escolha.length < F.minimo) {
    const abaixo = todos.filter((o) => o.cabe && o.z.preco < piso).sort((u, v) => v.z.preco - u.z.preco);
    for (const o of abaixo) { if (escolha.length >= F.minimo) break; if (cabeNoBairro(o)) pegar(o, { abaixo: true }); }
    for (const o of [...dentro, ...negociar]) { if (escolha.length >= F.minimo) break; if (!escolha.includes(o)) pegar(o); }
    for (const o of abaixo) { if (escolha.length >= F.minimo) break; if (!escolha.some((x) => x.p === o.p)) pegar(o, { abaixo: true }); }
  }
  const papel = (o) => (o.abaixo ? 'folga' : o.cabe ? 'potencial' : 'negociar');
  const peso = { potencial: 0, negociar: 1, folga: 2 };
  return escolha
    .map((o) => {
      const r = resumoImovel(o, papel(o));
      if (r.papel === 'negociar') r.complemento = r.complemento ?? Math.max(0, Math.ceil(r.preco - P));
      r.diferenca_potencial = Math.round(r.preco - P);
      return r;
    })
    .sort((u, v) => peso[u.papel] - peso[v.papel] || (u.papel === 'negociar' ? u.preco - v.preco : v.preco - u.preco));
}

export function resumoImovel({ p, z }, papel) {
  return {
    papel, codigo: p.codigo || p.id, titulo: p.titulo || '', bairro: p.bairro || '', cidade: p.cidade || '', tipo: p.tipo_nome || p.tipo || '',
    url: p.url || '', foto: p.imagem_principal?.url_leve || p.imagem_principal?.url || '', preco: z.preco,
    entrada: Math.max(0, Math.round(z.preco - Math.floor(z.x.f) - (z.x.subsidy || 0))), parcela: Math.ceil(z.x.first), financiamento: Math.floor(z.x.f), complemento: z.x.gap == null ? null : Math.ceil(z.x.gap),
    modalidade: z.a.name, sistema: z.a.s, status: z.status, financiamento_a_confirmar: z.info.financiamentoAConfirmar, condicao: z.info.cond,
  };
}

/** Cenário do imóvel de origem (anúncio ou página do imóvel), mesmo quando não cabe: mostra o valor a complementar sem chamar de compatível. */
export function cenarioDoImovel(cfg, resultado, imovel, ctx = {}) {
  const z = estimarImovel(cfg, resultado._perfil, imovel, { municipio: resultado.municipio, aoVivo: ctx.aoVivo, condicoesComerciais: false });
  if (!z.a) return { codigo: imovel.codigo, titulo: imovel.titulo || '', preco: z.preco, status: z.status, calculado: false, url: imovel.url || '', foto: imovel.imagem_principal?.url_leve || '' };
  return { ...resumoImovel({ p: imovel, z }, 'origem'), compativel: z.x.known ? z.x.possible : z.x.required <= z.preco * resultado._perfil.pct + 0.01, calculado: true };
}
