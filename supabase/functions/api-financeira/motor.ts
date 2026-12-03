// Motor de regras do Crédito Expresso PRO (funções puras, sem acesso a banco).
// Separa limite normativo, limite comercial, capacidade de pagamento, limite de avaliação, elegibilidade e disponibilidade.
// Aplica o limite mais restritivo entre os comprovadamente aplicáveis. O que não se sabe fica null.

export type Condicao = "novo" | "usado" | "em_construcao" | "na_planta" | "pronto_para_morar" | "desconhecido";
export type Sistema = "SAC" | "PRICE";
export type Tri = "sim" | "nao" | "desconhecido";

export interface Entrada {
  programa: "mcmv" | "mcmv_classe_media" | "pro_cotista" | "mcmv_rural" | "sfh";
  renda: number | null;           // mensal bruta familiar
  renda_anual: number | null;     // só para o MCMV Rural
  valor_imovel: number | null;    // valor de compra e venda
  valor_avaliacao: number | null; // laudo do banco (quando houver)
  ibge: number | null;
  regiao: "N" | "NE" | "CO" | "SE" | "S" | null;
  condicao_imovel: Condicao;
  sistema: Sistema | null;
  cotista: Tri;
  banco: string | null;
  parcela_max: number | null;
  comprometimento_pct: number | null;
  prazo_meses: number | null;
}

export interface Regra { programa: string; chave: string; valor: any; ato_normativo: string | null; url_oficial: string; fonte_id: string; versao: number }
export interface Municipio { ibge: number; municipio: string; uf: string; sg_regiao: string; limite_faixas_1_2: number; versao: string; vigencia_inicio: string; fonte_url: string }
export interface CondicaoBanco {
  id: number; camada: string; banco: string; banco_nome: string; programa: string | null; modalidade: string; condicao_imovel: string; sistema: string;
  taxa: number | null; taxa_max: number | null; tipo_taxa: string | null; taxa_a_partir_de: boolean; cota_max_pct: number | null; base_cota: string | null;
  prazo_max_meses: number | null; renda_min: number | null; renda_max: number | null; valor_imovel_max: number | null; valor_avaliacao_max: number | null;
  regioes: string[] | null; restricoes: string[] | null; url_fonte: string; data_referencia: string | null; data_consulta: string; validade: string | null; status: string;
}

