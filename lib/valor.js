// Filtro de valor "de / até" (busca da home e catálogo). Valores em reais, inteiros.
// Aceita também o parâmetro antigo "faixa" (links já compartilhados e anúncios).
const FAIXA_ANTIGA = { 'ate-850': ['', '850000'], '850-1000': ['850000', '1000000'], 'acima-1000': ['1000000', ''] };

/** Só os dígitos, sem zeros à esquerda. */
export const digitos = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 10);

/** "850000" -> "R$ 850.000" (vazio continua vazio). */
export const mostrar = (s) => { const d = digitos(s); return d ? 'R$ ' + Number(d).toLocaleString('pt-BR') : ''; };

/** Converte o parâmetro antigo "faixa" em de/até. */
export const deFaixa = (faixa) => FAIXA_ANTIGA[faixa] || null;

/** Confere se o imóvel entra no intervalo. Imóvel sem preço visível só aparece quando não há filtro. */
export function noIntervalo(i, de, ate) {
  const a = Number(digitos(de)) || 0, b = Number(digitos(ate)) || 0;
  if (!a && !b) return true;
  if (!i.preco || i.precoVisivel === false) return false;
  const [min, max] = a && b && a > b ? [b, a] : [a, b];
  return (!min || i.preco >= min) && (!max || i.preco <= max);
}
