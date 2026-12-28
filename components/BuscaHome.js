'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { evento } from '@/lib/whats';
import CampoValor from './CampoValor';
import BairrosMulti from './BairrosMulti';
// Busca da primeira tela: tipo, um ou mais bairros (com busca) e valor de/até (digitado), que abrem o catálogo já filtrado.
export default function BuscaHome({ tipos, bairros }) {
  const router = useRouter();
  const [f, setF] = useState({ tipo: '', bairro: [], de: '', ate: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ir = (e) => {
    e.preventDefault();
    const p = new URLSearchParams(); Object.entries(f).forEach(([k, v]) => { const x = Array.isArray(v) ? v.join(',') : v; if (x) p.set(k, x); });
    evento('busca_home', { ...f, bairro: f.bairro.join(',') });
    router.push('/imoveis/' + (p.toString() ? '?' + p : ''));
  };
  return (
    <form className="busca" onSubmit={ir} role="search">
      <label className="busca-campo"><span>Tipo</span>
        <select value={f.tipo} onChange={set('tipo')}><option value="">Todos</option>{tipos.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>
      </label>
      <BairrosMulti variante="campo" opcoes={bairros} escolhidos={f.bairro} aoMudar={(a) => setF((x) => ({ ...x, bairro: a }))} />
      <div className="busca-campo busca-valor" role="group" aria-label="Valor">
        <span>Valor</span>
        <div className="valor-duplo">
          <CampoValor valor={f.de} aoMudar={(v) => setF((x) => ({ ...x, de: v }))} rotulo="Valor de, em milhares de reais" dica="De" />
          <i aria-hidden="true">a</i>
          <CampoValor valor={f.ate} aoMudar={(v) => setF((x) => ({ ...x, ate: v }))} rotulo="Valor até, em milhares de reais" dica="Até" />
        </div>
      </div>
      <button className="busca-ir" type="submit">Ver imóveis</button>
    </form>
  );
}