export interface Limite {
  tipo: "normativo" | "comercial" | "capacidade_pagamento" | "avaliacao";
  nome: string;
  financiamento_max: number | null;
  percentual: number | null;
  base: string | null;
  base_valor: number | null;
  aplicavel: boolean | null; // true = comprovadamente aplicável; null = depende de dado desconhecido; false = não se aplica
  motivo: string | null;
  fonte: { ato: string | null; url: string | null; banco?: string; camada?: string; validade?: string | null; id?: number };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// Imóvel na planta segue a regra de imóvel em construção. "Pronto para morar" NÃO significa novo: pode ser usado.
export function condicaoNormativa(c: Condicao): "novo" | "usado" | "em_construcao" | null {
  if (c === "novo") return "novo";
  if (c === "usado") return "usado";
  if (c === "em_construcao" || c === "na_planta") return "em_construcao";
  return null;
}

// Valor máximo financiável pela parcela (sem seguros, tarifas e TR). Taxa nominal anual convertida em mensal por /12.
export function capacidade(parcela: number, taxaNominalAA: number, meses: number, sistema: Sistema) {
  const i = taxaNominalAA / 100 / 12;
  if (sistema === "PRICE") return i === 0 ? parcela * meses : parcela * (1 - Math.pow(1 + i, -meses)) / i;
  return parcela / (1 / meses + i); // SAC: limitado pela primeira parcela, a maior
}

export function avaliar(e: Entrada, regras: Record<string, Regra>, municipio: Municipio | null, condicoes: CondicaoBanco[], hoje: string) {
  const R = (k: string) => regras[`${e.programa}.${k}`] ?? null;
  const G = (p: string, k: string) => regras[`${p}.${k}`] ?? null;
  const motivosInelegivel: string[] = [];
  const indeterminados: string[] = [];
  const verificarNoBanco: string[] = [];
  const avisos: string[] = [];
  const limites: Limite[] = [];
  const regiao = (municipio?.sg_regiao as Entrada["regiao"]) ?? e.regiao;
  const cond = condicaoNormativa(e.condicao_imovel);
  if (e.condicao_imovel === "pronto_para_morar") avisos.push("\"Pronto para morar\" não indica se o imóvel é novo ou usado. As cotas que dependem disso ficaram em aberto; informe novo ou usado.");
  if (e.condicao_imovel === "na_planta") avisos.push("Imóvel na planta tratado como em construção para os limites normativos.");
  if (municipio && e.regiao && municipio.sg_regiao !== e.regiao) avisos.push(`A região informada (${e.regiao}) diverge da região do município (${municipio.sg_regiao}); prevalece a do município.`);
  const sistemas: Sistema[] = e.sistema ? [e.sistema] : ["SAC", "PRICE"];
  if (!e.sistema) avisos.push("Sistema de amortização não informado: limites calculados para SAC e PRICE, sem escolher um.");

  // Bases de cálculo
  const venda = e.valor_imovel, aval = e.valor_avaliacao;
  const baseValor = (base: string | null): number | null => {
    if (base === "valor_venda") return venda;
    if (base === "valor_avaliacao") return aval ?? null;
    if (base === "menor_entre_venda_e_avaliacao") return venda !== null && aval !== null ? Math.min(venda, aval) : null;
    return null;
  };
  // Quando o laudo não foi informado, a base "avaliação" usa o valor de compra como referência, marcando o fato
  const baseOuVenda = (base: string | null) => {
    const v = baseValor(base);
    if (v !== null) return { v, estimado: false };
    if ((base === "valor_avaliacao" || base === "menor_entre_venda_e_avaliacao") && venda !== null) return { v: venda, estimado: true };
    return { v: null, estimado: false };
  };
  const limitePct = (tipo: Limite["tipo"], nome: string, pct: number | null, base: string | null, regra: Regra | null, aplicavel: boolean | null, motivo: string | null): Limite => {
    const b = baseOuVenda(base);
    const lim: Limite = {
      tipo, nome, percentual: pct, base, base_valor: b.v,
      financiamento_max: pct !== null && b.v !== null ? r2(b.v * pct / 100) : null,
      aplicavel, motivo: b.estimado ? [motivo, "Valor de avaliação não informado: usado o valor de compra como referência."].filter(Boolean).join(" ") : motivo,
      fonte: { ato: regra?.ato_normativo ?? null, url: regra?.url_oficial ?? null },
    };
    return lim;
  };

  // Faixas do MCMV urbano (renda mensal)
  const faixaUrbana = (renda: number) => {
    for (const n of [1, 2, 3]) {
      const v = G("mcmv", `renda_faixa_${n}`)?.valor;
      if (v && renda <= Number(v.max)) return n;
    }
    return null;
  };

  let taxa: any = null;
  let prazoMax: number | null = null;
  let faixa: number | string | null = null;
  let tetoImovel: { valor: number | null; origem: string; aplicavel: boolean | null } | null = null;

  // ---------- por programa ----------
  if (e.programa === "mcmv_rural") {
    const rr = R("renda_anual_faixas");
    if (e.renda_anual === null) indeterminados.push("Renda bruta familiar ANUAL não informada.");
    else if (rr) {
      const v = rr.valor;
      faixa = e.renda_anual <= v.faixa_1.max ? "rural_1" : e.renda_anual <= v.faixa_2.max ? "rural_2" : e.renda_anual <= v.faixa_3.max ? "rural_3" : null;
      if (!faixa) motivosInelegivel.push(`Renda anual de ${fmt(e.renda_anual)} acima do limite da Faixa 3 Rural (${fmt(v.faixa_3.max)}).`);
    }
    avisos.push("MCMV Rural usa renda ANUAL e não se mistura com as faixas urbanas de renda mensal. Cotas, tetos e taxas do Rural não estão cadastrados; só o enquadramento é avaliado.");
  }

  if (e.programa === "mcmv") {
    if (e.renda === null) indeterminados.push("Renda mensal não informada.");
    else {
      faixa = faixaUrbana(e.renda);
      if (!faixa) motivosInelegivel.push(`Renda de ${fmt(e.renda)} acima do limite da Faixa 3 (${fmt(Number(G("mcmv", "renda_faixa_3")?.valor?.max))}). Avalie o MCMV Classe Média.`);
    }
    if (faixa === 1 || faixa === 2) {
      if (municipio) tetoImovel = { valor: Number(municipio.limite_faixas_1_2), origem: `Limite do município ${municipio.municipio}/${municipio.uf} na tabela da Caixa (versão ${municipio.versao})`, aplicavel: true };
      else { tetoImovel = { valor: null, origem: "Limite municipal: informe o código IBGE", aplicavel: null }; indeterminados.push("Município (código IBGE) não informado: o teto das Faixas 1 e 2 depende dele."); }
    } else if (faixa === 3) {
      tetoImovel = { valor: Number(G("mcmv", "teto_imovel_faixa_3")?.valor?.valor), origem: "Teto nacional da Faixa 3", aplicavel: true };
    }
    if (tetoImovel?.valor && venda !== null && venda > tetoImovel.valor) {
      const opc = G("mcmv", "teto_opcional_renda_ate_5000")?.valor;
      if ((faixa === 1 || faixa === 2) && opc && venda <= Number(opc.valor)) avisos.push(`Imóvel acima do limite municipal (${fmt(tetoImovel.valor)}). Pelo item 2.3.1.2 do Manual, a família pode optar pelo limite de ${fmt(Number(opc.valor))}, com a taxa do item 8.2.1.3 e sem descontos.`);
      motivosInelegivel.push(`Valor do imóvel (${fmt(venda)}) acima do teto aplicável (${fmt(tetoImovel.valor)}).`);
    }
    if (typeof faixa === "number") {
      const linhas = G("mcmv", "taxas_nominais")?.valor?.linhas ?? [];
      const linha = linhas.find((l: any) => e.renda! >= Number(l.renda_min) && e.renda! <= Number(l.renda_max));
      const col = regiao ? (["N", "NE"].includes(regiao) ? "n_ne" : "s_se_co") : null;
      const pick = (t: any) => (col ? t?.[col] ?? null : null);
      taxa = linha ? {
        natureza: "normativa", unidade: "% a.a. nominal",
        cotista: pick(linha.cotista), nao_cotista: pick(linha.nao_cotista),
        aplicada: e.cotista === "sim" ? pick(linha.cotista) : e.cotista === "nao" ? pick(linha.nao_cotista) : null,
        por_regiao: col ? undefined : { cotista: linha.cotista, nao_cotista: linha.nao_cotista },
        fonte: G("mcmv", "taxas_nominais")?.url_oficial,
      } : null;
      if (!col) indeterminados.push("Região não informada: a taxa depende da região (N/NE ou S/SE/CO).");
      if (e.cotista === "desconhecido") indeterminados.push("Não se sabe se é cotista do FGTS: a taxa de cotista é menor.");
    }
    prazoMax = Number(G("mcmv", "prazo_maximo")?.valor?.meses) || null;
    const cota = R("cotas_financiamento");
    if (cota) for (const s of sistemas) limites.push(limitePct("normativo", `Cota MCMV Faixas 1 a 3 (${s})`, Number(cota.valor[s]), cota.valor.base, cota, true, "Contrapartida mínima de 20%, ou 10% com SAC. O subsídio, quando houver, reduz a parte financiada."));
    const sub = G("mcmv", "subsidio_maximo")?.valor;
    if (sub && e.renda !== null && e.renda <= Number(sub.renda_max)) avisos.push(`Pode haver desconto do FGTS (até ${fmt(Number(regiao === "N" ? sub.norte : sub.demais_regioes))} conforme a região). O valor depende da fórmula do agente operador e não é calculado aqui.`);
  }

  if (e.programa === "mcmv_classe_media") {
    const rf = R("renda_faixa_4")?.valor;
    if (e.renda === null) indeterminados.push("Renda mensal não informada.");
    else if (rf) {
      if (e.renda > Number(rf.max)) motivosInelegivel.push(`Renda de ${fmt(e.renda)} acima do limite do MCMV Classe Média (${fmt(Number(rf.max))}).`);
      else if (e.renda < Number(rf.min)) motivosInelegivel.push(`Renda de ${fmt(e.renda)} enquadra nas Faixas 1 a 3 do MCMV (até ${fmt(Number(rf.min) - 0.01)}), com taxas menores. Avalie o programa "mcmv".`);
      else faixa = 4;
    }
    const teto = Number(R("teto_imovel")?.valor?.valor);
    tetoImovel = { valor: teto, origem: "Teto nacional do MCMV Classe Média", aplicavel: true };
    if (venda !== null && venda > teto) motivosInelegivel.push(`Valor do imóvel (${fmt(venda)}) acima do teto do MCMV Classe Média (${fmt(teto)}).`);
    taxa = { natureza: "normativa", unidade: "% a.a. nominal", aplicada: Number(R("taxa_nominal")?.valor?.taxa), fonte: R("taxa_nominal")?.url_oficial, observacao: "Teto normativo. A fonte oficial não informa taxa efetiva nem CET." };
    prazoMax = Number(R("prazo_maximo")?.valor?.meses) || null;
    const cota = R("cotas_financiamento");
    if (cota) {
      if (cond === null) {
        indeterminados.push("Condição do imóvel (novo ou usado) desconhecida: a cota pode ser 60% (usado no Sul e Sudeste) ou 80%/90%.");
        for (const s of sistemas) {
          const cen = [cota.valor.novo?.[s], ...(regiao ? [cota.valor.usado?.[regiao]?.[s]] : Object.values(cota.valor.usado ?? {}).map((u: any) => u[s]))].filter((x) => x !== undefined).map(Number);
          const menor = Math.min(...cen);
          limites.push(limitePct("normativo", `Cota MCMV Classe Média (${s}), condição do imóvel desconhecida`, null, null, cota, null, `Entre ${menor}% e ${Math.max(...cen)}% conforme o imóvel seja usado ou novo.`));
        }
      } else if (cond === "usado") {
        if (!regiao) { indeterminados.push("Região não informada: a cota do usado é 60% no Sul e Sudeste e 80%/90% nas demais."); for (const s of sistemas) limites.push(limitePct("normativo", `Cota MCMV Classe Média usado (${s}), região desconhecida`, null, null, cota, null, "60% no Sul e Sudeste; 80% PRICE ou 90% SAC nas demais regiões.")); }
        else for (const s of sistemas) { const c = cota.valor.usado[regiao]; limites.push(limitePct("normativo", `Cota MCMV Classe Média usado na região ${regiao} (${s})`, Number(c[s]), c.base, cota, true, ["S", "SE"].includes(regiao) ? "Imóvel usado no Sul e Sudeste: até 60% do valor de venda." : null)); }
      } else {
        const c = cota.valor[cond] ?? cota.valor.novo;
        for (const s of sistemas) limites.push(limitePct("normativo", `Cota MCMV Classe Média ${cond === "novo" ? "novo" : "em construção"} (${s})`, Number(c[s]), c.base, cota, true, null));
      }
    }
    avisos.push("Orçamento do MCMV Classe Média é limitado; a disponibilidade no banco não é verificável por dados públicos.");
  }

  if (e.programa === "pro_cotista") {
    const elig = R("elegibilidade")?.valor;
    if (e.cotista === "nao") motivosInelegivel.push("O Pró-Cotista exige ao menos 3 anos de trabalho sob o regime do FGTS.");
    else if (e.cotista === "desconhecido") indeterminados.push("Não se sabe se o proponente é cotista com 3 anos de FGTS (conta ativa, ou inativa com saldo de 10% da avaliação).");
    if (elig) verificarNoBanco.push("Não ter financiamento ativo no SFH em todo o Brasil.", "Não ser proprietário, promitente comprador ou arrendatário de imóvel residencial no município onde mora ou trabalha.");
    const rd = R("renda")?.valor;
    if (cond === "usado") {
      if (e.renda === null) indeterminados.push("Renda não informada: para imóvel usado o limite é R$ 12.000.");
      else if (rd?.usado?.max && e.renda > Number(rd.usado.max)) motivosInelegivel.push(`Renda de ${fmt(e.renda)} acima do limite de ${fmt(Number(rd.usado.max))} para imóvel usado no Pró-Cotista.`);
    } else if (cond === null && e.renda !== null && rd?.usado?.max && e.renda > Number(rd.usado.max)) {
      indeterminados.push(`Renda acima de ${fmt(Number(rd.usado.max))}: elegível só se o imóvel for novo ou em construção.`);
    }
    const teto = Number(R("teto_imovel")?.valor?.valor);
    const refAval = aval ?? venda;
    tetoImovel = { valor: teto, origem: "Limite do valor de avaliação (SFH)", aplicavel: true };
    if (refAval !== null && refAval > teto) motivosInelegivel.push(`Valor de ${aval !== null ? "avaliação" : "compra"} (${fmt(refAval)}) acima do limite de ${fmt(teto)}.`);
    taxa = { natureza: "normativa", unidade: "% a.a. nominal", aplicada: Number(R("taxa_nominal")?.valor?.taxa), composicao: R("composicao_taxa")?.valor ?? null, fonte: R("composicao_taxa")?.url_oficial ?? R("taxa_nominal")?.url_oficial, observacao: "Teto normativo. O banco pode anunciar taxa efetiva (ex.: 9% a.a. efetiva no BB)." };
    const cota = R("cotas_financiamento");
    if (cota) {
      if (cond === null) {
        indeterminados.push("Condição do imóvel desconhecida: a cota é 50% para usado e 80%/90% para novo.");
        for (const s of sistemas) limites.push(limitePct("normativo", `Cota Pró-Cotista (${s}), condição do imóvel desconhecida`, null, null, cota, null, `Entre ${cota.valor.usado[s]}% (usado) e ${cota.valor.novo[s]}% (novo).`));
      } else {
        const c = cota.valor[cond];
        for (const s of sistemas) limites.push(limitePct("normativo", `Cota Pró-Cotista ${cond === "usado" ? "usado" : cond === "novo" ? "novo" : "em construção"} (${s})`, Number(c[s]), c.base, cota, true, null));
      }
    }
    avisos.push("Recursos do Pró-Cotista são distribuídos por região e podem acabar; a disponibilidade no banco não é verificável por dados públicos.");
  }

  if (e.programa === "sfh") {
    const teto = Number(G("sfh", "teto_avaliacao")?.valor?.valor);
    const refAval = aval ?? venda;
    tetoImovel = { valor: teto, origem: "Valor máximo de avaliação no SFH", aplicavel: true };
    if (refAval !== null && refAval > teto) motivosInelegivel.push(`Avaliação acima de ${fmt(teto)}: a operação seria SFI, fora do SFH.`);
  }

  // Limite geral do SFH (CMN) vale para todos os programas habitacionais com recursos do FGTS/SFH, exceto o Rural (não cadastrado)
  if (e.programa !== "mcmv_rural") {
    const cm = G("sfh", "cota_maxima");
    if (cm) for (const s of sistemas) limites.push(limitePct("normativo", `Cota máxima do SFH, Res. CMN 4.676 (${s})`, Number(cm.valor[s]), cm.valor.base, cm, true, null));
  }

  // Limite de avaliação: o financiamento nunca passa do valor de avaliação nem do de compra
  if (venda !== null || aval !== null) {
    const ref = [venda, aval].filter((x): x is number => x !== null);
    limites.push({ tipo: "avaliacao", nome: "Valor do imóvel (menor entre compra e avaliação)", financiamento_max: Math.min(...ref), percentual: 100, base: aval !== null && venda !== null ? "menor_entre_venda_e_avaliacao" : venda !== null ? "valor_venda" : "valor_avaliacao", base_valor: Math.min(...ref), aplicavel: true, motivo: null, fonte: { ato: null, url: null } });
  }

  // Condições comerciais (camadas 3 e 4): só são "aplicáveis" quando o banco foi informado
  const condicaoBate = (c: CondicaoBanco) => {
    if (c.programa && c.programa !== e.programa) return false;
    if (c.condicao_imovel !== "qualquer") {
      if (cond === null) return null;
      const cc = c.condicao_imovel === "na_planta" ? "em_construcao" : c.condicao_imovel;
      if (cc !== cond) return false;
    }
    if (c.regioes?.length && regiao && !c.regioes.includes(regiao)) return false;
    if (c.regioes?.length && !regiao) return null;
    return true;
  };
  const comerciais: any[] = [];
  for (const c of condicoes) {
    if (c.status !== "validada" || (c.validade && c.validade < hoje)) continue;
    const bate = condicaoBate(c);
    if (bate === false) continue;
    const doBanco = e.banco ? c.banco === e.banco : null;
    if (doBanco === false) continue;
    const motivos: string[] = [];
    const aplic: boolean | null = bate === null ? null : doBanco;
    if (c.renda_max !== null && e.renda !== null && e.renda > Number(c.renda_max)) motivos.push(`Renda acima do limite de ${fmt(Number(c.renda_max))} praticado pelo banco.`);
    if (c.renda_min !== null && e.renda !== null && e.renda < Number(c.renda_min)) motivos.push(`Renda abaixo do mínimo de ${fmt(Number(c.renda_min))} praticado pelo banco.`);
    if (c.valor_imovel_max !== null && venda !== null && venda > Number(c.valor_imovel_max)) motivos.push(`Imóvel acima de ${fmt(Number(c.valor_imovel_max))} aceito pelo banco.`);
    const notaBase = c.base_cota === "nao_informado" ? "O banco não informa a base da cota; considerado o valor de avaliação." : null;
    if (c.valor_avaliacao_max !== null && (aval ?? venda) !== null && (aval ?? venda)! > Number(c.valor_avaliacao_max)) motivos.push(`Avaliação acima de ${fmt(Number(c.valor_avaliacao_max))} aceita pelo banco.`);
    const sists = c.sistema === "qualquer" ? sistemas : sistemas.filter((s) => s === c.sistema);
    for (const s of sists) {
      const lim = limitePct("comercial", `${c.banco_nome}: ${c.modalidade} ${c.condicao_imovel !== "qualquer" ? c.condicao_imovel : ""} (${s})`.replace(/\s+/g, " "), c.cota_max_pct !== null ? Number(c.cota_max_pct) : null, c.base_cota === "nao_informado" ? "valor_avaliacao" : c.base_cota, null, aplic, [bate === null ? "Depende da condição do imóvel ou da região." : null, doBanco === null ? "Banco não informado: condição listada para comparação, não aplicada." : null, notaBase, ...motivos].filter(Boolean).join(" ") || null);
      lim.fonte = { ato: null, url: c.url_fonte, banco: c.banco, camada: c.camada, validade: c.validade, id: c.id };
      limites.push(lim);
    }
    comerciais.push({
      id: c.id, camada: c.camada, banco: c.banco, banco_nome: c.banco_nome, condicao_imovel: c.condicao_imovel, sistema: c.sistema,
      taxa: c.taxa !== null ? Number(c.taxa) : null, taxa_max: c.taxa_max !== null ? Number(c.taxa_max) : null, tipo_taxa: c.tipo_taxa, periodicidade: "a.a.",
      taxa_a_partir_de: c.taxa_a_partir_de, prazo_max_meses: c.prazo_max_meses, restricoes: c.restricoes ?? [], validade: c.validade, data_consulta: c.data_consulta, url_fonte: c.url_fonte,
      impedimentos: motivos, aviso: c.taxa_a_partir_de ? "Taxa anunciada \"a partir de\": piso de vitrine, não é oferta garantida." : "Condição anunciada pelo banco, sujeita a análise de crédito; não é oferta garantida.",
    });
  }
  if (e.banco && !comerciais.length) avisos.push(`Nenhuma condição comercial validada e vigente cadastrada para "${e.banco}" neste programa.`);
  const impedimentoBanco = e.banco ? comerciais.flatMap((c) => c.impedimentos) : [];

  // Capacidade de pagamento (só com parcela máxima ou comprometimento informado)
  let parcela = e.parcela_max;
  if (parcela === null && e.comprometimento_pct !== null && e.renda !== null) parcela = r2(e.renda * e.comprometimento_pct / 100);
  const prazo = e.prazo_meses !== null ? Math.min(e.prazo_meses, prazoMax ?? e.prazo_meses) : prazoMax;
  if (e.prazo_meses !== null && prazoMax !== null && e.prazo_meses > prazoMax) avisos.push(`Prazo pedido (${e.prazo_meses} meses) acima do máximo do programa (${prazoMax}); usado ${prazoMax}.`);
  const taxaCalc = typeof taxa?.aplicada === "number" ? taxa.aplicada : null;
  if (parcela !== null) {
    for (const s of sistemas) {
      const ok = taxaCalc !== null && prazo !== null;
      limites.push({
        tipo: "capacidade_pagamento", nome: `Capacidade de pagamento (${s})`, percentual: null, base: "parcela_max", base_valor: parcela,
        financiamento_max: ok ? r2(capacidade(parcela, taxaCalc!, prazo!, s)) : null, aplicavel: ok ? true : null,
        motivo: ok ? `Parcela de ${fmt(parcela)} a ${taxaCalc}% a.a. nominal em ${prazo} meses, sem seguros, tarifas e TR.` : "Faltam taxa ou prazo aplicáveis para calcular.",
        fonte: { ato: null, url: null },
      });
    }
  } else avisos.push("Capacidade de pagamento não calculada: informe parcela_max ou comprometimento_pct (o percentual aceito depende do banco).");

  // ---------- consolidação ----------
  const bloqueado = motivosInelegivel.length > 0;
  const porSistema = sistemas.map((s) => {
    const aplicaveis = limites.filter((l) => l.aplicavel === true && l.financiamento_max !== null && (!/\((SAC|PRICE)\)/.test(l.nome) || l.nome.includes(`(${s})`)));
    const pendentes = limites.filter((l) => l.aplicavel === null && (!/\((SAC|PRICE)\)/.test(l.nome) || l.nome.includes(`(${s})`)));
    const menor = aplicaveis.sort((a, b) => a.financiamento_max! - b.financiamento_max!)[0] ?? null;
    return {
      sistema: s,
      // Inelegível: não há valor financiável; o limite calculado fica só como referência
      financiamento_max: bloqueado ? null : menor?.financiamento_max ?? null,
      limite_calculado_se_elegivel: bloqueado ? menor?.financiamento_max ?? null : undefined,
      limite_determinante: menor ? { tipo: menor.tipo, nome: menor.nome } : null,
      definitivo: !bloqueado && menor !== null && pendentes.length === 0,
      limites_em_aberto: pendentes.map((l) => l.nome),
      entrada_minima: !bloqueado && menor && venda !== null ? r2(Math.max(venda - menor.financiamento_max!, 0)) : null,
    };
  });

  const elegibilidade = motivosInelegivel.length ? "inelegivel" : indeterminados.length ? "indeterminado" : impedimentoBanco.length ? "inelegivel_no_banco" : "elegivel_sujeito_a_analise";
  return {
    entrada: { ...e, regiao_usada: regiao, condicao_normativa: cond },
    programa: e.programa,
    faixa,
    municipio: municipio ? { ibge: municipio.ibge, nome: municipio.municipio, uf: municipio.uf, regiao: municipio.sg_regiao, limite_faixas_1_2: Number(municipio.limite_faixas_1_2), tabela_versao: municipio.versao, vigencia: municipio.vigencia_inicio, fonte: municipio.fonte_url } : null,
    elegibilidade: { status: elegibilidade, motivos: motivosInelegivel, em_aberto: indeterminados, impedimentos_no_banco: impedimentoBanco, verificar_no_banco: verificarNoBanco },
    teto_imovel: tetoImovel,
    taxa_normativa: taxa,
    prazo_max_meses: prazoMax,
    limites,
    resultado: porSistema,
    condicoes_comerciais: comerciais,
    disponibilidade: { status: "nao_verificavel", motivo: "Saldo orçamentário dos programas e apetite do banco não são publicados em tempo real." },
    avisos,
  };
}
