// Capturas de cada etapa do simulador (build estático em out/), para revisão visual.
// Uso: node scripts/simulador/capturas.mjs <pasta> <largura> <renda> <entrada|zero|indefinida> [imovel] [valor do imóvel na troca]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
import * as M from '../../supabase/functions/_shared/simulador-motor.js';
// SIM_MOCK=1: o registro é calculado aqui com o mesmo motor, sem gravar no CRM (só para revisão visual)
async function mockRegistro(body) {
  const B = 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1';
  const cfg = (await (await fetch(`${B}/api-financeira/v1/configuracao`)).json()).dados;
  const mr = (await (await fetch(`${B}/api-financeira/v1/municipios?ibge=${body.cidade?.ibge || 4208906}`)).json()).dados;
  const r = M.simularPublico(cfg, { renda: body.renda, entrada: body.entrada }, Array.isArray(mr) ? mr[0] : mr);
  let lista = [];
  if (r.potencial > 0) lista = (await (await fetch(`${B}/api-imoveis/v1/imoveis?cidade=jaragua-do-sul&finalidade=venda&disponibilidade=disponivel&preco_max=${M.faixaCuradoria(r.potencial).teto}&ordenar=preco_desc&por_pagina=50&pagina=1`)).json()).dados || [];
  const imoveis = M.recomendar(cfg, r, lista);
  const porTipo = {};
  for (const g of ['casa', 'apartamento']) { const l = lista.filter((p) => M.GRUPO_TIPO[p.tipo] === g); if (l.length) porTipo[g] = M.recomendar(cfg, r, l); }
  const filtro = porTipo.casa?.length && porTipo.apartamento?.length ? porTipo : null;
  let comImovel = null;
  const vi = body.tem_imovel === 'sim' ? Number(body.valor_imovel) || 0 : 0;
  if (vi > 0) {
    const r2 = M.simularPublico(cfg, { renda: body.renda, entrada: (body.entrada ?? 0) + vi }, Array.isArray(mr) ? mr[0] : mr);
    if (r2.potencial > r.potencial) {
      const l2 = (await (await fetch(`${B}/api-imoveis/v1/imoveis?cidade=jaragua-do-sul&finalidade=venda&disponibilidade=disponivel&preco_max=${M.faixaCuradoria(r2.potencial).teto}&ordenar=preco_desc&por_pagina=50&pagina=1`)).json()).dados || [];
      comImovel = { valor: vi, uso: body.uso_imovel || null, potencial: r2.potencial, parcela: r2.parcela, financiamento: r2.financiamento, dinheiro: body.entrada ?? 0, limitante: r2.limite?.limitante ?? null, imoveis: M.recomendar(cfg, r2, l2) };
    }
  }
  let origem = null;
  if (body.imovel) { const p = (await (await fetch(`${B}/api-imoveis/v1/imoveis/${body.imovel}`)).json()).dados; if (p) origem = M.cenarioDoImovel(cfg, r, p); }
  const { _perfil, ...pub } = r;
  return { id: crypto.randomUUID(), chave: 'x'.repeat(32), ...pub, cidade_informada: 'Jaraguá do Sul/SC', imoveis, imoveis_por_tipo: filtro, com_imovel: comImovel, imovel_origem: origem, catalogo: { consultados: lista.length } };
}
const [OUT = '/tmp/cx', L = '390', RENDA = '15.000', ENT = '50.000', IMOVEL = '', TROCA = ''] = process.argv.slice(2);
await mkdir(OUT, { recursive: true });
const RAIZ = new URL('../../out/', import.meta.url).pathname;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg' };
const porta = 4400 + Math.floor(Math.random() * 500);
const srv = createServer(async (q, s) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; try { const b = await readFile(join(RAIZ, p)); s.writeHead(200, { 'Content-Type': T[extname(p)] || 'application/octet-stream' }); s.end(b); } catch { s.writeHead(404); s.end(); } }).listen(porta);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: Number(L), height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('ac_consent_cat', JSON.stringify({ medicao: false, anuncios: false })); } catch {} });
const pg = await ctx.newPage();
const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
await pg.route('**/*', async (r) => {
  const u = r.request().url();
  if (u.startsWith(`http://localhost:${porta}`)) return r.continue();
  if (process.env.SIM_MOCK && u.endsWith('/functions/v1/simulador')) { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' } }); const body = JSON.parse(r.request().postData() || '{}'); const out = body.acao === 'registrar' ? await mockRegistro(body) : body.acao === 'atendimento' ? { codigo: 'TEST', whatsapp: '5547996109545' } : { ok: true }; return r.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' }, body: JSON.stringify(out) }); }
  if (u.includes('.supabase.co/')) { const x = await fetch(u, { method: r.request().method(), headers: { 'Content-Type': 'application/json', Origin: 'https://andersoncostaimoveis.com.br' }, body: r.request().method() === 'POST' ? r.request().postData() : undefined }); return r.fulfill({ status: x.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: Buffer.from(await x.arrayBuffer()) }); }
  if (u.includes('fotos.anderson-ebc.workers.dev')) { const x = await fetch(u).catch(() => null); return x ? r.fulfill({ status: x.status, headers: { 'content-type': x.headers.get('content-type') || 'image/jpeg' }, body: Buffer.from(await x.arrayBuffer()) }) : r.abort(); }
  return r.abort();
});
const foto = (n, full = false) => pg.screenshot({ path: `${OUT}/${L}-${n}.png`, fullPage: full });
await pg.goto(`http://localhost:${porta}/simulador-financiamento-imobiliario/${IMOVEL ? `?imovel=${IMOVEL}` : ''}`);
await pg.waitForTimeout(1200);
await foto('0');
await pg.getByRole('button', { name: 'Descobrir minhas possibilidades' }).click();
await pg.getByLabel('Renda mensal bruta').fill(RENDA);
await foto('1');
await pg.getByRole('button', { name: 'Continuar', exact: true }).click();
await pg.getByLabel('Primeiro nome').fill('Teste Simulador');
if (!IMOVEL) await pg.getByLabel('Em qual cidade você quer comprar?').selectOption('Jaraguá do Sul');
await foto('2');
await pg.getByRole('button', { name: 'Continuar', exact: true }).click();
if (ENT === 'zero') await pg.getByText('Ainda não tenho entrada').click();
else if (ENT === 'indefinida') await pg.getByText('Ainda não defini').click();
else { await pg.getByText('Tenho um valor guardado').click(); await pg.getByLabel('Valor disponível para entrada').fill(ENT); }
await foto('3');
if (TROCA) { await pg.getByRole('button', { name: 'Sim, tenho' }).click(); await pg.getByLabel('Quanto ele vale, mais ou menos?').fill(TROCA); await pg.getByRole('button', { name: 'Dar na negociação' }).click(); await foto('3b', true); }
await pg.getByRole('button', { name: 'Ver minhas possibilidades' }).click();
await pg.locator('#cx-tel').waitFor({ timeout: 40000 });
await pg.locator('#cx-tel').pressSequentially('47999990101');
await foto('4');
await pg.getByRole('button', { name: 'Ver meu potencial de compra' }).click();
await pg.locator('.cx-resultado').waitFor({ timeout: 40000 }).catch(async (e) => { await foto('ERRO', true); console.log('ERRO', await pg.locator('.cx-erro, .cx-erro-campo').allInnerTexts(), erros); throw e; });
await pg.waitForTimeout(1500);
await foto('5', true);
const overflow = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
console.log(JSON.stringify({ L, RENDA, ENT, overflow, erros, texto: (await pg.locator('.cx-destaque').innerText()).replace(/\n+/g, ' | '), limite: (await pg.locator('.cx-limite').innerText().catch(() => '')).replace(/\n+/g, ' | ') }));
await b.close(); srv.close();
