// Artigos do blog: escritos e aprovados no painel (Supabase, tabela artigos), puxados no build para data/artigos.json.
import dados from '@/data/artigos.json';
import { imoveis } from '@/lib/imoveis';
import { textoPuro } from '@/lib/markdown';

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const CATEGORIAS = {
  'custos-e-financiamento': 'Custos e financiamento',
  bairros: 'Bairros',
  mercado: 'Mercado e preços',
  'guia-de-compra': 'Guia de compra',
  regiao: 'Jaraguá e região',
  vender: 'Para quem vende',
};

export const artigos = dados
  .filter((a) => a.status === 'publicado' && a.slug && a.titulo)
  .sort((a, b) => String(b.publicado_em || '').localeCompare(String(a.publicado_em || '')));

export const porSlugA = (s) => artigos.find((a) => a.slug === s);
export const palavras = (a) => textoPuro(a.corpo).split(' ').filter(Boolean).length;
export const minutos = (a) => Math.max(2, Math.round(palavras(a) / 220));
export const dataBr = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }) : '');

// Imóveis do catálogo para um bloco [[imoveis ...]] ou para o fim do artigo
export function imoveisDoFiltro(f = {}, padrao = {}) {
  const o = { ...padrao, ...f };
  const n = Math.min(6, Number(o.n) || 3);
  const tipos = o.tipo ? String(o.tipo).split(',').map((t) => t.trim()) : null;
  const codigos = o.codigos ? String(o.codigos).split(',').map((c) => c.trim().toUpperCase()) : null;
  let l = imoveis.filter((i) => i.precoVisivel && i.preco);
  if (codigos) return codigos.map((c) => imoveis.find((i) => i.codigo === c)).filter(Boolean).slice(0, n);
  if (o.bairro) l = l.filter((i) => semAcento(i.bairro) === semAcento(o.bairro));
  if (o.cidade) l = l.filter((i) => semAcento(i.cidade) === semAcento(o.cidade));
  if (tipos) l = l.filter((i) => tipos.includes(i.tipoSlug));
  if (o.min) l = l.filter((i) => i.preco >= Number(o.min));
  if (o.max) l = l.filter((i) => i.preco <= Number(o.max));
  if (o.financia === 'sim') l = l.filter((i) => i.aceitaFinanciamento !== false);
  // Destaques primeiro, depois os mais novos
  return l.sort((a, b) => (b.destaque ? 1 : 0) - (a.destaque ? 1 : 0) || String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''))).slice(0, n);
}

export const relacionados = (a, n = 3) => {
  const fixos = (a.relacionados || []).map(porSlugA).filter(Boolean);
  const mesmos = artigos.filter((x) => x.slug !== a.slug && !fixos.includes(x) && (x.categoria === a.categoria || (a.bairro && x.bairro === a.bairro)));
  const resto = artigos.filter((x) => x.slug !== a.slug && !fixos.includes(x) && !mesmos.includes(x));
  return [...fixos, ...mesmos, ...resto].slice(0, n);
};
