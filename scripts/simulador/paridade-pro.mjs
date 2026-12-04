// Teste de paridade: o motor único (supabase/functions/_shared/simulador-motor.js) contra o HTML PRO V4.6 real.
// Abre o PRO no Chromium (Playwright), injeta a mesma configuração e o mesmo município, preenche os campos,
// chama calc() e propertyEstimate() do próprio PRO e compara com o motor. Sem rede no navegador.
// Uso: node scripts/simulador/paridade-pro.mjs <caminho do PRO .html> <config.json>
// Diferenças esperadas (correções documentadas): linhas da Caixa (taxa fixa sem fonte no PRO).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import * as M from '../../supabase/functions/_shared/simulador-motor.js';

const [proPath, cfgPath] = process.argv.slice(2);
const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const JARAGUA = { ibge: 4208906, nome: 'Jaraguá do Sul', uf: 'SC', regiao: 'S', limite_faixas_1_2: 225000 };
const TIPO = { novo: 'new', usado: 'used', em_construcao: 'plant' };

// Casos do briefing (seção 11): renda, entrada vazia/zero, fronteiras de faixa, Classe Média usado SC, Pró-Cotista, idade 60, FGTS e subsídio informados, bem pendente
const casos = [];
for (const renda of [2160, 2160.01, 3200, 3200.01, 4000, 5000, 5000.01, 9600, 9600.01, 13000, 15000, 25000, 50000, 150000])
  for (const entrada of [null, 0, 50000])
    for (const cond of ['novo', 'usado']) casos.push({ renda, entrada, cond });
casos.push({ renda: 12000, entrada: 80000, cond: 'usado', cotista: 'sim', proCotista: 'sim' });
casos.push({ renda: 12000, entrada: 80000, cond: 'novo', cotista: 'sim', proCotista: 'sim' });
casos.push({ renda: 8000, entrada: 30000, cond: 'novo', idade: 60 });
casos.push({ renda: 4500, entrada: 10000, cond: 'novo', fgts: 15000, subsidio: 20000 });
casos.push({ renda: 7000, entrada: null, cond: 'em_construcao' });
casos.push({ renda: 6000, entrada: 20000, cond: 'novo', imovelProprio: 'sim' });
casos.push({ renda: 20000, entrada: 300000, cond: 'usado', parcelaDesejada: 4000 });

const precos = [180000, 225000, 225001, 400000, 600000, 1200000, 2300000];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
await page.goto('file://' + proPath);
await page.waitForFunction(() => typeof calc === 'function');

let falhas = 0, comparacoes = 0;
const perto = (a, b) => (a === b) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 1e-9));
function comparar(nome, pro, motor) {
  comparacoes++;
  if (!perto(pro, motor)) { falhas++; console.log(`FAIL ${nome}: PRO=${pro} motor=${motor}`); }
}

