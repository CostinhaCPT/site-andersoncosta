'use client';
// Calculadora de custos da compra (ITBI, escritura e registro) para os artigos do blog.
// Mesma regra da análise de compra das fichas de imóvel (lib/custos.js).
import { useState } from 'react';
import { custosCompra, CUSTOS_ATUALIZADO } from '@/lib/custos';
import { TETO_SFH } from '@/lib/financiamento';
import { brl } from '@/lib/format';
import { abrirWhats } from '@/lib/whats';

const numero = (s) => Number(String(s).replace(/\D/g, '')) || 0;

export default function CalculadoraCustos({ precoInicial = 500000 }) {
  const [preco, setPreco] = useState(String(precoInicial));
  const [forma, setForma] = useState('fin');
  const [entrada, setEntrada] = useState(30);
  const [primeiro, setPrimeiro] = useState('nao');
  const v = numero(preco);
  const fin = forma === 'fin' ? Math.round(v * (1 - entrada / 100)) : 0;
  const podeSfh = v > 0 && v <= TETO_SFH;
  const r = v > 0 ? custosCompra({ preco: v, cidade: 'Jaraguá do Sul', financiado: fin, primeiroSfh: podeSfh && primeiro === 'sim' }) : null;
  return (
    <div className="art-calc">
      <h3>Calcule os custos da sua compra</h3>
      <div className="art-calc-campos">
        <label><span>Valor do imóvel</span>
          <input inputMode="numeric" value={v ? v.toLocaleString('pt-BR') : ''} onChange={(e) => setPreco(e.target.value)} placeholder="500.000" />
        </label>
        <label><span>Forma de compra</span>
          <select value={forma} onChange={(e) => setForma(e.target.value)}><option value="fin">Financiada</option><option value="vista">À vista</option></select>
        </label>
        {forma === 'fin' && <label><span>Entrada</span>
          <select value={entrada} onChange={(e) => setEntrada(Number(e.target.value))}>{[20, 25, 30, 40, 50].map((p) => <option key={p} value={p}>{p}%</option>)}</select>
        </label>}
        {forma === 'fin' && podeSfh && <label><span>Primeiro imóvel residencial?</span>
          <select value={primeiro} onChange={(e) => setPrimeiro(e.target.value)}><option value="nao">Não</option><option value="sim">Sim</option></select>
        </label>}
      </div>
      {r && (
        <div className="art-calc-res">
          {r.itens.map((x) => <div key={x.id} className="linha"><span>{x.nome}</span><b className="num">{brl(Math.round(x.valor))}</b></div>)}
          <div className="linha total"><span>Total além do preço</span><b className="num">{brl(Math.round(r.total))}</b></div>
          {forma === 'fin' && <div className="linha"><span>Entrada + custos (dinheiro que sai do bolso)</span><b className="num">{brl(Math.round(v - fin + r.total))}</b></div>}
          <p className="nota">Estimativa pela tabela de emolumentos do TJSC ({CUSTOS_ATUALIZADO}) e ITBI de 2% de Jaraguá do Sul. Não inclui tarifas do banco, avaliação do imóvel, seguros, certidões nem honorários.{r.desconto ? ' Com o desconto de 50% nos emolumentos da primeira compra residencial pelo SFH.' : ''}</p>
          <button type="button" className="btn btn-whats" onClick={() => abrirWhats(`Olá, Anderson! Fiz a conta dos custos para um imóvel de ${brl(v)} e quero conversar.`, { origem: 'blog_calculadora' })}>Quero a conta do meu caso no WhatsApp</button>
        </div>
      )}
    </div>
  );
}
