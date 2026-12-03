// Testes de integração e segurança da API financeira (somente leitura pública).
// Uso: node scripts/testar-api-financeira.mjs [URL_BASE]
const BASE = (process.argv[2] || 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira').replace(/\/$/, '');
const ORIGEM = 'https://mute-snow-ee4b.andercst.workers.dev';
const SUPA = 'https://ngvnlaxtstjqmsoillne.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_Qy7wHs1xWDTsxJig2YztuQ_K3-drJXm';
const PROIBIDO = /service_role|SUPABASE_|sb_secret|eyJhbGciOi|"token"|password|senha|cpf|email/i;

let ok = 0, falhas = 0;
const teste = async (nome, fn) => {
  try { await fn(); ok++; console.log('ok   ', nome); }
  catch (e) { falhas++; console.log('FALHA', nome, '->', e.message); }
};
const conferir = (c, msg) => { if (!c) throw new Error(msg); };
const get = async (caminho, h = {}) => {
  const r = await fetch(BASE + caminho, { headers: { Origin: ORIGEM, ...h } });
  const texto = await r.text();
  let corpo = null; try { corpo = JSON.parse(texto); } catch {}
  return { r, corpo, texto };
};
const semSegredo = (t) => conferir(!PROIBIDO.test(t), 'resposta contém termo proibido: ' + (t.match(PROIBIDO) || [])[0]);

await teste('health', async () => {
  const { r, corpo } = await get('/v1/health');
  conferir(r.status === 200 && corpo.status === 'ok', 'status ' + r.status);
  conferir(['indicadores', 'bancos', 'normas'].every((k) => corpo.ultima_sincronizacao[k]), 'sem registro das três rotinas');
});

await teste('CORS: origem Cloudflare autorizada e preflight', async () => {
  const { r } = await get('/v1/indicadores');
  conferir(r.headers.get('access-control-allow-origin') === ORIGEM, 'sem CORS para a origem');
  const p = await fetch(BASE + '/v1/configuracao', { method: 'OPTIONS', headers: { Origin: ORIGEM, 'Access-Control-Request-Method': 'GET' } });
  conferir(p.status === 204 && p.headers.get('access-control-allow-origin') === ORIGEM, 'preflight ' + p.status);
});

await teste('CORS negado para origem desconhecida', async () => {
  const { r } = await get('/v1/indicadores', { Origin: 'https://site-qualquer.example' });
  conferir(!r.headers.get('access-control-allow-origin'), 'liberou origem desconhecida');
});

await teste('cache: Cache-Control público nas leituras', async () => {
  const { r } = await get('/v1/configuracao');
  conferir(/max-age=300/.test(r.headers.get('cache-control') || ''), 'cache-control ' + r.headers.get('cache-control'));
  conferir(/^[0-9a-f]{16}$/.test(r.headers.get('x-config-versao') || ''), 'sem X-Config-Versao');
});

await teste('indicadores: 16 séries com fonte, unidade, data e valor', async () => {
  const { corpo, texto } = await get('/v1/indicadores');
  conferir(corpo.dados.length === 16, 'quantidade ' + corpo.dados.length);
  for (const i of corpo.dados) conferir(typeof i.valor === 'number' && i.unidade && i.data_referencia && i.url_oficial?.startsWith('https://') && i.serie_sgs, 'incompleto: ' + i.codigo);
  const meta = corpo.dados.find((i) => i.codigo === 'selic_meta');
  conferir(meta.data_referencia <= new Date().toISOString().slice(0, 10), 'Meta Selic com data futura');
  semSegredo(texto);
});

await teste('indicadores: histórico por código', async () => {
  const { corpo } = await get('/v1/indicadores?codigo=ipca_12m&historico=12');
  conferir(corpo.dados[0].historico.length >= 6, 'histórico curto');
});

await teste('bancos: 7 instituições, médias BCB rotuladas e sem oferta comercial', async () => {
  const { corpo, texto } = await get('/v1/bancos');
  const d = corpo.dados;
  conferir(d.instituicoes.length === 7 && /não é oferta comercial|Nenhum dos dois é oferta/i.test(d.aviso), 'estrutura');
  for (const b of d.instituicoes) {
    conferir(b.oferta_comercial_vigente === null, 'oferta comercial preenchida: ' + b.chave);
    conferir(b.medias_bcb.natureza === 'media_historica_bcb', 'natureza ' + b.chave);
  }
  conferir(d.instituicoes.filter((b) => b.medias_bcb.disponivel).length >= 6, 'poucas instituições com média BCB');
  semSegredo(texto);
});

await teste('bancos: ranking completo do BCB com todas=1', async () => {
  const { corpo } = await get('/v1/bancos?todas=1');
  conferir(Array.isArray(corpo.dados.ranking_bcb) && corpo.dados.ranking_bcb.length > 20, 'ranking vazio');
});

await teste('mcmv: regras vigentes com ato e URL oficial', async () => {
  const { corpo } = await get('/v1/mcmv');
  const v = corpo.dados.vigentes;
  conferir(v.length >= 10, 'poucas regras');
  for (const r of v) conferir(r.url_oficial.startsWith('https://www.gov.br/') && r.situacao === 'vigente', 'regra sem fonte oficial: ' + r.chave);
  const f3 = v.find((r) => r.chave === 'renda_faixa_3');
  conferir(f3.valor.max === 9600, 'faixa 3');
});

await teste('mcmv: pendentes só aparecem quando pedidos', async () => {
  const a = await get('/v1/mcmv');
  const b = await get('/v1/mcmv?incluir_pendentes=1');
  conferir(!a.corpo.dados.pendentes_validacao && b.corpo.dados.pendentes_validacao.length >= 1, 'pendentes vazando');
});

await teste('pro-cotista', async () => {
  const { corpo } = await get('/v1/pro-cotista');
  const t = corpo.dados.vigentes.find((r) => r.chave === 'taxa_nominal');
  conferir(t.valor.taxa === 8.66, 'taxa');
});

await teste('regras: filtros e validação', async () => {
  const { corpo } = await get('/v1/regras?programa=pro_cotista&situacao=pendente_validacao');
  conferir(corpo.dados.every((r) => r.programa === 'pro_cotista' && r.situacao === 'pendente_validacao'), 'filtro');
  const e = await get('/v1/regras?programa=inexistente');
  conferir(e.r.status === 400, 'aceitou programa inválido');
});

await teste('atualizacoes: logs, pendências e fontes', async () => {
  const { corpo, texto } = await get('/v1/atualizacoes');
  conferir(corpo.dados.sincronizacoes.length >= 3 && corpo.dados.fontes.length >= 8, 'incompleto');
  semSegredo(texto);
});

await teste('configuracao: só vigentes e indicadores validados', async () => {
  const { corpo, texto } = await get('/v1/configuracao');
  const c = corpo.dados;
  conferir(c.indicadores.selic_meta?.valor > 0 && c.indicadores.tr_mensal && c.mcmv.faixas.length === 3, 'estrutura');
  conferir(c.mcmv.faixas[0].taxas_nominais_aa.length === 3 && c.pro_cotista.taxa_nominal_aa.taxa === 8.66, 'taxas');
  conferir(Array.isArray(c.pendencias_validacao) && c.pendencias_validacao.length >= 1, 'pendências não sinalizadas');
  semSegredo(texto);
});

await teste('parâmetros inválidos', async () => {
  for (const c of ['/v1/indicadores?codigo=xpto', '/v1/indicadores?historico=5', '/v1/bancos?todas=2', '/v1/configuracao?x=1']) {
    const { r } = await get(c);
    conferir(r.status === 400, `${c} respondeu ${r.status}`);
  }
  const { r } = await get('/v1/nada');
  conferir(r.status === 404, 'rota inexistente ' + r.status);
});

await teste('escrita pública bloqueada', async () => {
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const r = await fetch(BASE + '/v1/regras', { method: m, headers: { Origin: ORIGEM, 'Content-Type': 'application/json' }, body: '{}' });
    conferir(r.status === 405, `${m} respondeu ${r.status}`);
  }
});