for (const k of casos) {
  const proRes = await page.evaluate(({ k, cfg, mun, tipo, precos }) => {
    finOffline = false; finCfg = cfg; finMunicipio = mun; manualReference = false;
    const set = (id, v) => { document.getElementById(id).value = v; };
    set('mode', 'quick'); set('r', k.renda); set('extra', ''); set('cash', k.entrada === null ? '' : k.entrada);
    set('city', mun.nome); set('cap', mun.limite_faixas_1_2); set('type', tipo); set('system', 'both');
    set('cot', k.cotista === 'sim' ? 'yes' : k.cotista === 'nao' ? 'no' : 'unknown'); set('pro', k.proCotista === 'sim' ? 'yes' : 'unknown');
    set('ownHome', k.imovelProprio === 'sim' ? 'yes' : 'unknown'); set('ownLocal', 'unknown'); set('activeHousing', 'unknown');
    set('age', k.idade ?? ''); set('fgts', k.fgts ?? ''); set('sub', k.subsidio ?? ''); set('payment', k.parcelaDesejada ?? '');
    set('target', ''); set('valuation', ''); set('debt', ''); set('cost', ''); set('insurance', ''); set('ratio', ''); set('assetType', 'none');
    finKeys.forEach((key, i) => { const v = cfg.mercado.por_instituicao.find((x) => x.chave === key)?.taxas_medias?.find((x) => x.tipo_taxa === 'mercado' && x.indexador === 'tr')?.taxa_aa; if (Number.isFinite(v)) set('rate' + i, v); });
    document.querySelectorAll('#properties .property').forEach((d) => d.remove());
    calc();
    const linhas = rows.map((a) => ({ id: a.id, credit: a.credit, power: a.power, hyp: a.hyp, n: a.n, q: a.q, rate: a.rate }));
    const imoveis = [];
    for (const preco of precos) {
      document.getElementById('add').click();
      const d = [...document.querySelectorAll('#properties .property')].pop();
      d.querySelector('.pv').value = preco; d.querySelector('.pcond').value = k.cond === 'em_construcao' ? 'em_construcao' : k.cond;
      d.querySelector('.pcity').value = mun.nome; d.querySelector('.puf').value = 'SC';
      const z = propertyEstimate(d);
      imoveis.push({ preco, id: z.a?.id ?? null, f: z.x?.f ?? null, first: z.x?.first ?? null, required: z.x?.required ?? null, gap: z.x?.gap ?? null, status: z.status });
      d.remove();
    }
    return { linhas, imoveis };
  }, { k, cfg, mun: JARAGUA, tipo: TIPO[k.cond], precos });

  const c = M.perfil({ renda: k.renda, entrada: k.entrada, cotista: k.cotista, proCotista: k.proCotista, idade: k.idade, fgts: k.fgts, subsidio: k.subsidio, imovelProprio: k.imovelProprio, parcelaDesejada: k.parcelaDesejada });
  const d = M.diagnostico(cfg, c, { cond: k.cond, regiao: 'S', municipio: JARAGUA, aoVivo: true, condicoesComerciais: true, hoje });
  const rotulo = JSON.stringify(k);
  const caixaNaConfig = Number.isFinite(cfg.mercado?.por_instituicao?.find((x) => x.chave === 'caixa')?.taxas_medias?.find((x) => x.tipo_taxa === 'mercado' && x.indexador === 'tr')?.taxa_aa);
  const proSemCaixa = caixaNaConfig ? proRes.linhas : proRes.linhas.filter((a) => !/^Caixa /.test(a.id));
  const ids = (l) => l.map((a) => a.id).sort().join('|');
  comparacoes++;
  if (ids(proSemCaixa) !== ids(d.rows)) { falhas++; console.log(`FAIL ${rotulo} modalidades:\n  PRO  ${ids(proSemCaixa)}\n  motor ${ids(d.rows)}`); continue; }
  for (const a of proSemCaixa) {
    const b = d.rows.find((x) => x.id === a.id);
    for (const campo of ['credit', 'power', 'hyp', 'n', 'q', 'rate']) comparar(`${rotulo} ${a.id} ${campo}`, a[campo], b[campo]);
  }
  for (const im of proRes.imoveis) {
    const z = M.estimarImovel(cfg, c, { preco: im.preco, condicao: k.cond, cidade: JARAGUA.nome, estado: 'SC', aceitaFinanciamento: true }, { municipio: JARAGUA, aoVivo: true, condicoesComerciais: true, hoje });
    // A Caixa só aparece no PRO; quando o PRO escolhe uma linha da Caixa, a comparação não se aplica
    if (!caixaNaConfig && im.id && /^Caixa /.test(im.id)) continue;
    comparar(`${rotulo} imóvel ${im.preco} modalidade`, im.id, z.a?.id ?? null);
    for (const campo of ['f', 'first', 'required', 'gap']) comparar(`${rotulo} imóvel ${im.preco} ${campo}`, im[campo], z.x?.[campo] ?? null);
    comparar(`${rotulo} imóvel ${im.preco} status`, im.status, z.status);
  }
}
await browser.close();
console.log(`${comparacoes} comparações, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
