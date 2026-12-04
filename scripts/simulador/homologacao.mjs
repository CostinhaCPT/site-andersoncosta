// Homologação visual e de fluxo da página do simulador (build estático em out/), com dados fictícios.
// As chamadas às APIs passam pelo Node com a origem do site (o navegador local não tem CORS liberado).
// Uso: node scripts/simulador/homologacao.mjs <pasta de saída das capturas>
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = process.argv[2] || '/tmp/sim-capturas';
await mkdir(OUT, { recursive: true });
const RAIZ = new URL('../../out/', import.meta.url).pathname;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };
const srv = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(join(RAIZ, p)); res.writeHead(200, { 'Content-Type': TIPOS[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end('404'); }
}).listen(4317);

const browser = await chromium.launch();
const resultados = [];
const ok = (nome, cond, extra = '') => resultados.push([cond ? 'PASS' : 'FAIL', nome, extra]);

async function nova(largura, url = '/simulador-financiamento-imobiliario/') {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text()); });
  await page.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.startsWith('http://localhost:4317')) return route.continue();
    if (u.includes('.supabase.co/')) {
      const r = await fetch(u, { method: route.request().method(), headers: { 'Content-Type': 'application/json', Origin: 'https://andersoncostaimoveis.com.br' }, body: route.request().method() === 'POST' ? route.request().postData() : undefined });
      return route.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', 'access-control-allow-origin': '*' }, body: Buffer.from(await r.arrayBuffer()) });
    }
    if (u.includes('fotos.anderson-ebc.workers.dev')) return route.abort();
    return route.abort(); // GTM, Meta e afins ficam de fora da homologação
  });
  await page.goto('http://localhost:4317' + url);
  return { ctx, page, erros };
}
const semRolagemLateral = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function fluxo(largura, { entrada = '50.000', modo = 'valor', telefone = '(47) 99999-0101', url, capturas = true } = {}) {
  const { ctx, page, erros } = await nova(largura, url);
  const tag = `${largura}px ${modo}${url ? ' origem' : ''}`;
  const foto = async (n) => capturas && page.screenshot({ path: `${OUT}/${largura}-${modo}-${n}.png`, fullPage: true });
  if (url) await page.locator('.cx-origem').waitFor({ timeout: 20000 }); // o cartão do imóvel de origem carrega pela API
  await page.getByRole('button', { name: 'Descobrir minhas possibilidades' }).click();
  await foto('0');
  ok(`${tag}: foco vai para o título da etapa`, await page.evaluate(() => /^H[12]$/.test(document.activeElement?.tagName || '')));
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  ok(`${tag}: renda vazia mostra erro acessível`, (await page.locator('#erro-renda').count()) === 1);
  await page.getByLabel('Renda mensal bruta').fill('8500');
  ok(`${tag}: renda formatada com milhar enquanto digita`, (await page.getByLabel('Renda mensal bruta').inputValue()) === '8.500');
  await foto('1');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByLabel('Primeiro nome').fill('Teste Simulador');
  if (url) ok(`${tag}: cidade do imóvel pré-selecionada`, (await page.getByLabel('Em qual cidade você quer comprar?').inputValue()) === 'Jaraguá do Sul', await page.getByLabel('Em qual cidade você quer comprar?').inputValue());
  else await page.getByLabel('Em qual cidade você quer comprar?').selectOption('Jaraguá do Sul');
  await foto('2');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Ver minhas possibilidades' }).click();
  ok(`${tag}: entrada sem escolha mostra erro`, (await page.locator('#erro-entrada').count()) === 1);
  if (modo === 'valor') { await page.getByText('Tenho um valor guardado').click(); await page.getByLabel('Valor disponível para entrada').fill(entrada); }
  else if (modo === 'zero') await page.getByText('Ainda não tenho entrada').click();
  else await page.getByText('Ainda não defini').click();
  await foto('3');
  await page.getByRole('button', { name: 'Ver minhas possibilidades' }).click();
  await page.locator('#cx-tel').waitFor({ timeout: 30000 });
  await foto('4');
  ok(`${tag}: telefone obrigatório antes do resultado`, (await page.locator('.cx-destaque').count()) === 0);
  await page.locator('#cx-tel').fill('4733710000');
  await page.getByRole('button', { name: 'Ver meu potencial de compra' }).click();
  ok(`${tag}: telefone fixo recusado no navegador`, (await page.locator('#erro-telefone').count()) === 1);
  await page.locator('#cx-tel').fill('');
  await page.locator('#cx-tel').pressSequentially(telefone.replace(/\D/g, ''));
  await page.locator('#cx-email').fill('teste@gmial.com');
  ok(`${tag}: sugestão de e-mail sem trocar sozinho`, (await page.locator('#cx-email-ver').innerText()).includes('gmail.com') && (await page.locator('#cx-email').inputValue()) === 'teste@gmial.com');
  await page.locator('#cx-email').fill('');
  await page.getByRole('button', { name: 'Ver meu potencial de compra' }).click();
  await page.locator('.cx-resultado').waitFor({ timeout: 40000 });
  await page.waitForTimeout(800);
  await foto('5-resultado');
  const texto = await page.locator('.cx-resultado').innerText();
  ok(`${tag}: resultado mostra nome`, /Teste Simulador, aqui está o seu potencial de compra/.test(texto));
  if (modo === 'zero') ok(`${tag}: entrada zero explica caminhos sem prometer`, /não financiam 100%/.test(texto) && /Com R\$\s[\d.]+ de entrada/.test(texto));
  else ok(`${tag}: potencial e parcela exibidos`, /Imóvel de até/.test(texto) && /Parcela estimada/.test(texto) && /O que define o seu limite/.test(texto));
  ok(`${tag}: consentimentos desmarcados por padrão`, !(await page.locator('.cx-consent input').first().isChecked()) && !(await page.locator('.cx-consent input').nth(1).isChecked()));
  ok(`${tag}: sem rolagem lateral`, await semRolagemLateral(page));
  const alvosPequenos = await page.evaluate(() => [...document.querySelectorAll('.cx button, .cx a.cx-btn, .cx input, .cx select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 44 && !e.closest('.cx-hp') && e.type !== 'radio' && e.type !== 'checkbox'; }).map((e) => e.textContent || e.id).slice(0, 5));
  ok(`${tag}: controles com 44px ou mais`, alvosPequenos.length === 0, alvosPequenos.join(', '));
  if (modo === 'valor' && !url) {
    await page.locator('.cx-consent input').first().check();
    await page.getByText('Escolha salva.').first().waitFor({ timeout: 15000 });
    ok(`${tag}: consentimento salvo no servidor com confirmação`, true);
    await page.locator('.cx-consent input').first().uncheck();
    await page.getByText('Escolha salva.').first().waitFor({ timeout: 15000 });
    const gostei = page.getByRole('button', { name: 'Gostei deste imóvel' }).first();
    if (await gostei.count()) { await gostei.click(); await page.getByRole('button', { name: 'Anotei seu interesse' }).first().waitFor({ timeout: 15000 }); ok(`${tag}: interesse registrado`, true); }
    const links = await page.locator('.cx-imovel a').evaluateAll((as) => as.map((a) => a.href));
    ok(`${tag}: links de imóvel só do site, em HTTPS`, links.every((h) => h.startsWith('https://andersoncostaimoveis.com.br/')), links.join(' '));
  }
  ok(`${tag}: sem erro de JavaScript`, erros.length === 0, erros.join(' | '));
  await ctx.close();
  return texto;
}

await fluxo(390, { modo: 'valor' });
await fluxo(320, { modo: 'zero' });
await fluxo(768, { modo: 'indefinida' });
await fluxo(390, { modo: 'valor', entrada: '20.000', url: '/simulador-financiamento-imobiliario/?imovel=AC-0017' });
{
  const { ctx, page } = await nova(1280);
  await page.screenshot({ path: `${OUT}/1280-inicio.png`, fullPage: true });
  const robots = await page.locator('meta[name="robots"]').getAttribute('content');
  ok('página liberada para o Google (index, follow)', /(^|,\s*)index/.test(robots || '') && !/noindex/.test(robots || ''), robots);
  ok('tabelas de referência renderizadas no build', (await page.locator('.cx-tabela').count()) === 2);
  ok('dados estruturados: WebApplication, BreadcrumbList e FAQPage', await page.evaluate(() => { const t = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join(' '); return ['WebApplication', 'BreadcrumbList', 'FAQPage'].every((k) => t.includes(k)); }));
  const canon = await page.locator('link[rel="canonical"]').getAttribute('href');
  ok('canonical correta', canon === 'https://andersoncostaimoveis.com.br/simulador-financiamento-imobiliario/', canon);
  ok('1280px sem rolagem lateral', await semRolagemLateral(page));
  await ctx.close();
}
await browser.close();
srv.close();
for (const r of resultados) console.log(r.filter(Boolean).join(' | '));
console.log(`${resultados.filter((r) => r[0] === 'PASS').length} PASS, ${resultados.filter((r) => r[0] === 'FAIL').length} FAIL`);
