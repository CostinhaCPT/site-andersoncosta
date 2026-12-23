'use client';
import { digitos } from '@/lib/valor';
// Valor digitado em milhares: quem digita 250 vê "R$ 250.000" (não há imóvel abaixo de R$ 100.000).
// Guarda em reais (ex.: "250000"), para a URL e o filtro continuarem iguais.
const emMil = (reais) => { const n = Number(digitos(reais)); return n ? String(Math.round(n / 1000)) : ''; };
const doDigitado = (txt) => {
  let d = digitos(txt);
  // Colou ou digitou o valor inteiro (ex.: 850000): já está em reais
  if (d.length >= 6 && d.endsWith('000')) d = d.slice(0, -3);
  return d ? String(Number(d.slice(0, 6)) * 1000) : '';
};
export default function CampoValor({ valor, aoMudar, rotulo, dica }) {
  const k = emMil(valor);
  const mostrado = k ? Number(k).toLocaleString('pt-BR') : '';
  return (
    <label className={'campo-valor' + (k ? ' cheio' : '')}>
      <span className="cv-pre" aria-hidden="true">R$</span>
      <input inputMode="numeric" autoComplete="off" aria-label={rotulo} placeholder={dica} value={mostrado}
        size={Math.max(mostrado.length || dica.length, 2)} onChange={(e) => aoMudar(doDigitado(e.target.value))} />
      <span className="cv-mil" aria-hidden="true">.000</span>
    </label>
  );
}
