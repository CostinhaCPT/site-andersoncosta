// Teste ponta a ponta da função "simulador" com dados fictícios (marcados como "Teste Simulador").
// Depois de rodar, apague os registros de teste (o relatório da homologação traz o SQL).
// Uso: node scripts/simulador/funcao.teste.mjs [telefone de teste]
import assert from 'node:assert/strict';
import * as M from '../../supabase/functions/_shared/simulador-motor.js';

const F = 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/simulador';
const FONE = process.argv[2] || '+55 47 99999-0101';
const post = async (body, headers = {}) => {
  const r = await fetch(F, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
};
const res = [];
const caso = async (nome, fn) => { try { await fn(); res.push(['PASS', nome]); } catch (e) { res.push(['FAIL', nome, e.message]); } };

const idem = crypto.randomUUID();
const base = { acao: 'registrar', idem, nome: 'Teste Simulador', telefone: FONE, email: '', renda: 8000, entrada: null, cidade: { nome: 'Jaraguá do Sul', uf: 'SC' } };
let sim;

await caso('origem de outro site é recusada (CORS exato)', async () => {
  const r = await post(base, { Origin: 'https://exemplo.com' });
  assert.equal(r.status, 403);
});
await caso('dados inválidos voltam com o campo e a mensagem', async () => {
  const r = await post({ ...base, idem: crypto.randomUUID(), nome: '<script>alert(1)</script>', telefone: '4733710000', renda: -5, email: 'x@' });
  assert.equal(r.status, 400);
  for (const k of ['nome', 'telefone', 'renda', 'email']) assert.ok(r.body.campos[k], k);
});
await caso('honeypot preenchido é recusado', async () => {
  const r = await post({ ...base, idem: crypto.randomUUID(), site: 'http://spam' });
  assert.equal(r.status, 400);
});
await caso('renda infinita e entrada negativa são recusadas', async () => {
  const r = await post({ ...base, idem: crypto.randomUUID(), renda: '1e999', entrada: -1 });
  assert.equal(r.status, 400);
});
await caso('registro válido: resultado do servidor igual ao motor local', async () => {
  const r = await post(base, { Origin: 'https://andersoncostaimoveis.com.br' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://andersoncostaimoveis.com.br');
  sim = r.body;
  const cfg = (await (await fetch('https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira/v1/configuracao')).json()).dados;
  const mun = (await (await fetch('https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira/v1/municipios?ibge=4208906')).json()).dados;
  const local = M.simularPublico(cfg, { renda: 8000, entrada: null }, Array.isArray(mun) ? mun[0] : mun);
  assert.equal(sim.potencial, local.potencial);
  assert.equal(sim.parcela, local.parcela);
  assert.equal(sim.municipio.limite_faixas_1_2, 225000);
  assert.ok(sim.imoveis.length <= 2);
  for (const i of sim.imoveis) { assert.ok(/^https:\/\/andersoncostaimoveis\.com\.br\//.test(i.url)); assert.ok(i.preco <= sim.potencial); }
  assert.ok(!('_perfil' in sim));
});
await caso('reenvio com a mesma chave de idempotência não duplica', async () => {
  const r = await post(base);
  assert.equal(r.status, 200);
  assert.equal(r.body.id, sim.id);
  sim.chave = r.body.chave; // a chave anterior deixa de valer
});
await caso('mesma idempotência com outro telefone é recusada', async () => {
  const r = await post({ ...base, telefone: '+55 47 99999-0202' });
  assert.equal(r.status, 409);
});
await caso('chave errada não acessa a simulação', async () => {
  const r = await post({ acao: 'consentimento', id: sim.id, chave: 'x'.repeat(32), finalidade: 'atendimento', status: 'concedido' });
  assert.equal(r.status, 404);
});
await caso('consentimentos separados: atendimento concedido, publicidade recusada, atendimento revogado', async () => {
  for (const [finalidade, status] of [['atendimento', 'concedido'], ['publicidade', 'recusado'], ['atendimento', 'revogado']]) {
    const r = await post({ acao: 'consentimento', id: sim.id, chave: sim.chave, finalidade, status });
    assert.equal(r.status, 200, finalidade + status);
  }
});
await caso('interesse só em imóvel da própria simulação', async () => {
  const fora = await post({ acao: 'interesse', id: sim.id, chave: sim.chave, codigo: 'AC-9999' });
  assert.equal(fora.status, 400);
  if (sim.imoveis[0]) assert.equal((await post({ acao: 'interesse', id: sim.id, chave: sim.chave, codigo: sim.imoveis[0].codigo })).status, 200);
});
await caso('atendimento devolve código opaco, sem renda nem dados pessoais', async () => {
  const r = await post({ acao: 'atendimento', id: sim.id, chave: sim.chave });
  assert.equal(r.status, 200);
  assert.match(r.body.codigo, /^[A-Z2-9]{4}$/);
  assert.deepEqual(Object.keys(r.body).sort(), ['codigo', 'whatsapp']);
  const de_novo = await post({ acao: 'atendimento', id: sim.id, chave: sim.chave });
  assert.equal(de_novo.body.codigo, r.body.codigo);
});
await caso('segunda simulação do mesmo telefone reaproveita o lead (retorno)', async () => {
  const r = await post({ ...base, idem: crypto.randomUUID(), renda: 12000, entrada: 0, imovel: sim.imoveis[0]?.codigo });
  assert.equal(r.status, 200);
  assert.equal(r.body.entrada_conhecida, true);
  assert.equal(r.body.potencial, 0);
  if (sim.imoveis[0]) assert.equal(r.body.imovel_origem.codigo, sim.imoveis[0].codigo);
});
await caso('cidade ambígua ou desconhecida não é adivinhada', async () => {
  const r = await post({ ...base, idem: crypto.randomUUID(), cidade: { nome: 'Cidade Que Não Existe' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.municipio, null);
  assert.equal(r.body.imoveis.length, 0);
});
await caso('método GET recusado', async () => {
  const r = await fetch(F);
  assert.equal(r.status, 405);
});
for (const x of res) console.log(x.join(' | '));
console.log(`id de teste: ${sim?.id}`);
process.exit(res.some((x) => x[0] === 'FAIL') ? 1 : 0);
