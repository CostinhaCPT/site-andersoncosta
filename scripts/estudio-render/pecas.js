// Gerador de peças do Estúdio fora do navegador do Anderson.
// Usa os mesmos desenhos do Estúdio (lib/admin/arte.js) para imóvel e cria o modelo de conteúdo
// (capa escura + telas claras), no padrão dos posts de notícia do @o.anderson.costa.
// Roda dentro de uma página do site (andersoncostaimoveis.com.br), para que fontes e marca carreguem do próprio domínio.
import { desenharCapa, desenharFim, desenharFoto, fichaPadrao, textosPadrao, imagem, absoluta, cobrir, quebrar, carregarFontes } from '../../lib/admin/arte.js';

const W = 1080, H_FEED = 1350, H_STORY = 1920;
const BAR = '"Barlow", "Helvetica Neue", Arial, sans-serif';
const BARC = '"Barlow Condensed", "Barlow", Arial, sans-serif';
const CRECI = 'CRECI SC 68594';

let fontesBarlow = null;
function carregarBarlow() {
  if (fontesBarlow) return fontesBarlow;
  const lista = [['Barlow', 300, 'barlow-latin-300-normal'], ['Barlow', 400, 'barlow-latin-400-normal'], ['Barlow', 700, 'barlow-latin-700-normal'], ['Barlow Condensed', 700, 'barlow-condensed-latin-700-normal']];
  fontesBarlow = Promise.all(lista.map(([f, p, a]) => new FontFace(f, `url(/fontes/${a}.woff2)`, { weight: String(p) }).load().then((ok) => document.fonts.add(ok)).catch(() => {})));
  return fontesBarlow;
}

