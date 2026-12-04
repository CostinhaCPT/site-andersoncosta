// Gera as artes pendentes do Estúdio num Chromium sem tela e grava pela função "estudio".
// Uso: ESTUDIO_TOKEN=... node render.mjs caminho/do/estudio-render.js
// O token é o da linha config.chave = 'estudio_render' (ou o do cron). Nunca deixe o token no código.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const TOKEN = process.env.ESTUDIO_TOKEN;
if (!TOKEN) { console.error('Falta ESTUDIO_TOKEN'); process.exit(1); }
const SITE = process.env.ESTUDIO_SITE || 'https://andersoncostaimoveis.com.br/blog/';
const API = process.env.ESTUDIO_API || 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/estudio';
const bundle = readFileSync(process.argv[2] || 'estudio-render.js', 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await page.goto(SITE, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.addScriptTag({ content: bundle });
const res = await page.evaluate(async ({ API, TOKEN }) => {
  const api = async (b) => (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...b, token: TOKEN }) })).json();
  const { fila, erro } = await api({ acao: 'fila' });
  if (erro) return { erro };
  const log = [];
  for (const x of fila || []) {
    try {
      const imgs = await window.renderPeca(x.render, x.imovel);
      for (let n = 0; n < imgs.length; n++) { const r = await api({ acao: 'imagem', id: x.id, n: n + 1, imagem: imgs[n] }); if (!r.ok) throw new Error(r.erro || 'upload'); }
      const c = await api({ acao: 'concluir', id: x.id, total: imgs.length });
      log.push({ id: x.id, titulo: x.titulo, status: c.status ?? c.erro });
    } catch (e) {
      log.push({ id: x.id, titulo: x.titulo, erro: e.message });
      await api({ acao: 'falha', id: x.id, mensagem: e.message }).catch(() => {});
    }
  }
  return { total: (fila || []).length, log };
}, { API, TOKEN });
await browser.close();
console.log(JSON.stringify(res, null, 2));
if (res.erro || (res.log || []).some((l) => l.erro)) process.exit(1);
