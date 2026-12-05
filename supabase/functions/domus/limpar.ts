// Tratamento das fotos dos parceiros: tira a marca d'água da Domus (com autorização) e faz o tratamento de luz e cor.
// A marca foi medida em ~900 fotos: logo branco semitransparente no centro, largura de 22,36% da foto
// (variante grande "DOMUS": 50,2%). Aqui ela é localizada, a mistura é desfeita (inverso do alpha) e os traços
// mais fortes são preenchidos pela vizinhança. Depois, realce de níveis, meios-tons e cor.
import { decode, Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts";

const B64_T1 = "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";
const B64_T2 = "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";
type Tpl = { w: number; h: number; a: Float32Array; ink: number; frac: number; dy: number; thr: number; kmax: number };
let TPLS: Tpl[] | null = null;
async function carregar(b64: string, ink: number, frac: number, dy: number, thr: number, kmax: number): Promise<Tpl> {
  const img = (await decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))) as Image;
  const px = img.bitmap as Uint8ClampedArray, a = new Float32Array(img.width * img.height);
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4] / 255;
  return { w: img.width, h: img.height, a, ink, frac, dy, thr, kmax };
}
async function modelos() {
  if (!TPLS) TPLS = [await carregar(B64_T1, 322, 0.2236, -0.0054, 0.18, 1.6), await carregar(B64_T2, 723, 0.502, 0, 0.25, 2.0)];
  return TPLS;
}
// amostra bilinear do molde redimensionado por s, deslocado (ox, oy) em relação ao canto
function amostrar(t: Tpl, s: number, w: number, h: number, ox = 0, oy = 0) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = (x - ox) / s, sy = (y - oy) / s;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    if (x0 < 0 || y0 < 0 || x0 + 1 >= t.w || y0 + 1 >= t.h) continue;
    const i = y0 * t.w + x0;
    out[y * w + x] = (t.a[i] * (1 - fx) + t.a[i + 1] * fx) * (1 - fy) + (t.a[i + t.w] * (1 - fx) + t.a[i + t.w + 1] * fx) * fy;
  }
  return out;
}
// passa-alta: valor menos a média numa janela (2r+1)
function passaAlta(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = src[y * w + x] - s / n; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  return out;
}
function ncc(a: Float32Array, b: Float32Array, mask?: Uint8Array) {
  let sa = 0, sb = 0, n = 0;
  for (let i = 0; i < a.length; i++) if (!mask || mask[i]) { sa += a[i]; sb += b[i]; n++; }
  const ma = sa / n, mb = sb / n; let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) if (!mask || mask[i]) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return ab / Math.sqrt(aa * bb + 1e-9);
}
function cinza(px: Uint8ClampedArray, W: number, x0: number, y0: number, w: number, h: number) {
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * W + x0 + x) * 4; g[y * w + x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; }
  return g;
}
// Localiza a marca em três níveis: 1/4 da resolução (escala 62% a 138%), 1/2 e resolução cheia
function reduzir(g: Float32Array, w: number, h: number, f: number) {
  const sw = Math.floor(w / f), sh = Math.floor(h / f), o = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += g[(y * f + j) * w + x * f + i]; o[y * sw + x] = s / (f * f); }
  return { o: passaAlta(o, sw, sh, 4), sw, sh };
}
function testar(hp: { o: Float32Array; sw: number; sh: number }, t: Tpl, s: number, cx: number, cy: number) {
  // cx, cy: posição do canto do molde em pixels do nível
  const tw = Math.round(t.w * s), th = Math.round(t.h * s);
  if (cx < 0 || cy < 0 || cx + tw > hp.sw || cy + th > hp.sh || tw < 8) return -1;
  const jan = new Float32Array(tw * th);
  for (let y = 0; y < th; y++) jan.set(hp.o.subarray((cy + y) * hp.sw + cx, (cy + y) * hp.sw + cx + tw), y * tw);
  return ncc(jan, passaAlta(amostrar(t, s, tw, th), tw, th, 4));
}
function localizar(img: Image, t: Tpl) {
  const W = img.width, H = img.height, px = img.bitmap as Uint8ClampedArray;
  const base = (W * t.frac) / t.ink;
  const rw = Math.min(W, Math.round(t.w * base * 1.5 + W * 0.08)), rh = Math.min(H, Math.round(t.h * base * 1.5 + W * 0.08));
  const rx = Math.max(0, Math.round(W / 2 - rw / 2)), ry = Math.max(0, Math.min(H - rh, Math.round(H / 2 + t.dy * W - rh / 2)));
  const g = cinza(px, W, rx, ry, rw, rh);
  const n4 = reduzir(g, rw, rh, 4), n2 = reduzir(g, rw, rh, 2);
  const ccx = W / 2 - rx, ccy = H / 2 + t.dy * W - ry;
  // nível 1/4: todas as escalas, deslocamento até 3% da largura
  const cand: { c: number; s: number; x: number; y: number }[] = [];
  for (let k = 0.62; k <= 1.38; k += 0.03) {
    const s = base * k, raio = Math.ceil((W * 0.03) / 4);
    let m = { c: -1, s, x: 0, y: 0 };
    for (let oy = -raio; oy <= raio; oy++) for (let ox = -raio; ox <= raio; ox++) {
      const x = Math.round((ccx - (t.w * s) / 2) / 4 + ox), y = Math.round((ccy - (t.h * s) / 2) / 4 + oy);
      const c = testar(n4, t, s / 4, x, y); if (c > m.c) m = { c, s, x: x * 4, y: y * 4 };
    }
    cand.push(m);
  }
  cand.sort((a, b) => b.c - a.c);
  // nível 1/2: as 3 melhores, escala ±1,5%, deslocamento ±3
  let m2 = { c: -1, s: base, x: 0, y: 0 };
  for (const c0 of cand.slice(0, 3)) for (const ds of [0.985, 1, 1.015]) for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) {
    const s = c0.s * ds, x = Math.round(c0.x / 2) + ox, y = Math.round(c0.y / 2) + oy;
    const c = testar(n2, t, s / 2, x, y); if (c > m2.c) m2 = { c, s, x: rx + x * 2, y: ry + y * 2 };
  }
  // resolução cheia: escala ±0,5%, deslocamento ±2 px
  const tw = Math.round(t.w * m2.s) + 8, th = Math.round(t.h * m2.s) + 8;
  let fino = { c: -1, a: new Float32Array(0), x: 0, y: 0, w: tw, h: th };
  for (const ds of [0.995, 1, 1.005]) for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
    const x0 = m2.x + ox - 4, y0 = m2.y + oy - 4;
    if (x0 < 0 || y0 < 0 || x0 + tw > W || y0 + th > H) continue;
    const a = amostrar(t, m2.s * ds, tw, th, 4, 4);
    const c = ncc(passaAlta(cinza(px, W, x0, y0, tw, th), tw, th, 4), passaAlta(a, tw, th, 4));
    if (c > fino.c) fino = { c, a, x: x0, y: y0, w: tw, h: th };
  }
  return fino;
}
// Preenche os pixels marcados pela média dos vizinhos (difusão), partindo do valor atual
function preencher(rgb: Float32Array, w: number, h: number, m: Uint8Array, voltas = 120) {
  for (let v = 0; v < voltas; v++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!m[i]) continue;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (rgb[(i - 1) * 3 + c] + rgb[(i + 1) * 3 + c] + rgb[(i - w) * 3 + c] + rgb[(i + w) * 3 + c]) / 4;
  }
}
function aplicar(img: Image, f: { a: Float32Array; x: number; y: number; w: number; h: number }, kmax: number, nucleo: number) {
  const W = img.width, px = img.bitmap as Uint8ClampedArray, { a, x: X, y: Y, w, h } = f, n = w * h;
  const reg = new Float32Array(n * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((Y + y) * W + X + x) * 4, j = (y * w + x) * 3; reg[j] = px[i]; reg[j + 1] = px[i + 1]; reg[j + 2] = px[i + 2]; }
  const anel = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > 0.02) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const yy = y + j, xx = x + i; if (yy >= 0 && xx >= 0 && yy < h && xx < w) anel[yy * w + xx] = 1; }
  const hpA = passaAlta(a, w, h, 3);
  let melhor = { c: 1e9, k: 0 };
  for (let k = 0; k <= kmax; k += 0.04) {
    const g = new Float32Array(n);
    for (let i = 0; i < n; i++) { const al = Math.min(0.96, a[i] * k); const v = (0.299 * reg[i * 3] + 0.587 * reg[i * 3 + 1] + 0.114 * reg[i * 3 + 2] - 255 * al) / (1 - al); g[i] = Math.max(0, Math.min(255, v)); }
    const c = Math.abs(ncc(passaAlta(g, w, h, 3), hpA, anel));
    if (c < melhor.c) melhor = { c, k };
  }
  const k = melhor.k, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const al = Math.min(0.96, a[i] * k); for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.max(0, Math.min(255, (reg[i * 3 + c] - 255 * al) / (1 - al))); }
  // núcleo dos traços e borda: preenchidos pela vizinhança; em área lisa, o traço inteiro
  const forte = new Uint8Array(n), todo = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, al = a[i] * k, borda = (a[i] * k > 0.04) !== (a[i - 1] * k > 0.04) || (a[i] * k > 0.04) !== (a[i + 1] * k > 0.04) || (a[i] * k > 0.04) !== (a[i - w] * k > 0.04) || (a[i] * k > 0.04) !== (a[i + w] * k > 0.04);
    if (al > nucleo || borda) forte[i] = 1;
    if (al > 0.05 || a[i - 1] * k > 0.05 || a[i + 1] * k > 0.05 || a[i - w] * k > 0.05 || a[i + w] * k > 0.05) todo[i] = 1;
  }
  preencher(out, w, h, forte, 80);
  const cheio = out.slice(); preencher(cheio, w, h, todo, 120);
  // textura local (sobre o preenchido): liso usa o preenchido, com aresta mantém a inversão
  const gc = new Float32Array(n); for (let i = 0; i < n; i++) gc[i] = 0.299 * cheio[i * 3] + 0.587 * cheio[i * 3 + 1] + 0.114 * cheio[i * 3 + 2];
  const grad = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; grad[i] = Math.abs(gc[i + 1] - gc[i - 1]) + Math.abs(gc[i + w] - gc[i - w]); }
  const tex = passaAlta(grad, w, h, 6); for (let i = 0; i < n; i++) tex[i] = grad[i] - tex[i]; // média local do gradiente
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, wt = Math.max(0, Math.min(1, (tex[i] - 10) / 22)), p = ((Y + y) * W + X + x) * 4;
    for (let c = 0; c < 3; c++) px[p + c] = wt * out[i * 3 + c] + (1 - wt) * cheio[i * 3 + c];
  }
  return k;
}
/** Remove a marca d'água da Domus, se houver. Devolve o que achou. */
export async function tirarMarca(img: Image) {
  const achados: string[] = [];
  for (const [i, t] of (await modelos()).entries()) {
    const f = localizar(img, t);
    if (f.c > t.thr) { const k = aplicar(img, f, t.kmax, i === 0 ? 0.45 : 0.9); if (k > 0.1) achados.push(`${i === 0 ? "logo" : "letreiro"} ${f.c.toFixed(2)}`); }
  }
  return achados;
}
/** Realce aprovado pelo Anderson (12/11/2026), com balanço de branco suave e brilho de interior claro. */
export function realcar(img: Image) {
  const px = img.bitmap as Uint8ClampedArray, n = px.length / 4;
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < px.length; i += 4) { sr += px[i]; sg += px[i + 1]; sb += px[i + 2]; }
  const m = (sr + sg + sb) / 3 / n, cr = 1 + 0.35 * (m / (sr / n) - 1), cg = 1 + 0.35 * (m / (sg / n) - 1), cb = 1 + 0.35 * (m / (sb / n) - 1);
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) { const l = Math.min(255, (px[i] * cr * 77 + px[i + 1] * cg * 150 + px[i + 2] * cb * 29) / 256) | 0; hist[l]++; }
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.003) { lo = Math.min(v, 40); break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.003) { hi = v; break; } }
  if (hi < lo + 80) hi = lo + 80;
  acc = 0; let med = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n / 2) { med = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); break; } }
  const g = med > 0.02 ? Math.min(1, Math.max(0.62, Math.log(0.58) / Math.log(med))) : 1;
  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) { let x = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); x = Math.pow(x, g); x -= 0.2 * Math.max(0, x - 0.85) ** 2; x = 0.5 + (x - 0.5) * 1.04; lut[v] = Math.min(255, Math.max(0, x * 255)); }
  for (let i = 0; i < px.length; i += 4) {
    const r = lut[Math.min(255, px[i] * cr) | 0], gg = lut[Math.min(255, px[i + 1] * cg) | 0], b = lut[Math.min(255, px[i + 2] * cb) | 0];
    const l = 0.299 * r + 0.587 * gg + 0.114 * b, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), s = mx > 0 ? (mx - mn) / mx : 0;
    const k = 1 + 0.22 * (1 - s); // vibrância: satura mais o que está pouco saturado
    px[i] = l + (r - l) * k; px[i + 1] = l + (gg - l) * k; px[i + 2] = l + (b - l) * k;
  }
  return img;
}