const novo = (h) => { const c = document.createElement('canvas'); c.width = W; c.height = h; return c; };
const brl = (n) => `R$ ${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;

function espacado(ctx, texto, x, y, esp, alinhar = 'left') {
  const l = [...String(texto)];
  const larg = l.reduce((s, c) => s + ctx.measureText(c).width, 0) + esp * (l.length - 1);
  let cx = alinhar === 'center' ? x - larg / 2 : alinhar === 'right' ? x - larg : x;
  const a = ctx.textAlign; ctx.textAlign = 'left';
  for (const c of l) { ctx.fillText(c, cx, y); cx += ctx.measureText(c).width + esp; }
  ctx.textAlign = a;
  return larg;
}
/** Escreve um bloco quebrado em linhas; devolve o y depois da última linha. */
function bloco(ctx, texto, x, y, larg, fonte, alt, cor, max = 99) {
  ctx.font = fonte; ctx.fillStyle = cor;
  let n = 0;
  for (const par of String(texto || '').split(/\n+/)) {
    for (const linha of quebrar(ctx, par, larg)) { if (n++ >= max) return y; ctx.fillText(linha, x, y); y += alt; }
    y += alt * 0.35;
  }
  return y - alt * 0.35;
}
/** Ajusta o tamanho da fonte até o texto caber em "linhas" linhas. */
function ajustar(ctx, texto, larg, peso, fam, tam, min, linhas) {
  for (let t = tam; t >= min; t -= 2) { ctx.font = `${peso} ${t}px ${fam}`; if (quebrar(ctx, texto, larg).length <= linhas) return t; }
  return min;
}
function chapeu(ctx, texto, x, y, cor) {
  if (!texto) return y;
  ctx.font = `700 ${Math.round(W * 0.0205)}px ${BAR}`; ctx.fillStyle = cor;
  espacado(ctx, String(texto).toUpperCase(), x, y, W * 0.0045);
  ctx.fillRect(x, y + W * 0.016, W * 0.04, 3);
  return y + W * 0.075;
}
function rodape(ctx, h, fonte, claro) {
  ctx.font = `300 ${Math.round(W * 0.0155)}px ${BAR}`; ctx.fillStyle = claro ? '#7a7a7a' : 'rgba(255,255,255,0.55)';
  if (fonte) ctx.fillText(String(fonte).slice(0, 90), W * 0.065, h - W * 0.045);
  ctx.textAlign = 'right'; ctx.fillText(CRECI, W - W * 0.065, h - W * 0.045); ctx.textAlign = 'left';
}

// ------------------------------------------------------------------ conteúdo
async function capaConteudo(t, total, h = H_FEED, fonte) {
  await carregarBarlow();
  const cv = novo(h), ctx = cv.getContext('2d');
  ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, W, h);
  const foto = t.foto ? await imagem(absoluta(t.foto)).catch(() => null) : null;
  if (foto) {
    cobrir(ctx, foto, 0, 0, W, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(10,10,10,0.55)'); g.addColorStop(0.35, 'rgba(10,10,10,0.45)'); g.addColorStop(0.62, 'rgba(10,10,10,0.82)'); g.addColorStop(1, 'rgba(10,10,10,0.95)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  } else {
    const g = ctx.createRadialGradient(W * 0.8, h * 0.45, 10, W * 0.8, h * 0.45, W * 0.9);
    g.addColorStop(0, '#262626'); g.addColorStop(1, '#101010'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
    const relevo = await imagem('/marca/simbolo-relevo.png').catch(() => null);
    if (relevo) { ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.9; const rw = W * 0.46; ctx.drawImage(relevo, W * 0.7, h * 0.34, rw, rw * relevo.height / relevo.width); ctx.restore(); }
  }
  const logo = await imagem('/marca/anderson-costa-horizontal-branco.svg').catch(() => null);
  if (logo) { const lw = W * 0.2; ctx.drawImage(logo, W * 0.065, W * 0.06, lw, lw * logo.height / logo.width); }
  const x = W * 0.065, larg = W * 0.84;
  // bloco de texto ancorado embaixo quando há foto; no meio quando a capa é escura
  const temNum = !!t.numero;
  let y = foto ? h * 0.52 : h * 0.34;
  y = chapeu(ctx, t.chapeu, x, y, '#fff');
  if (temNum) {
    const tn = ajustar(ctx, t.numero, larg, 700, BARC, Math.round(W * 0.19), Math.round(W * 0.1), 1);
    ctx.font = `700 ${tn}px ${BARC}`; ctx.fillStyle = '#fff'; ctx.fillText(t.numero, x - 4, y + tn * 0.72); y += tn * 0.88;
  }
  const tt = ajustar(ctx, t.titulo || '', larg, 700, BARC, Math.round(W * (temNum ? 0.052 : 0.082)), Math.round(W * 0.04), temNum ? 3 : 4);
  y = bloco(ctx, t.titulo, x, y + tt * 0.85, larg, `700 ${tt}px ${BARC}`, tt * 1.1, '#fff');
  if (t.texto) y = bloco(ctx, t.texto, x, y + W * 0.04, larg * 0.95, `300 ${Math.round(W * 0.031)}px ${BAR}`, W * 0.043, 'rgba(255,255,255,0.82)', 4);
  if (total > 1) { ctx.font = `400 ${Math.round(W * 0.0165)}px ${BAR}`; ctx.fillStyle = 'rgba(255,255,255,0.75)'; espacado(ctx, 'ARRASTE PARA O LADO  →', W - W * 0.065, h - W * 0.11, W * 0.004, 'right'); }
  rodape(ctx, h, fonte);
  return cv;
}

async function telaConteudo(t, i, total, fonte) {
  await carregarBarlow();
  const h = H_FEED, cv = novo(h), ctx = cv.getContext('2d');
  ctx.fillStyle = '#f4f3f1'; ctx.fillRect(0, 0, W, h);
  const simb = await imagem('/marca/simbolo-preto.svg').catch(() => null);
  if (simb) { const sw = W * 0.032; ctx.drawImage(simb, W * 0.065, W * 0.06, sw, sw * simb.height / simb.width); }
  ctx.font = `400 ${Math.round(W * 0.0165)}px ${BAR}`; ctx.fillStyle = '#555'; ctx.textAlign = 'right'; ctx.fillText(`${i + 1}/${total}`, W - W * 0.065, W * 0.085); ctx.textAlign = 'left';
  const x = W * 0.065, larg = W * 0.87;
  let y = h * 0.19;
  y = chapeu(ctx, t.chapeu, x, y, '#111');
  if (t.numero) {
    const tn = ajustar(ctx, t.numero, larg, 700, BAR, Math.round(W * 0.13), Math.round(W * 0.08), 1);
    ctx.font = `700 ${tn}px ${BAR}`; ctx.fillStyle = '#111'; ctx.fillText(t.numero, x - 3, y + tn * 0.75); y += tn * 0.95;
  }
  if (t.titulo) {
    const tt = ajustar(ctx, t.titulo, larg, 700, BAR, Math.round(W * 0.058), Math.round(W * 0.04), 3);
    y = bloco(ctx, t.titulo, x, y + tt * 0.8, larg, `700 ${tt}px ${BAR}`, tt * 1.12, '#111');
  }
  if (t.itens?.length) {
    y += W * 0.035;
    ctx.fillStyle = '#c9c7c2'; ctx.fillRect(x, y, larg, 1.5);
    for (const it of t.itens.slice(0, 7)) {
      const [rot, val] = Array.isArray(it) ? it : [it.rotulo ?? it, it.valor ?? ''];
      const fr = Math.round(W * 0.033);
      ctx.font = `700 ${fr}px ${BAR}`; const lv = val ? ctx.measureText(String(val)).width : 0;
      ctx.font = `400 ${fr}px ${BAR}`;
      const linhas = quebrar(ctx, String(rot), larg - lv - W * 0.04);
      let yy = y + W * 0.058;
      ctx.fillStyle = '#222'; linhas.forEach((l, k) => ctx.fillText(l, x, yy + k * fr * 1.25));
      if (val) { ctx.font = `700 ${fr}px ${BAR}`; ctx.fillStyle = '#111'; ctx.textAlign = 'right'; ctx.fillText(String(val), x + larg, yy); ctx.textAlign = 'left'; }
      y = yy + (linhas.length - 1) * fr * 1.25 + W * 0.03;
      ctx.fillStyle = '#c9c7c2'; ctx.fillRect(x, y, larg, 1.5);
    }
  }
  if (t.texto) {
    y += W * 0.045;
    if (!t.itens?.length) { ctx.fillStyle = '#c9c7c2'; ctx.fillRect(x, y - W * 0.005, larg, 1.5); y += W * 0.035; }
    y = bloco(ctx, t.texto, x, y + W * 0.03, larg * 0.95, `300 ${Math.round(W * 0.035)}px ${BAR}`, W * 0.049, '#333', 12);
  }
  if (t.nota) bloco(ctx, t.nota, x, y + W * 0.05, larg, `300 ${Math.round(W * 0.022)}px ${BAR}`, W * 0.031, '#777', 3);
  rodape(ctx, h, t.fonte || fonte, true);
  return cv;
}

async function fimConteudo(t, fonte) {
  await carregarBarlow();
  const h = H_FEED, cv = novo(h), ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(W / 2, h * 0.4, 10, W / 2, h * 0.4, W);
  g.addColorStop(0, '#262626'); g.addColorStop(1, '#0f0f0f'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  const simb = await imagem('/marca/simbolo-branco.svg').catch(() => null);
  if (simb) { const sw = W * 0.12; ctx.drawImage(simb, (W - sw) / 2, h * 0.2, sw, sw * simb.height / simb.width); }
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  const tt = Math.round(W * 0.062);
  ctx.font = `700 ${tt}px ${BARC}`;
  let y = h * 0.42;
  for (const l of quebrar(ctx, t.titulo || 'Quer conversar sobre isso?', W * 0.8)) { ctx.fillText(l, W / 2, y); y += tt * 1.1; }
  ctx.font = `300 ${Math.round(W * 0.031)}px ${BAR}`; ctx.fillStyle = 'rgba(255,255,255,0.82)';
  y += W * 0.02;
  for (const l of quebrar(ctx, t.texto || 'Me chama no WhatsApp e eu te ajudo a encontrar o imóvel certo.', W * 0.74)) { ctx.fillText(l, W / 2, y); y += W * 0.044; }
  ctx.font = `700 ${Math.round(W * 0.034)}px ${BAR}`; ctx.fillStyle = '#fff';
  ctx.fillText(t.cta || 'WhatsApp (47) 99610-9545', W / 2, h * 0.76);
  ctx.font = `400 ${Math.round(W * 0.0185)}px ${BAR}`; ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(t.rodape || 'Anderson Costa · Corretor de Imóveis', W / 2, h * 0.8);
  ctx.textAlign = 'left';
  rodape(ctx, h, t.fonte || fonte);
  return cv;
}

/** Stories a partir da capa do feed: capa em destaque e só a chamada embaixo (sem "Novo post no perfil"). */
async function storyDeCapa(capa, chamada) {
  await carregarBarlow();
  const cv = novo(H_STORY), ctx = cv.getContext('2d');
  ctx.fillStyle = '#0d0d0d'; ctx.fillRect(0, 0, W, H_STORY);
  ctx.save(); ctx.filter = 'blur(40px) brightness(0.45)'; ctx.drawImage(capa, -80, -80, W + 160, H_STORY + 160); ctx.restore();
  const cw = W * 0.86, ch = cw * capa.height / capa.width, cx = (W - cw) / 2, cy = (H_STORY - ch) / 2 - W * 0.04;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40;
  ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 22); ctx.clip(); ctx.drawImage(capa, cx, cy, cw, ch); ctx.restore();
  ctx.font = `700 ${Math.round(W * 0.034)}px ${BAR}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.fillText(chamada || 'Toque no meu perfil para ver tudo', W / 2, cy + ch + W * 0.1);
  ctx.textAlign = 'left';
  return cv;
}

