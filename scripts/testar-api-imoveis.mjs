// Testes de integração e segurança da API pública de imóveis (somente leitura).
// Uso: node scripts/testar-api-imoveis.mjs [URL_BASE]
// Não altera nada no banco. O teste de limite (429) só roda com TESTAR_LIMITE=1, porque gasta o limite do minuto.
const BASE = (process.argv[2] || 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-imoveis').replace(/\/$/, '');
const ORIGEM = 'https://magenta-meerkat-614e09.netlify.app';
const SUPA = 'https://ngvnlaxtstjqmsoillne.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_Qy7wHs1xWDTsxJig2YztuQ_K3-drJXm';
// Nada disso pode aparecer em resposta nenhuma
const PROIBIDO = /split|proprietari|parceir|codigo_parceiro|domus|captacao|perfil_ideal|atencao|comiss|embedding|relatorio_mensal|visita_exige|"campos"|"origem"|service_role|SUPABASE_/i;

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
// URLs de imagem ficam de fora da varredura (o caminho do arquivo no storage não é dado do cadastro)
const semSensivel = (texto) => { const t = texto.replace(/https:\/\/[^"]+/g, ''); conferir(!PROIBIDO.test(t), 'resposta contém campo proibido: ' + (t.match(PROIBIDO) || [])[0]); };

let exemplo = null;

await teste('health', async () => {
  const { r, corpo } = await get('/v1/health');
  conferir(r.status === 200 && corpo.status === 'ok', 'status ' + r.status);
  conferir(Object.keys(corpo).sort().join() === 'status,versao', 'health expõe campos extras');
});

await teste('lista paginada + CORS da origem autorizada', async () => {
  const { r, corpo, texto } = await get('/v1/imoveis?por_pagina=5');
  conferir(r.status === 200, 'status ' + r.status);
  conferir(r.headers.get('access-control-allow-origin') === ORIGEM, 'CORS ausente para a origem autorizada');
  conferir(corpo.dados.length === 5 && corpo.paginacao.total > 5, 'paginação inesperada');
  semSensivel(texto);
  exemplo = corpo.dados[0];
});

await teste('CORS negado para origem não autorizada', async () => {
  const { r } = await get('/v1/imoveis?por_pagina=1', { Origin: 'https://site-qualquer.example' });
  conferir(!r.headers.get('access-control-allow-origin'), 'CORS liberou origem desconhecida');
});

await teste('preflight OPTIONS', async () => {
  const r = await fetch(BASE + '/v1/imoveis', { method: 'OPTIONS', headers: { Origin: ORIGEM, 'Access-Control-Request-Method': 'GET' } });
  conferir(r.status === 204 && r.headers.get('access-control-allow-methods')?.includes('GET'), 'preflight ' + r.status);
});

await teste('paginação: páginas diferentes não repetem imóveis', async () => {
  const a = (await get('/v1/imoveis?por_pagina=10&pagina=1')).corpo.dados.map((i) => i.codigo);
  const b = (await get('/v1/imoveis?por_pagina=10&pagina=2')).corpo.dados.map((i) => i.codigo);
  conferir(a.length === 10 && b.length === 10 && !a.some((c) => b.includes(c)), 'páginas se sobrepõem');
});

await teste('página além do fim volta vazia', async () => {
  const { r, corpo } = await get('/v1/imoveis?pagina=999');
  conferir(r.status === 200 && corpo.dados.length === 0, 'status ' + r.status);
});

await teste('limite máximo por página (50)', async () => {
  const { r } = await get('/v1/imoveis?por_pagina=500');
  conferir(r.status === 400, 'aceitou por_pagina=500');
});

await teste('filtro de preço, cidade e tipo combinados', async () => {
  const { corpo } = await get('/v1/imoveis?cidade=jaragua-do-sul&tipo=apartamento&preco_min=300000&preco_max=500000&por_pagina=50');
  conferir(corpo.dados.length > 0, 'nenhum resultado');
  for (const i of corpo.dados) conferir(i.cidade_slug === 'jaragua-do-sul' && i.tipo === 'apartamento' && i.valores.venda >= 300000 && i.valores.venda <= 500000, 'resultado fora do filtro: ' + i.codigo);
});

await teste('ordenação por preço decrescente', async () => {
  const p = (await get('/v1/imoveis?ordenar=preco_desc&por_pagina=20')).corpo.dados.map((i) => i.valores.venda).filter((v) => v !== null);
  conferir(p.every((v, k) => !k || p[k - 1] >= v), 'fora de ordem');
});

await teste('filtros mínimos (dormitórios, vagas, área) e condição', async () => {
  const { corpo } = await get('/v1/imoveis?dormitorios_min=3&vagas_min=2&area_min=100&condicao=pronto_para_morar&por_pagina=50');
  for (const i of corpo.dados) conferir(i.dormitorios >= 3 && i.vagas >= 2 && i.areas.privativa >= 100 && i.condicao === 'pronto_para_morar', 'fora do filtro: ' + i.codigo);
});

await teste('busca por código', async () => {
  const { corpo } = await get('/v1/imoveis?q=' + encodeURIComponent(exemplo.codigo));
  conferir(corpo.dados.some((i) => i.codigo === exemplo.codigo), 'código não encontrado');
});

await teste('detalhe por código e por slug', async () => {
  const a = await get('/v1/imoveis/' + exemplo.codigo);
  const b = await get('/v1/imoveis/' + exemplo.slug);
  conferir(a.r.status === 200 && b.r.status === 200 && a.corpo.dados.slug === exemplo.slug && b.corpo.dados.codigo === exemplo.codigo, 'detalhe divergente');
  conferir(Array.isArray(a.corpo.dados.imagens) && a.corpo.dados.imagens.length > 0, 'sem galeria');
  conferir(a.corpo.dados.imagens.every((im) => im.url.startsWith('https://')), 'imagem sem https');
  semSensivel(a.texto);
});

await teste('imóvel inexistente: 404', async () => {
  const { r, corpo } = await get('/v1/imoveis/zz-999999');
  conferir(r.status === 404 && corpo.erro.codigo === 'nao_encontrado', 'status ' + r.status);
});

await teste('imóvel vendido não aparece (DM-474)', async () => {
  const { r } = await get('/v1/imoveis/DM-474');
  conferir(r.status === 404, 'vendido respondeu ' + r.status);
  const { corpo } = await get('/v1/imoveis/resolve?url=' + encodeURIComponent('https://andersoncostaimoveis.com.br/imovel/apartamento-vila-lenzi-jaragua-do-sul-dm474/'));
  conferir(corpo?.erro?.codigo === 'nao_encontrado', 'resolve devolveu o vendido');
});

await teste('resolução por URL pública', async () => {
  const { r, corpo } = await get('/v1/imoveis/resolve?url=' + encodeURIComponent(exemplo.url + '?utm_source=teste#fotos'));
  conferir(r.status === 200 && corpo.dados.codigo === exemplo.codigo, 'status ' + r.status);
});

await teste('resolve recusa outros domínios e endereços internos (sem SSRF)', async () => {
  for (const u of ['https://evil.example/imovel/x/', 'http://169.254.169.254/latest/meta-data/', 'https://andersoncostaimoveis.com.br.evil.example/imovel/abc/', 'https://user@andersoncostaimoveis.com.br/imovel/abc/', 'file:///etc/passwd']) {
    const { r } = await get('/v1/imoveis/resolve?url=' + encodeURIComponent(u));
    // 403 = bloqueio do firewall do Supabase antes de chegar na função, também conta como recusa
    conferir([400, 403, 422].includes(r.status), `${u} respondeu ${r.status}`);
  }
});

await teste('parâmetros inválidos e tentativa de injeção', async () => {
  for (const c of ['/v1/imoveis?preco_min=abc', '/v1/imoveis?cidade=' + encodeURIComponent("x');drop table imoveis;--"), '/v1/imoveis?ordenar=senha', '/v1/imoveis?select=*', '/v1/imoveis?tipo=nave']) {
    const { r } = await get(c);
    conferir(r.status === 400 || r.status === 403, `${c} respondeu ${r.status}`);
  }
  const { r } = await get('/v1/imoveis?q=' + encodeURIComponent('a),proprietario_id.not.is.null,(b'));
  conferir(r.status === 200, 'busca com caracteres especiais quebrou: ' + r.status);
});

await teste('escrita bloqueada (POST, PUT, DELETE)', async () => {
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const r = await fetch(BASE + '/v1/imoveis/' + exemplo.codigo, { method: m, headers: { Origin: ORIGEM, 'Content-Type': 'application/json' }, body: '{"preco":1}' });
    conferir(r.status === 405, `${m} respondeu ${r.status}`);
  }
});

await teste('filtros disponíveis', async () => {
  const { corpo, texto } = await get('/v1/imoveis/filtros');
  conferir(corpo.dados.cidades.length && corpo.dados.tipos.length && corpo.dados.preco.minimo > 0, 'filtros vazios');
  semSensivel(texto);
});

await teste('varredura: 50 imóveis sem nenhum campo sensível', async () => {
  const { texto } = await get('/v1/imoveis?por_pagina=50&ordenar=atualizado_desc');
  semSensivel(texto);
});

await teste('imagens carregam com a origem autorizada (CORS para PDF)', async () => {
  const { corpo } = await get('/v1/imoveis?por_pagina=50');
  const hosts = new Map();
  for (const i of corpo.dados) { const u = i.imagem_principal?.url; if (u) hosts.set(new URL(u).host, u); }
  for (const [host, u] of hosts) {
    let r;
    try { r = await fetch(u, { headers: { Origin: ORIGEM } }); } catch (e) { console.log('      (não foi possível testar daqui:', host + ')'); continue; }
    const acao = r.headers.get('access-control-allow-origin');
    conferir(r.ok && (acao === '*' || acao === ORIGEM), `${host}: status ${r.status}, CORS ${acao}`);
  }
});

await teste('chave pública não lê colunas internas direto no banco', async () => {
  const r = await fetch(`${SUPA}/rest/v1/imoveis?select=campos,proprietario_id&limit=1`, { headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}` } });
  conferir(r.status === 401 || r.status === 403, 'banco respondeu ' + r.status);
  const v = await fetch(`${SUPA}/rest/v1/api_imoveis_publicos?select=codigo&limit=1`, { headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}` } });
  conferir(v.status === 401 || v.status === 403, 'view respondeu ' + v.status);
});

if (process.env.TESTAR_LIMITE === '1') {
  await teste('limite de requisições (429)', async () => {
    let bloqueou = false;
    for (let k = 0; k < 75 && !bloqueou; k++) bloqueou = (await fetch(BASE + '/v1/imoveis/filtros')).status === 429;
    conferir(bloqueou, 'não bloqueou após 75 requisições no minuto');
  });
}

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
