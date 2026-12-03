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
  for (const r of v) conferir(/^https:\/\/(www\.gov\.br|www\.caixa\.gov\.br|normativos\.bcb\.gov\.br)\//.test(r.url_oficial) && r.situacao === 'vigente' && r.ato_normativo, 'regra sem fonte oficial: ' + r.chave);
  const f3 = v.find((r) => r.chave === 'renda_faixa_3');
  conferir(f3.valor.max === 9600, 'faixa 3');
});

await teste('mcmv: pendentes só aparecem quando pedidos', async () => {
  const a = await get('/v1/mcmv');
  const b = await get('/v1/mcmv?incluir_pendentes=1');
  conferir(!a.corpo.dados.pendentes_validacao && Array.isArray(b.corpo.dados.pendentes_validacao), 'pendentes vazando');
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
  conferir(Array.isArray(c.pendencias_validacao), 'pendências não sinalizadas');
  conferir(c.mcmv_classe_media.cotas_financiamento.usado.S.SAC === 60 && c.pro_cotista.cotas_financiamento.usado.SAC === 50, 'cotas novas');
  conferir(c.mcmv_rural.renda_anual_faixas.faixa_3.max === 134000 && c.sfh.teto_avaliacao.valor === 2250000, 'rural/sfh');
  conferir(c.mcmv.limite_municipal?.municipios === 5571 && Array.isArray(c.condicoes_comerciais) && c.motor_regras.endpoint === '/v1/avaliar', 'municipios/condicoes/motor');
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


// ---------- complementação: municípios, condições em camadas e motor de regras ----------
const av = async (q) => { const { r, corpo } = await get('/v1/avaliar?' + q); conferir(r.status === 200, `avaliar ${q} -> ${r.status} ${JSON.stringify(corpo).slice(0, 160)}`); return corpo.dados; };
const fin = (d, s) => d.resultado.find((x) => x.sistema === s);
const JGS = 'ibge=4208906';

await teste('municípios: Jaraguá do Sul com limite das Faixas 1 e 2 e tabela oficial', async () => {
  const { r, corpo } = await get('/v1/municipios?ibge=4208906');
  conferir(r.status === 200 && corpo.dados.limites.faixas_1_2.valor === 225000 && corpo.dados.uf === 'SC', 'limite Jaraguá');
  conferir(corpo.dados.fonte.url.startsWith('https://www.caixa.gov.br/') && corpo.dados.tabela_original_superada.classe_media === 500000, 'fonte/colunas superadas');
  const sc = await get('/v1/municipios?uf=SC');
  conferir(sc.corpo.dados.length === 295 && sc.corpo.tabela.total === 5571, 'SC ' + sc.corpo.dados.length);
  conferir((await get('/v1/municipios?ibge=42')).r.status === 400 && (await get('/v1/municipios?ibge=4299999')).r.status === 404, 'validação ibge');
});

await teste('Classe Média: imóvel novo em SC, SAC 90% e PRICE 80%', async () => {
  const d = await av(`programa=mcmv_classe_media&renda=12000&valor_imovel=500000&${JGS}&condicao_imovel=novo`);
  conferir(d.elegibilidade.status === 'elegivel_sujeito_a_analise', d.elegibilidade.status);
  conferir(fin(d, 'SAC').financiamento_max === 450000 && fin(d, 'PRICE').financiamento_max === 400000, JSON.stringify(d.resultado));
  conferir(d.taxa_normativa.aplicada === 10 && d.prazo_max_meses === 420, 'taxa/prazo');
});

await teste('Classe Média: imóvel usado em SC limitado a 60% nos dois sistemas', async () => {
  const d = await av(`programa=mcmv_classe_media&renda=12000&valor_imovel=500000&${JGS}&condicao_imovel=usado`);
  conferir(fin(d, 'SAC').financiamento_max === 300000 && fin(d, 'PRICE').financiamento_max === 300000, JSON.stringify(d.resultado));
  const ne = await av('programa=mcmv_classe_media&renda=12000&valor_imovel=500000&regiao=NE&condicao_imovel=usado');
  conferir(fin(ne, 'SAC').financiamento_max === 450000 && fin(ne, 'PRICE').financiamento_max === 400000, 'usado NE');
});

await teste('pronto_para_morar não vira imóvel novo', async () => {
  const d = await av(`programa=mcmv_classe_media&renda=12000&valor_imovel=500000&${JGS}&condicao_imovel=pronto_para_morar&sistema=SAC`);
  conferir(d.entrada.condicao_normativa === null && d.elegibilidade.status === 'indeterminado' && fin(d, 'SAC').definitivo === false, 'tratou como novo');
});

await teste('renda logo abaixo, igual e acima do limite (R$ 13.000)', async () => {
  for (const [renda, esperado] of [['12999.99', 'elegivel_sujeito_a_analise'], ['13000', 'elegivel_sujeito_a_analise'], ['13000.01', 'inelegivel']]) {
    const d = await av(`programa=mcmv_classe_media&renda=${renda}&valor_imovel=500000&${JGS}&condicao_imovel=novo&sistema=SAC`);
    conferir(d.elegibilidade.status === esperado, `renda ${renda}: ${d.elegibilidade.status}`);
    if (esperado === 'inelegivel') conferir(fin(d, 'SAC').financiamento_max === null, 'inelegível com valor financiável');
  }
});

await teste('imóvel logo abaixo, igual e acima do teto (R$ 600.000)', async () => {
  for (const [v, esperado] of [['599999.99', 'elegivel_sujeito_a_analise'], ['600000', 'elegivel_sujeito_a_analise'], ['600000.01', 'inelegivel']]) {
    const d = await av(`programa=mcmv_classe_media&renda=12000&valor_imovel=${v}&${JGS}&condicao_imovel=novo&sistema=SAC`);
    conferir(d.elegibilidade.status === esperado, `imóvel ${v}: ${d.elegibilidade.status}`);
  }
});

await teste('MCMV Faixa 2: município com limite (Jaraguá R$ 225.000) e sem município informado', async () => {
  const ok = await av(`programa=mcmv&renda=4000&valor_imovel=225000&${JGS}&cotista=sim&condicao_imovel=novo`);
  conferir(ok.faixa === 2 && ok.teto_imovel.valor === 225000 && ok.elegibilidade.status === 'elegivel_sujeito_a_analise', 'teto ' + JSON.stringify(ok.teto_imovel));
  conferir(ok.taxa_normativa.aplicada === 5.5, 'taxa cotista S ' + ok.taxa_normativa.aplicada);
  const acima = await av(`programa=mcmv&renda=4000&valor_imovel=225000.01&${JGS}&cotista=sim`);
  conferir(acima.elegibilidade.status === 'inelegivel' && acima.avisos.some((a) => a.includes('2.3.1.2')), 'acima do teto municipal');
  const sem = await av('programa=mcmv&renda=4000&valor_imovel=225000&cotista=sim');
  conferir(sem.elegibilidade.status === 'indeterminado' && sem.teto_imovel.valor === null, 'sem município');
  const f3 = await av(`programa=mcmv&renda=8000&valor_imovel=400000&${JGS}&cotista=nao`);
  conferir(f3.faixa === 3 && f3.teto_imovel.valor === 400000 && f3.taxa_normativa.aplicada === 8.16, 'faixa 3 nacional');
});

await teste('Pró-Cotista por banco: limite comercial x limite normativo', async () => {
  const bb = await av('programa=pro_cotista&renda=20000&valor_imovel=800000&condicao_imovel=novo&cotista=sim&sistema=SAC&banco=bb');
  conferir(fin(bb, 'SAC').financiamento_max === 640000 && fin(bb, 'SAC').limite_determinante.tipo === 'comercial', 'BB deveria limitar a 80%');
  const sicoob = await av('programa=pro_cotista&renda=20000&valor_imovel=800000&condicao_imovel=novo&cotista=sim&sistema=SAC&banco=sicoob');
  conferir(fin(sicoob, 'SAC').financiamento_max === 720000, 'Sicoob 90% SAC ' + fin(sicoob, 'SAC').financiamento_max);
  const usado = await av('programa=pro_cotista&renda=12000.01&valor_imovel=800000&condicao_imovel=usado&cotista=sim&banco=bb');
  conferir(usado.elegibilidade.status === 'inelegivel', 'usado renda acima de 12 mil');
  const sem = await av('programa=pro_cotista&renda=20000&valor_imovel=800000&condicao_imovel=novo&cotista=sim&banco=itau');
  conferir(sem.avisos.some((a) => a.includes('Nenhuma condição comercial')) && fin(sem, 'SAC').limite_determinante.tipo === 'normativo', 'banco sem condição');
  for (const [v, e] of [['2250000', 'elegivel_sujeito_a_analise'], ['2250000.01', 'inelegivel']]) {
    const d = await av(`programa=pro_cotista&renda=30000&valor_imovel=${v}&condicao_imovel=novo&cotista=sim`);
    conferir(d.elegibilidade.status === e, `avaliação ${v}: ${d.elegibilidade.status}`);
  }
});

await teste('condições: 4 camadas, avisos e Open Finance indisponível com motivo', async () => {
  const { corpo, texto } = await get('/v1/condicoes?banco=caixa');
  const c = corpo.dados[0];
  conferir('media_bcb' in c && 'open_finance' in c && 'comercial_anunciada' in c && 'negociada_manual' in c, 'camadas');
  conferir(c.media_bcb.disponivel && !c.open_finance.disponivel && /TLS/.test(c.open_finance.indisponivel_motivo), 'fallback Caixa');
  conferir(/Nenhuma é oferta garantida/.test(corpo.aviso), 'aviso');
  semSegredo(texto);
});

await teste('condição negociada vencida sai do cálculo e da API', async () => {
  const { corpo } = await get('/v1/condicoes?banco=caixa&camada=negociada_manual');
  conferir(corpo.dados[0].negociada_manual.every((c) => !/TESTE/.test(c.modalidade)), 'condição de teste vencida ainda aparece');
  const d = await av(`programa=mcmv_classe_media&renda=12000&valor_imovel=500000&${JGS}&condicao_imovel=novo&sistema=SAC&banco=caixa`);
  conferir(fin(d, 'SAC').financiamento_max === 450000 && d.condicoes_comerciais.length === 0, 'vencida ainda aplicada');
});

await teste('MCMV Rural usa renda anual e não aceita renda mensal', async () => {
  const d = await av('programa=mcmv_rural&renda_anual=134000');
  conferir(d.faixa === 'rural_3', 'faixa ' + d.faixa);
  conferir((await av('programa=mcmv_rural&renda_anual=134000.01')).elegibilidade.status === 'inelegivel', 'acima da F3');
  conferir((await get('/v1/avaliar?programa=mcmv_rural&renda=5000')).r.status === 400, 'aceitou renda mensal');
  conferir((await get('/v1/avaliar?programa=mcmv&renda_anual=50000')).r.status === 400, 'aceitou renda anual no urbano');
});

await teste('avaliar: parâmetros inválidos e CORS da origem Cloudflare', async () => {
  for (const q of ['', 'programa=x', 'programa=mcmv&renda=abc', 'programa=mcmv&sistema=SACRE', 'programa=mcmv&condicao_imovel=semi', 'programa=mcmv&cpf=1']) conferir((await get('/v1/avaliar?' + q)).r.status === 400, 'aceitou ' + q);
  for (const c of ['/v1/avaliar?programa=sfh&valor_imovel=500000', '/v1/municipios?ibge=4208906', '/v1/condicoes?banco=bb']) {
    const { r } = await get(c);
    conferir(r.headers.get('access-control-allow-origin') === ORIGEM, 'CORS ' + c);
  }
});

await teste('administração de municípios e condições exige token ou admin', async () => {
  for (const [rota, corpo] of [['/v1/admin/municipios/importar', { versao: 'x' }], ['/v1/admin/municipios/01JAN2026/publicar', {}], ['/v1/admin/condicoes', { camada: 'negociada_manual' }], ['/v1/admin/condicoes/1/validar', {}], ['/v1/admin/condicoes/listar', {}]]) {
    const r = await fetch(BASE + rota, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHAVE_PUBLICA}` }, body: JSON.stringify(corpo) });
    conferir(r.status === 401, `${rota} respondeu ${r.status}`);
  }
  for (const t of ['fin_municipios', 'fin_condicoes', 'fin_condicoes_historico', 'fin_municipios_versoes']) {
    const r = await fetch(`${SUPA}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}` } });
    const c = await r.text();
    conferir(r.status === 401 || r.status === 403 || c === '[]', `${t} exposta`);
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
