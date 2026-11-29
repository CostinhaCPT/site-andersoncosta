import Link from 'next/link';
import { CATEGORIAS, minutos, dataBr } from '@/lib/artigos';
export default function CardArtigo({ a }) {
  return (
    <Link href={`/blog/${a.slug}/`} className="art-card">
      <span className="eyebrow">{CATEGORIAS[a.categoria] || 'Artigo'}</span>
      <h3>{a.titulo}</h3>
      <p>{a.resumo}</p>
      <span className="nota">{dataBr(a.revisado_em || a.publicado_em)} · {minutos(a)} min</span>
    </Link>
  );
}
