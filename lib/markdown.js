// Markdown simples dos artigos (escrito no painel), sem dependência externa.
// Suporta: ## e ### (com âncora), parágrafos, listas (- e 1.), tabelas, citação (>), **negrito**, _itálico_, [link](url)
// e blocos especiais numa linha própria:
//   [[imoveis bairro="Três Rios do Norte" tipo="casa-geminada" max=600000 n=3]]  -> cards do catálogo
//   [[calculadora]]                                                              -> calculadora de custos da compra
//   [[whats Quero ver casas no Três Rios do Norte]]                              -> botão de WhatsApp com a mensagem
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const ancora = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function inline(s) {
  let t = esc(s);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, url) => {
    const externo = /^https?:\/\//.test(url) && !url.includes('andersoncostaimoveis.com.br');
    return `<a href="${url}"${externo ? ' target="_blank" rel="noopener"' : ''}>${txt}</a>`;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  return t;
}

function atributos(s) {
  const o = {};
  for (const m of s.matchAll(/(\w+)=("([^"]*)"|(\S+))/g)) o[m[1]] = m[3] ?? m[4];
  return o;
}

// Devolve blocos: { tipo: 'html', html } | { tipo: 'imoveis', filtro } | { tipo: 'calculadora' } | { tipo: 'whats', texto }
// e o sumário (h2) para o índice do artigo.
export function renderizar(md) {
  const linhas = String(md || '').replace(/\r/g, '').split('\n');
  const blocos = [];
  const sumario = [];
  let html = [];
  const fechar = () => { if (html.length) { blocos.push({ tipo: 'html', html: html.join('\n') }); html = []; } };
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    const t = l.trim();
    if (!t) { i++; continue; }
    const esp = t.match(/^\[\[(\w+)\s*(.*?)\]\]$/);
    if (esp) {
      fechar();
      const [, nome, resto] = esp;
      if (nome === 'imoveis') blocos.push({ tipo: 'imoveis', filtro: atributos(resto) });
      else if (nome === 'calculadora') blocos.push({ tipo: 'calculadora' });
      else if (nome === 'whats') blocos.push({ tipo: 'whats', texto: resto.trim() });
      i++; continue;
    }
    const h = t.match(/^(#{2,3})\s+(.+)$/);
    if (h) {
      const nivel = h[1].length, texto = h[2].trim(), id = ancora(texto);
      if (nivel === 2) sumario.push({ id, texto });
      html.push(`<h${nivel} id="${id}">${inline(texto)}</h${nivel}>`);
      i++; continue;
    }
    if (t.startsWith('|')) {
      const tab = [];
      while (i < linhas.length && linhas[i].trim().startsWith('|')) { tab.push(linhas[i].trim()); i++; }
      const cel = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const cab = cel(tab[0]);
      const corpo = tab.slice(tab[1] && /^\|?\s*:?-{2,}/.test(tab[1]) ? 2 : 1).map(cel);
      const num = (c) => /^(R\$\s?)?[\d.,]+(\s?(%|m²|mil))?$/.test(c);
      html.push(`<div class="art-tabela"><table><thead><tr>${cab.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${corpo.map((r) => `<tr>${r.map((c) => `<td${num(c) ? ' class="num"' : ''}>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^[-*]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) {
      const ord = /^\d/.test(t);
      const itens = [];
      while (i < linhas.length && (ord ? /^\d+[.)]\s+/ : /^[-*]\s+/).test(linhas[i].trim())) { itens.push(linhas[i].trim().replace(/^([-*]|\d+[.)])\s+/, '')); i++; }
      html.push(`<${ord ? 'ol' : 'ul'}>${itens.map((x) => `<li>${inline(x)}</li>`).join('')}</${ord ? 'ol' : 'ul'}>`);
      continue;
    }
    if (t.startsWith('>')) {
      const q = [];
      while (i < linhas.length && linhas[i].trim().startsWith('>')) { q.push(linhas[i].trim().replace(/^>\s?/, '')); i++; }
      html.push(`<blockquote><p>${inline(q.join(' '))}</p></blockquote>`);
      continue;
    }
    const p = [];
    while (i < linhas.length && linhas[i].trim() && !/^(#{2,3}\s|\||[-*]\s|\d+[.)]\s|>|\[\[)/.test(linhas[i].trim())) { p.push(linhas[i].trim()); i++; }
    html.push(`<p>${inline(p.join(' '))}</p>`);
  }
  fechar();
  return { blocos, sumario };
}

// Texto puro (para contar palavras, llms.txt e descrição)
export const textoPuro = (md) => String(md || '').replace(/\[\[[^\]]*\]\]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*_>|`-]/g, ' ').replace(/\s+/g, ' ').trim();