await teste('administração exige token ou admin', async () => {
  for (const [rota, corpo] of [['/v1/admin/sync', { rotina: 'tudo' }], ['/v1/admin/sync', { rotina: 'tudo', token: 'errado' }], ['/v1/admin/regras', { programa: 'x' }], ['/v1/admin/alteracoes/1', { decisao: 'aprovar' }]]) {
    const r = await fetch(BASE + rota, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHAVE_PUBLICA}` }, body: JSON.stringify(corpo) });
    conferir(r.status === 401, `${rota} respondeu ${r.status}`);
  }
  const g = await fetch(BASE + '/v1/admin/sync');
  conferir(g.status === 405, 'GET admin ' + g.status);
});

await teste('tabelas fin_* fechadas para a chave pública', async () => {
  for (const t of ['fin_indicadores', 'fin_regras', 'fin_sync_log', 'fin_alteracoes_pendentes']) {
    const r = await fetch(`${SUPA}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}` } });
    const corpo = await r.text();
    conferir(r.status === 401 || r.status === 403 || corpo === '[]', `${t}: ${r.status} ${corpo.slice(0, 80)}`);
  }
});

if (process.env.TESTAR_LIMITE === '1') {
  await teste('limite de requisições (429)', async () => {
    let bloqueou = false;
    for (let k = 0; k < 75 && !bloqueou; k++) bloqueou = (await fetch(BASE + '/v1/indicadores')).status === 429;
    conferir(bloqueou, 'não bloqueou');
  });
}

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
