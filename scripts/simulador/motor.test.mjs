// Testes do motor do simulador. Uso: node --test scripts/simulador/motor.test.mjs [config.json]
// Sem argumento, usa a configuração ao vivo da api-financeira.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../../supabase/functions/_shared/simulador-motor.js';

const arq = process.env.SIM_CFG;
const cfg = arq ? JSON.parse(readFileSync(arq, 'utf8'))
  : (await (await fetch('https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira/v1/configuracao')).json()).dados;
const MUN_API = { ibge: 4208906, municipio: 'Jaraguá do Sul', uf: 'SC', sigla_regiao: 'S', limites: { faixas_1_2: { valor: 225000 } } };

test('fórmulas: PRICE, SAC, taxa zero e conversão efetiva', () => {
  assert.ok(Math.abs(M.fator(0.01, 12, 'PRICE') - 0.01 / (1 - 1.01 ** -12)) < 1e-12);
  assert.equal(M.fator(0.01, 100, 'SAC'), 1 / 100 + 0.01);
  assert.equal(M.fator(0, 120, 'PRICE'), 1 / 120);
  assert.ok(Math.abs(M.taxaMensal(12, false) - (1.12 ** (1 / 12) - 1)) < 1e-12);
  assert.equal(M.taxaMensal(12, true), 0.01);
});

test('município no formato de /v1/municipios é reconhecido (correção do PRO e da prévia)', () => {
  const m = M.normalizarMunicipio(MUN_API);
  assert.deepEqual(m, { ibge: 4208906, nome: 'Jaraguá do Sul', uf: 'SC', regiao: 'S', limite_faixas_1_2: 225000 });
  assert.equal(M.normalizarMunicipio({ nome: 'X', uf: 'SC', regiao: 'S', limite_faixas_1_2: 1 }).regiao, 'S');
  assert.equal(M.normalizarMunicipio(null), null);
});

test('entrada vazia é diferente de entrada zero', () => {
  const vazio = M.simularPublico(cfg, { renda: 8000, entrada: null }, MUN_API);
  const zero = M.simularPublico(cfg, { renda: 8000, entrada: 0 }, MUN_API);
  assert.equal(vazio.entrada_conhecida, false);
  assert.equal(zero.entrada_conhecida, true);
  assert.ok(vazio.potencial > 0);
  assert.equal(zero.potencial, 0); // sem recursos, não há compra financiada possível: a página explica os caminhos
});

test('MCMV Faixas 1 e 2 usam o teto municipal de R$ 225.000 em Jaraguá do Sul', () => {
  const r = M.simularPublico(cfg, { renda: 3000, entrada: null }, MUN_API);
  assert.ok(r.potencial <= 225000 && r.potencial > 0, String(r.potencial));
  assert.match(r.modalidade.nome, /MCMV Faixa 1/);
  const sem = M.simularPublico(cfg, { renda: 3000, entrada: null }, null);
  assert.ok(!/MCMV/.test(sem.modalidade?.nome || ''), 'sem município não aplica MCMV');
});

test('renda alta: 50 mil e 150 mil não passam do teto do SFH; 150 mil sinaliza SFI', () => {
  for (const renda of [50000, 150000]) {
    const r = M.simularPublico(cfg, { renda, entrada: null }, MUN_API);
    assert.ok(r.potencial <= 2250000, String(r.potencial));
    if (renda === 150000) assert.equal(r.acima_sfh, true);
  }
});

test('Classe Média: usado no Sul usa cota de 60% e o resultado público fica com o menor potencial', () => {
  const r = M.simularPublico(cfg, { renda: 11000, entrada: 100000 }, MUN_API);
  assert.ok(r.potencial > 0);
  if (r.potencial_imovel_novo) assert.ok(r.potencial_imovel_novo > r.potencial);
  const c = M.perfil({ renda: 11000, entrada: 100000 });
  const usado = M.modalidades(cfg, c, { cond: 'usado', regiao: 'S', municipio: M.normalizarMunicipio(MUN_API) }).find((a) => a.program === 'mcmv_classe_media');
  assert.equal(usado.q, 0.6);
});

test('idade: prazo limitado por 80 anos e 6 meses; idade inválida não calcula', () => {
  assert.equal(M.perfil({ renda: 5000, idade: 60 }).n, Math.floor(20.5 * 12));
  const c = M.perfil({ renda: 5000, idade: 15 });
  assert.equal(M.modalidades(cfg, c, { cond: 'novo', regiao: 'S' }).length, 0);
});

test('FGTS e subsídio nunca são presumidos', () => {
  const c = M.perfil({ renda: 4000, entrada: 10000 });
  assert.equal(c.fg, 0);
  assert.equal(c.subInformado, 0);
});

test('recomendação: só imóvel real, disponível, residencial, com financiamento não recusado e que cabe', () => {
  const r = M.simularPublico(cfg, { renda: 9000, entrada: 60000 }, MUN_API);
  const base = { cidade: 'Jaraguá do Sul', estado: 'SC', tipo: 'casa', condicao: 'usado', status: 'disponivel', finalidade: 'venda', condicoes_comerciais: { aceita_financiamento: true } };
  const lista = [
    { ...base, codigo: 'A', valores: { venda: 300000 } },
    { ...base, codigo: 'B', valores: { venda: 380000 } },
    { ...base, codigo: 'C', valores: { venda: 320000 }, condicoes_comerciais: { aceita_financiamento: false } },
    { ...base, codigo: 'D', valores: { venda: 310000 }, status: 'vendido' },
    { ...base, codigo: 'E', valores: { venda: 250000 }, tipo: 'terreno' },
    { ...base, codigo: 'F', valores: { venda: 5000000 } },
    { ...base, codigo: 'G', valores: { venda: 290000 }, condicoes_comerciais: { aceita_financiamento: null } },
  ];
  const rec = M.recomendar(cfg, r, lista);
  const cods = rec.map((x) => x.codigo);
  for (const proibido of ['C', 'D', 'E', 'F']) assert.ok(!cods.includes(proibido), proibido);
  assert.ok(rec.length <= 2);
  if (rec.length === 2) assert.ok(rec[1].preco >= rec[0].preco);
  assert.ok(!rec.some((x) => x.financiamento_a_confirmar) || rec.every((x) => x.codigo === 'G' || !x.financiamento_a_confirmar));
});

test('imóvel de origem acima da capacidade mostra o complemento sem dizer que é compatível', () => {
  const r = M.simularPublico(cfg, { renda: 6000, entrada: 20000 }, MUN_API);
  const o = M.cenarioDoImovel(cfg, r, { codigo: 'X', cidade: 'Jaraguá do Sul', estado: 'SC', tipo: 'casa', condicao: 'novo', valores: { venda: 900000 }, condicoes_comerciais: { aceita_financiamento: true } });
  assert.equal(o.compativel, false);
  assert.ok(o.complemento > 0);
});