// ------------------------------------------------------------------ Stories de imóvel (v2, dez/2026)
// Foto respira no meio; texto só na base, montado de baixo para cima e fora das áreas da interface
// do Instagram (cerca de 250 px no topo e 340 px embaixo). Dados curtos, preço em destaque e uma chamada.
const CH = '"Cooper Hewitt", "Helvetica Neue", Arial, sans-serif';
const TIPOS = { 'casa-geminada': 'Casa geminada', geminado: 'Casa geminada', sobrado: 'Sobrado', casa: 'Casa', apartamento: 'Apartamento', cobertura: 'Cobertura', terreno: 'Terreno', 'casa-condominio': 'Casa em condomínio' };
const nomeTipo = (t) => TIPOS[String(t || '').toLowerCase()] || (String(t || 'Imóvel').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));

/** Área só entra se o valor por m² for plausível; fora disso o dado provavelmente está errado no cadastro. */
export function areaConfiavel(im) {
  const a = Number(im.area), p = Number(im.preco);
  if (!a || a < 30) return false;
  if (!p) return true;
  const m = p / a;
  return m >= 2000 && m <= 10000;
}

export function dadosStory(im) {
  const d = [];
  if (im.quartos) d.push(`${im.quartos} ${im.quartos > 1 ? 'quartos' : 'quarto'}`);
  if (im.suites) d.push(`${im.suites} ${im.suites > 1 ? 'suítes' : 'suíte'}`);
  if (im.vagas) d.push(`${im.vagas} ${im.vagas > 1 ? 'vagas' : 'vaga'}`);
  if (areaConfiavel(im)) d.push(`${Number(im.area).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m²`);
  return d.slice(0, 4);
}

