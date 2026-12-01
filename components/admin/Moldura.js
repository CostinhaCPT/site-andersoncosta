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
    const copiar = () => {
      doc.head.querySelectorAll('[data-copia]').forEach((n) => n.remove());
      document.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => { const c = n.cloneNode(true); c.setAttribute('data-copia', ''); doc.head.appendChild(c); });
    };
    copiar();
    const obs = new MutationObserver(copiar); obs.observe(document.head, { childList: true });
    setCorpo(doc.body);
    const ro = new ResizeObserver(() => setAltura(doc.documentElement.scrollHeight));
    ro.observe(doc.body);
    return () => { obs.disconnect(); ro.disconnect(); };
  }, []);
  return (
    <div className="adm-moldura-ext" style={{ maxWidth: largura || '100%' }}>
      <iframe ref={ref} title="Prévia da página" className="adm-moldura-frame" style={{ height: altura }} />
      {corpo && createPortal(children, corpo)}
    </div>
  );
}
