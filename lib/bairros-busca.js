// Bairros para os filtros do site: opções com cidade e contagem, e busca que tolera acento e erro de digitação.
const JARAGUA = 'jaragua-do-sul';
export const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Aproxima a pronúncia para nomes de origem alemã e polonesa (Czerniewicz, Lenzi, Bomplandt)
const som = (s) => semAcento(s).replace(/tsch|tch|cz|ch|sh|x/g, 'x').replace(/w/g, 'v').replace(/y/g, 'i').replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck|qu|c(?=[aou])|k/g, 'k').replace(/(.)\1+/g, '$1').replace(/z\b/g, 's').replace(/h/g, '');
// Distância de edição com limite (para quando passa do teto)
function distancia(a, b, teto) {
  if (Math.abs(a.length - b.length) > teto) return teto + 1;
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const at = [i]; let menor = i;
    for (let j = 1; j <= b.length; j++) {
      at[j] = Math.min(ant[j] + 1, at[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (at[j] < menor) menor = at[j];
    }
    if (menor > teto) return teto + 1;
    ant = at;
  }
  return ant[b.length];
}
const tolerancia = (n) => (n < 4 ? 0 : n < 7 ? 1 : 2);
// Nota da busca: 0 é o melhor; null não combina
export function nota(texto, op) {
  const q = semAcento(texto); if (!q) return 0;
  const nome = semAcento(op.nome);
  if (nome.startsWith(q)) return 0;
  if (nome.split(' ').some((p) => p.startsWith(q))) return 1;
  // A cidade só conta fora de Jaraguá: "guaramirim" lista os bairros de lá; "jaragua" fica nos bairros com esse nome
  if (nome.includes(q) || (op.cidadeSlug !== JARAGUA && q.length >= 4 && semAcento(op.cidade).includes(q))) return 2;
  const qs = som(q), t = tolerancia(qs.length);
  if (!t) return null;
  const partes = [som(nome), ...som(nome).split(' ')];
  let melhor = null;
  for (const p of partes) {
    const d = Math.min(distancia(qs, p, t), distancia(qs, p.slice(0, qs.length), t));
    if (d <= t && (melhor === null || d < melhor)) melhor = d;
  }
  return melhor === null ? null : 3 + melhor;
}
// Os parecidos (erro de digitação) só aparecem quando nada combina direto
export function buscar(opcoes, texto) {
  if (!semAcento(texto)) return opcoes;
  let r = opcoes.map((o) => [o, nota(texto, o)]).filter(([, n]) => n !== null);
  if (r.some(([, n]) => n <= 2)) r = r.filter(([, n]) => n <= 2);
  return r.sort((a, b) => a[1] - b[1] || a[0].nome.localeCompare(b[0].nome, 'pt-BR')).map(([o]) => o);
}
// Uma opção por bairro e cidade. Bairro com o mesmo nome em duas cidades ganha a chave "bairro.cidade";
// a chave só com o bairro (links antigos) continua valendo para todas as cidades.
export function opcoesBairros(lista) {
  const m = new Map(), cidades = new Map();
  for (const i of lista) {
    if (!i.bairroSlug) continue;
    const k = i.bairroSlug + '.' + (i.cidadeSlug || '');
    if (!m.has(k)) m.set(k, { slug: i.bairroSlug, cidadeSlug: i.cidadeSlug || '', nome: i.bairro, cidade: i.cidade || '', total: 0 });
    m.get(k).total++;
    cidades.set(i.bairroSlug, (cidades.get(i.bairroSlug) || new Set()).add(i.cidadeSlug));
  }
  return [...m.values()].map((o) => {
    const repetido = cidades.get(o.slug).size > 1;
    return { ...o, chave: repetido ? o.slug + '.' + o.cidadeSlug : o.slug, mostraCidade: repetido || (!!o.cidadeSlug && o.cidadeSlug !== JARAGUA && !semAcento(o.nome).includes(semAcento(o.cidade))) };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.cidade.localeCompare(b.cidade, 'pt-BR'));
}
export const casaBairro = (i, chaves) => !chaves.length || chaves.some((k) => k === i.bairroSlug || k === i.bairroSlug + '.' + i.cidadeSlug);