async function storyImovel(im, foto, opc = {}) {
  await carregarFontes(); await carregarBarlow();
  const H = H_STORY, cv = novo(H), ctx = cv.getContext('2d');
  ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H);
  const img = foto ? await imagem(absoluta(foto)).catch(() => null) : null;
  if (!img) throw new Error('foto da capa não carregou');
  cobrir(ctx, img, 0, 0, W, H, 1, 0, opc.dy || 0);

  // escurece só onde há texto: topo (logo) e base (dados); o meio fica com a foto limpa
  let g = ctx.createLinearGradient(0, 0, 0, H * 0.24);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.24);
  g = ctx.createLinearGradient(0, H * 0.45, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0.88)');
  ctx.fillStyle = g; ctx.fillRect(0, H * 0.45, W, H * 0.55);

  const logo = await imagem('/marca/anderson-costa-empilhado-branco.svg').catch(() => null);
  if (logo) { const lw = W * 0.17, lh = lw * logo.height / logo.width; ctx.drawImage(logo, (W - lw) / 2, 250, lw, lh); }

  const x = W * 0.08, larg = W * 0.84;
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const yCreci = 1572, phCta = W * 0.085, yCta = yCreci - W * 0.05 - phCta;
  const temPreco = im.preco && im.preco_visivel !== false;
  const yPreco = yCta - W * 0.06;
  const yDados = temPreco ? yPreco - W * 0.1 : yCta - W * 0.06;

  ctx.font = `400 ${Math.round(W * 0.022)}px ${BAR}`; ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(`Anderson Costa · Corretor de Imóveis · ${CRECI}`, x, yCreci);

  // chamada: responder o Stories cai no direct
  const cta = opc.chamada || 'Responda e eu te mando o vídeo';
  ctx.font = `700 ${Math.round(W * 0.031)}px ${BAR}`;
  const pw = ctx.measureText(cta).width + W * 0.09;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, yCta, pw, phCta, phCta / 2); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textBaseline = 'middle'; ctx.fillText(cta, x + W * 0.045, yCta + phCta / 2 + 1); ctx.textBaseline = 'alphabetic';

  if (temPreco) { ctx.font = `700 ${Math.round(W * 0.072)}px ${CH}`; ctx.fillStyle = '#fff'; ctx.fillText(brl(im.preco), x, yPreco); }

  ctx.font = `400 ${Math.round(W * 0.036)}px ${BAR}`; ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(dadosStory(im).join('  ·  '), x, yDados);

  // bairro em uma linha sempre que couber; se não, duas
  const bairro = String(im.bairro || '').toUpperCase();
  let tb = ajustar(ctx, bairro, larg, 700, CH, Math.round(W * 0.085), 62, 1);
  ctx.font = `700 ${tb}px ${CH}`;
  let linhas = quebrar(ctx, bairro, larg);
  if (linhas.length > 1) { tb = ajustar(ctx, bairro, larg, 700, CH, Math.round(W * 0.08), 50, 2); ctx.font = `700 ${tb}px ${CH}`; linhas = quebrar(ctx, bairro, larg); }
  ctx.fillStyle = '#fff';
  let y = yDados - W * 0.065 - (linhas.length - 1) * tb * 1.02;
  const yTopo = y - tb;
  for (const l of linhas) { ctx.fillText(l, x, y); y += tb * 1.02; }

  ctx.font = `700 ${Math.round(W * 0.025)}px ${BAR}`; ctx.fillStyle = 'rgba(255,255,255,0.85)';
  espacado(ctx, `${nomeTipo(im.tipo)} · ${im.cidade || 'Jaraguá do Sul'}`.toUpperCase(), x, yTopo - W * 0.02, W * 0.005);
  return cv;
}

