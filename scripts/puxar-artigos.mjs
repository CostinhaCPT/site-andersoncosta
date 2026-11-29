// Puxa os artigos publicados do Supabase e grava data/artigos.json antes do build.
// Só o que o RLS libera para o público (status publicado).
import { writeFileSync, readFileSync } from 'node:fs';

const URL = 'https://ngvnlaxtstjqmsoillne.supabase.co';
const KEY = 'sb_publishable_Qy7wHs1xWDTsxJig2YztuQ_K3-drJXm';
const DESTINO = new globalThis.URL('../data/artigos.json', import.meta.url);
const campos = 'slug,titulo,resumo,resposta,corpo,categoria,bairro,cidade,palavra_chave,capa,faq,fontes,relacionados,whatsapp_msg,status,publicado_em,revisado_em,atualizado_em';

const r = await fetch(`${URL}/rest/v1/artigos?select=${campos}&status=eq.publicado&order=publicado_em.desc`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
if (!r.ok) {
  // Sem a tabela ou sem rede: mantém o arquivo atual (o blog nunca derruba o build do site)
  console.error('Artigos: Supabase respondeu', r.status, (await r.text()).slice(0, 200));
  process.exit(0);
}
const dados = await r.json();
const json = JSON.stringify(dados, null, 1);
let anterior = '';
try { anterior = readFileSync(DESTINO, 'utf8'); } catch {}
writeFileSync(DESTINO, json);
console.log(`${dados.length} artigos publicados${anterior === json ? ' (sem mudanças)' : ''}`);
