'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { evento } from '@/lib/whats';
import { digitos, mostrar } from '@/lib/valor';
// Busca da primeira tela: tipo, bairro e valor de/até (digitado), que abrem o catálogo já filtrado.
export default function BuscaHome({ tipos, bairros }) {
  const router = useRouter();
  const [f, setF] = useState({ tipo: '', bairro: '', de: '', ate: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setValor = (k) => (e) => setF({ ...f, [k]: digitos(e.target.value) });
  const ir = (e) => {
    e.preventDefault();
    const p = new URLSearchParams(); Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    evento('busca_home', { ...f });
    router.push('/imoveis/' + (p.toString() ? '?' + p : ''));
  };
  return (
    <form className="busca" onSubmit={ir} role="search">
      <label className="busca-campo"><span>Tipo</span>
        <select value={f.tipo} onChange={set('tipo')}><option value="">Todos</option>{tipos.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>
      </label>
      <label className="busca-campo"><span>Bairro</span>
        <select value={f.bairro} onChange={set('bairro')}><option value="">Todos os bairros</option>{bairros.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>
      </label>
      <div className="busca-campo busca-valor" role="group" aria-label="Valor">
        <span>Valor</span>
        <div className="valor-duplo">
          <input inputMode="numeric" autoComplete="off" aria-label="Valor de" placeholder="De R$" value={mostrar(f.de)} onChange={setValor('de')} />
          <i aria-hidden="true">a</i>
          <input inputMode="numeric" autoComplete="off" aria-label="Valor até" placeholder="Até R$" value={mostrar(f.ate)} onChange={setValor('ate')} />
        </div>
      </div>
      <button className="busca-ir" type="submit">Ver imóveis</button>
    </form>
  );
}