// ------------------------------------------------------------------ imóvel (modelos do Estúdio)
function dadosImovel(spec, im) {
  const fotos = (spec.fotos?.length ? spec.fotos : (im.fotos || []).filter((f) => /\/limpas\//.test(f))).slice(0, 9);
  const tp = textosPadrao(im);
  const d = { rotulo: spec.rotulo || '', titulo: spec.titulo || im.bairro || '', ambientes: spec.ambientes || tp.ambientes, localizacao: spec.localizacao || tp.localizacao };
  return { fotos, preco: spec.preco !== false && im.preco_visivel !== false && im.preco ? brl(im.preco) : '', ...d, ficha: fichaPadrao(im, d) };
}

const jpg = (cv) => cv.toDataURL('image/jpeg', 0.9);

/** spec.modelo: imovel | imovel_story | conteudo | conteudo_story | story_imagem */
export async function renderPeca(spec, im) {
  await carregarFontes(); await carregarBarlow();
  if (spec.modelo === 'imovel' || spec.modelo === 'imovel_story') {
    if (!im) throw new Error('imóvel não encontrado');
    const d = dadosImovel(spec, im);
    if (!d.fotos.length) throw new Error('imóvel sem fotos limpas');
    if (spec.modelo === 'imovel_story') {
      // spec.foto (escolhida na curadoria) vence; sem ela, a foto do índice, senão a primeira (em geral a fachada)
      const foto = spec.foto || d.fotos[spec.foto_indice || 0] || d.fotos[0];
      if (spec.versao === 1) { const cv = novo(H_STORY); await desenharCapa(cv.getContext('2d'), W, H_STORY, { im, foto, rotulo: d.rotulo, titulo: d.titulo, preco: d.preco, ficha: d.ficha }); return [jpg(cv)]; }
      return [jpg(await storyImovel(im, foto, { chamada: spec.chamada, dy: spec.dy }))];
    }
    const total = Math.min(10, Math.max(2, d.fotos.length + 1));
    const out = [];
    for (let i = 0; i < total; i++) {
      const cv = novo(H_FEED), ctx = cv.getContext('2d');
      if (i === 0) await desenharCapa(ctx, W, H_FEED, { im, foto: d.fotos[0], rotulo: d.rotulo, titulo: d.titulo, preco: d.preco, ficha: d.ficha });
      else if (i === total - 1) await desenharFim(ctx, W, H_FEED, { im, foto: d.fotos[1] || d.fotos[0], titulo: im.bairro, linha1: spec.linha1 || 'Entre em contato', linha2: spec.linha2 || 'e saiba mais.' });
      else await desenharFoto(ctx, W, H_FEED, d.fotos[i]);
      out.push(jpg(cv));
    }
    return out;
  }
  if (spec.modelo === 'conteudo') {
    const telas = spec.telas || [];
    const total = telas.length;
    const out = [];
    for (let i = 0; i < total; i++) {
      const t = telas[i];
      const cv = i === 0 ? await capaConteudo(t, total, H_FEED, spec.fonte) : t.tipo === 'fim' ? await fimConteudo(t, spec.fonte) : await telaConteudo(t, i, total, spec.fonte);
      out.push(jpg(cv));
    }
    return out;
  }
  if (spec.modelo === 'conteudo_story') {
    const capa = await capaConteudo(spec.capa || spec.telas?.[0] || {}, 1, H_FEED, spec.fonte);
    return [jpg(await storyDeCapa(capa, spec.chamada))];
  }
  if (spec.modelo === 'story_imagem') {
    const img = await imagem(absoluta(spec.imagem));
    return [jpg(await storyDeCapa(img, spec.chamada))];
  }
  throw new Error(`modelo desconhecido: ${spec.modelo}`);
}

if (typeof window !== 'undefined') { window.renderPeca = renderPeca; window.__estudioRender = true; }
