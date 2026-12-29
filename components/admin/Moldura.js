'use client';
// Prévia isolada num iframe: as regras de celular e computador do site valem pela largura do iframe,
// como na Duda. Copia as folhas de estilo da página e desenha o conteúdo com um portal do React.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export default function Moldura({ largura, children }) {
  const ref = useRef(null);
  const [corpo, setCorpo] = useState(null);
  const [altura, setAltura] = useState(800);
  useEffect(() => {
    const doc = ref.current?.contentDocument;
    if (!doc) return;
    doc.open(); doc.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"></body></html>'); doc.close();
    // Copia o CSS da página para dentro do iframe. Primeiro o texto das regras (funciona mesmo quando o
    // navegador não carrega <link> clonado num iframe sem endereço, como aconteceu no Brave); se uma folha
    // não deixa ler as regras, clona o <link> com o endereço completo.
    const copiar = () => {
      doc.head.querySelectorAll('[data-copia]').forEach((n) => n.remove());
      for (const folha of Array.from(document.styleSheets)) {
        let texto = null;
        try { texto = Array.from(folha.cssRules || []).map((r) => r.cssText).join('\n'); } catch (e) { texto = null; }
        if (texto) { const st = doc.createElement('style'); st.setAttribute('data-copia', ''); st.textContent = texto; doc.head.appendChild(st); }
        else if (folha.href) { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = folha.href; l.setAttribute('data-copia', ''); doc.head.appendChild(l); }
      }
    };
    copiar();
    let espera = null;
    const agendar = () => { clearTimeout(espera); espera = setTimeout(copiar, 120); };
    const obs = new MutationObserver(agendar); obs.observe(document.head, { childList: true, subtree: true });
    // Folhas que terminam de carregar depois (fontes, CSS do construtor) entram na prévia também
    const tempos = [400, 1500, 4000].map((t) => setTimeout(copiar, t));
    setCorpo(doc.body);
    const ro = new ResizeObserver(() => setAltura(doc.documentElement.scrollHeight));
    ro.observe(doc.body);
    return () => { obs.disconnect(); ro.disconnect(); clearTimeout(espera); tempos.forEach(clearTimeout); };
  }, []);
  return (
    <div className="adm-moldura-ext" style={{ maxWidth: largura || '100%' }}>
      <iframe ref={ref} title="Prévia da página" className="adm-moldura-frame" style={{ height: altura }} />
      {corpo && createPortal(children, corpo)}
    </div>
  );
}
