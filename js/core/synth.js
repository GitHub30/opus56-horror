// 効果音の合成。録音素材は使わず、すべて波形をここで計算する。
// 純粋関数だけなので、Node からも同じ波形を書き出して検査できる。

export const TAU = Math.PI * 2;

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---- フィルタ -------------------------------------------------------------

class Biquad {
  constructor(type, f, q, sr, gainDb = 0) {
    this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.set(type, f, q, gainDb);
  }
  set(type, f, q, gainDb = 0) {
    const w = TAU * clamp(f, 5, this.sr * 0.49) / this.sr;
    const c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { // peak
      const A = Math.pow(10, gainDb / 40);
      b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

function filt(buf, type, f, q, sr, g) {
  const b = new Biquad(type, f, q, sr, g);
  for (let i = 0; i < buf.length; i++) buf[i] = b.run(buf[i]);
  return buf;
}

function buf(sec, sr) { return new Float32Array(Math.max(1, Math.round(sec * sr))); }

function mix(dst, src, at = 0, g = 1) {
  const o = Math.round(at);
  for (let i = 0; i < src.length; i++) { const k = i + o; if (k >= 0 && k < dst.length) dst[k] += src[i] * g; }
  return dst;
}

export function normalize(b, peak = 0.9) {
  let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]));
  if (m > 1e-9) { const k = peak / m; for (let i = 0; i < b.length; i++) b[i] *= k; }
  return b;
}

function fade(b, sr, inS = 0.003, outS = 0.01) {
  const a = Math.min(b.length, Math.round(inS * sr)), z = Math.min(b.length, Math.round(outS * sr));
  for (let i = 0; i < a; i++) b[i] *= i / a;
  for (let i = 0; i < z; i++) b[b.length - 1 - i] *= i / z;
  return b;
}

function noise(n, r) { const b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = r() * 2 - 1; return b; }

function brown(n, r) {
  const b = new Float32Array(n); let y = 0;
  for (let i = 0; i < n; i++) { y = y * 0.998 + (r() * 2 - 1) * 0.06; b[i] = y; }
  return b;
}

// 共鳴の束を一発叩く(木・金属・骨など)
function modal(sr, sec, modes, excite) {
  const n = Math.round(sec * sr), out = new Float32Array(n);
  for (const [f, decay, amp] of modes) {
    const w = TAU * f / sr, k = Math.exp(-1 / (decay * sr));
    const a1 = 2 * k * Math.cos(w), a2 = -k * k, g = amp * (1 - k) * 2;
    let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) {
      const y = (i < excite.length ? excite[i] * g * 12 : 0) + a1 * y1 + a2 * y2;
      y2 = y1; y1 = y; out[i] += y;
    }
  }
  return out;
}

// ---- 検査機 ---------------------------------------------------------------

export function shutter(sr, seed = 1, len = 0.17) {
  const r = rng(seed), n = Math.round((len + 0.16) * sr), out = new Float32Array(n);
  // 光源を動かすサーボ。検査点へ移るたびに短く唸る。
  const m = Math.round(len * sr), f0 = lerp(180, 290, r()), f1 = f0 * lerp(1.1, 1.5, r());
  let ph = 0; const bp = new Biquad('bp', 1350, 1.4, sr), bp2 = new Biquad('bp', 520, 2, sr);
  for (let i = 0; i < m; i++) {
    const t = i / m, f = lerp(f0, f1, Math.sin(t * Math.PI));
    ph += f / sr; const saw = (ph % 1) * 2 - 1;
    const env = Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.6;
    const x = saw * 0.5 + (r() * 2 - 1) * 0.35;
    out[i] += (bp.run(x) * 0.5 + bp2.run(x) * 0.8) * env * 0.5;
  }
  // 電磁シャッター
  const ex = noise(Math.round(0.0012 * sr), r);
  mix(out, modal(sr, 0.06, [[2450, 0.006, 1], [3920, 0.004, 0.6], [860, 0.012, 0.8]], ex), m - 10, 0.9);
  mix(out, modal(sr, 0.05, [[2100, 0.005, 0.8], [640, 0.01, 0.6]], ex), m + 0.085 * sr, 0.35);
  return fade(normalize(out, 0.5), sr);
}

export function beep(sr, f = 1046, sec = 0.09) {
  const b = buf(sec, sr);
  for (let i = 0; i < b.length; i++) {
    const t = i / sr, e = Math.min(1, t / 0.004) * Math.exp(-t * 22);
    b[i] = (Math.sin(TAU * f * t) + 0.18 * Math.sin(TAU * f * 2 * t)) * e * 0.5;
  }
  return fade(b, sr, 0.001, 0.02);
}

// ボタンスイッチの物理音
export function clicker(sr, seed = 5) {
  const r = rng(seed), b = buf(0.09, sr), ex = noise(Math.round(0.001 * sr), r);
  mix(b, modal(sr, 0.05, [[1700, 0.004, 1], [3100, 0.003, 0.7], [420, 0.012, 0.5]], ex), 0, 0.8);
  mix(b, modal(sr, 0.04, [[2300, 0.003, 0.7], [3700, 0.002, 0.5]], ex), 0.045 * sr, 0.45);
  return normalize(b, 0.5);
}

// 18.9Hz で脈打つ機械の低音。つなぎ目なしでループできる長さにする。
export function hum(sr, cycles = 189) {
  const beat = 18.9, sec = cycles / beat, n = Math.round(sec * sr), out = new Float32Array(n);
  const r = rng(77), nz = brown(n, r); filt(nz, 'lp', 420, 0.6, sr); filt(nz, 'hp', 60, 0.7, sr);
  const xf = Math.round(0.5 * sr);
  for (let i = 0; i < xf; i++) { const t = i / xf; nz[i] = nz[i] * Math.sqrt(t) + nz[n - xf + i] * Math.sqrt(1 - t); }
  const q = (f) => Math.round(f * sec) / sec; // 周期をループ長に揃える
  const f1 = q(50), f2 = q(100), f3 = q(150), f4 = q(56.7);
  for (let i = 0; i < n; i++) {
    const t = i / sr, am = 0.66 + 0.34 * Math.sin(TAU * beat * t);
    out[i] = (Math.sin(TAU * f1 * t) * 0.34 + Math.sin(TAU * f2 * t + 0.4) * 0.2 + Math.sin(TAU * f3 * t) * 0.05 + Math.sin(TAU * f4 * t) * 0.3) * am * 0.55 + nz[i] * 0.5 * (0.8 + 0.2 * am);
  }
  // 末尾の重ね合わせ分は頭と連続しているのでそのまま使う
  return normalize(out.subarray(0, n - xf).slice(), 0.5);
}

// ---- 部屋の気配 -----------------------------------------------------------

export function footstep(sr, seed = 1, { weight = 1, creak = 0.3, wet = 0 } = {}) {
  const r = rng(seed), out = buf(0.75, sr);
  // かかと: 床板が沈む低い音
  const n1 = Math.round(0.12 * sr);
  const f0 = lerp(62, 82, r());
  for (let i = 0; i < n1; i++) { const t = i / sr; out[i] += Math.sin(TAU * (f0 + 60 * Math.exp(-t * 70)) * t) * Math.exp(-t * 34) * 0.95 * weight; }
  const ex = noise(Math.round(0.004 * sr), r); filt(ex, 'lp', 1800, 0.7, sr);
  mix(out, modal(sr, 0.25, [[118 + r() * 20, 0.03, 1], [211 + r() * 30, 0.02, 0.7], [388 + r() * 40, 0.012, 0.35]], ex), 0, 0.8);
  // 素足がつま先まで着く、柔らかい擦れ
  const d = Math.round(lerp(0.07, 0.11, r()) * sr), sl = noise(Math.round(0.1 * sr), r);
  filt(sl, 'bp', lerp(900, 1500, r()), 0.7, sr); filt(sl, 'lp', 3200, 0.6, sr);
  for (let i = 0; i < sl.length; i++) { const t = i / sl.length; sl[i] *= Math.sin(Math.PI * t) * (1 - t); }
  mix(out, sl, d, 0.42);
  if (wet) { const w = noise(Math.round(0.16 * sr), r); filt(w, 'bp', 2700, 1.6, sr); for (let i = 0; i < w.length; i++) { const t = i / w.length; w[i] *= Math.exp(-t * 7) * (r() < 0.6 ? 1 : 0.2); } mix(out, w, d * 0.6, 0.35 * wet); }
  // ときどき床が鳴る
  if (r() < creak) mix(out, creakGrain(sr, r, 0.32, lerp(240, 420, r()), 0.5), d + 0.05 * sr, 0.22);
  return fade(normalize(out, 0.8 * weight), sr, 0.001, 0.12);
}

// 軋み: 摩擦のひっかかり(stick-slip)を不規則な撃力の列で作り、木の共鳴に通す
function creakGrain(sr, r, sec, fBase, rough = 0.5) {
  const n = Math.round(sec * sr), ex = new Float32Array(n);
  let t = 0, i = 0;
  while (i < n) {
    const p = i / n, speed = Math.sin(Math.PI * Math.min(1, p * 1.04)) ** 0.7;
    const rate = lerp(18, 130, speed) * (1 + (r() - 0.5) * rough);
    ex[i] += (0.4 + 0.6 * r()) * speed * (r() < 0.5 ? 1 : -0.8);
    t = sr / rate; i += Math.max(8, Math.round(t));
  }
  const out = new Float32Array(n);
  for (const [k, q, a] of [[1, 24, 1], [1.52, 28, 0.8], [2.37, 30, 0.62], [3.9, 26, 0.42], [6.1, 20, 0.2]]) {
    const bp = new Biquad('bp', fBase * k, q, sr);
    for (let j = 0; j < n; j++) out[j] += bp.run(ex[j]) * a * 9;
  }
  return fade(out, sr, 0.01, 0.06);
}

export function doorOpen(sr, seed = 9) {
  const r = rng(seed), out = buf(5.2, sr);
  const ex = noise(Math.round(0.002 * sr), r);
  // ノブを回す → ラッチが外れる
  mix(out, modal(sr, 0.12, [[1240, 0.012, 0.7], [2210, 0.008, 0.6], [3480, 0.006, 0.3], [430, 0.02, 0.6]], ex), 0.05 * sr, 0.5);
  mix(out, modal(sr, 0.1, [[1580, 0.01, 0.6], [2800, 0.006, 0.4]], ex), 0.21 * sr, 0.28);
  mix(out, modal(sr, 0.3, [[310, 0.035, 1], [720, 0.02, 0.8], [1650, 0.01, 0.6], [96, 0.05, 0.9]], ex), 0.62 * sr, 0.95);
  // 蝶番: 途中でためらうように二度止まる
  const seg = [[0.85, 1.15, 330, 0.5], [2.15, 0.7, 395, 0.7], [3.1, 1.35, 300, 0.5]];
  for (const [at, len, f, ro] of seg) mix(out, creakGrain(sr, r, len, f * lerp(0.95, 1.05, r()), ro), at * sr, 0.5);
  // 部屋の空気が動く
  const air = brown(Math.round(4.2 * sr), r); filt(air, 'lp', 190, 0.6, sr);
  for (let i = 0; i < air.length; i++) air[i] *= smooth(i / (1.4 * sr)) * (1 - smooth((i - 2.6 * sr) / (1.5 * sr)));
  mix(out, air, 0.7 * sr, 0.35);
  return fade(normalize(out, 0.8), sr, 0.002, 0.3);
}

export function doorClose(sr, seed = 10) {
  const r = rng(seed), out = buf(2.4, sr);
  mix(out, creakGrain(sr, r, 0.9, 300, 0.5), 0, 0.35);
  const ex = noise(Math.round(0.006 * sr), r); filt(ex, 'lp', 1500, 0.7, sr);
  mix(out, modal(sr, 0.6, [[74, 0.09, 1.3], [142, 0.06, 1], [265, 0.04, 0.7], [610, 0.02, 0.4]], ex), 1.02 * sr, 1);
  const e2 = noise(Math.round(0.0015 * sr), r);
  mix(out, modal(sr, 0.12, [[1420, 0.012, 0.9], [2600, 0.008, 0.6]], e2), 1.05 * sr, 0.5);
  return fade(normalize(out, 0.8), sr, 0.01, 0.4);
}

export function knock(sr, seed = 3, times = 2) {
  const r = rng(seed), out = buf(0.24 * times + 0.4, sr);
  for (let k = 0; k < times; k++) {
    const ex = noise(Math.round(0.003 * sr), r); filt(ex, 'lp', 2600, 0.7, sr);
    mix(out, modal(sr, 0.3, [[168, 0.05, 1], [297, 0.035, 0.9], [463, 0.022, 0.7], [905, 0.012, 0.4], [1610, 0.006, 0.25]], ex), k * 0.235 * sr, 1 - k * 0.12);
  }
  return fade(normalize(out, 0.75), sr, 0.001, 0.1);
}

export function cloth(sr, seed = 4, sec = 0.7) {
  const r = rng(seed), n = Math.round(sec * sr), b = noise(n, r);
  filt(b, 'hp', 1100, 0.6, sr); filt(b, 'lp', 6200, 0.6, sr);
  let g = 0, tgt = 0;
  for (let i = 0; i < n; i++) {
    if (i % 260 === 0) tgt = r() ** 2.4;
    g += (tgt - g) * 0.006;
    const t = i / n; b[i] *= g * Math.sin(Math.PI * t) ** 0.7;
  }
  return fade(normalize(b, 0.45), sr, 0.02, 0.08);
}

// 首や指の関節
export function bones(sr, seed = 6, count = 6, spread = 0.5) {
  const r = rng(seed), out = buf(spread + 0.25, sr);
  for (let k = 0; k < count; k++) {
    const ex = noise(Math.round(lerp(0.0006, 0.002, r()) * sr), r);
    const f = lerp(700, 2100, r());
    const g = modal(sr, 0.09, [[f, 0.006, 1], [f * 1.63, 0.004, 0.8], [f * 2.7, 0.002, 0.5], [f * 0.42, 0.012, 0.6]], ex);
    mix(out, g, (k === 0 ? 0 : r() ** 1.3 * spread) * sr, lerp(0.35, 1, r()));
  }
  return fade(normalize(out, 0.8), sr, 0.0005, 0.05);
}

// 呼吸。幅の狭い息の雑音を、口腔の共鳴に通す
export function breath(sr, seed = 7, { inS = 1.25, hold = 0.22, outS = 1.75, rasp = 0.25, bright = 1 } = {}) {
  const r = rng(seed), total = inS + hold + outS + 0.1, n = Math.round(total * sr), out = new Float32Array(n);
  const src = noise(n, r);
  const F = [[560, 5, 0.9], [1180, 6, 0.8], [2350, 5, 0.55], [3500, 4, 0.3], [5400, 2.5, 0.12]];
  const bank = F.map(([f, q]) => new Biquad('bp', f, q, sr));
  const hp = new Biquad('hp', 170, 0.7, sr);
  let flut = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; let env = 0, shift = 1, tilt = 1;
    if (t < inS) { const p = t / inS; env = smooth(p * 1.7) * (1 - smooth((p - 0.78) / 0.22)) * 0.62; shift = lerp(1.08, 1.22, p); tilt = 1.25; }
    else if (t > inS + hold && t < inS + hold + outS) { const p = (t - inS - hold) / outS; env = smooth(p * 6) * (1 - p) ** 1.25; shift = lerp(0.98, 0.82, p); tilt = 0.8; }
    if (i % 64 === 0) for (let k = 0; k < F.length; k++) bank[k].set('bp', F[k][0] * shift, F[k][1]);
    flut = flut * 0.995 + (r() - 0.5) * 0.05;
    const g = 1 + rasp * (Math.sin(TAU * (27 + 9 * Math.sin(t * 3.1)) * t) > 0.3 ? 0.7 : -0.25) * (t > inS ? 1 : 0.25) + flut;
    let y = 0; const x = src[i];
    for (let k = 0; k < F.length; k++) y += bank[k].run(x) * F[k][2] * (k > 1 ? bright * tilt : 1);
    out[i] = hp.run(y) * env * g * 3;
  }
  return fade(normalize(out, 0.5), sr, 0.02, 0.08);
}

export function heartbeat(sr) {
  const b = buf(0.62, sr);
  const thump = (at, f, a, d) => { const o = Math.round(at * sr); for (let i = 0; i < 0.26 * sr; i++) { const t = i / sr; if (o + i < b.length) b[o + i] += Math.sin(TAU * (f + 34 * Math.exp(-t * 40)) * t) * Math.exp(-t * d) * Math.min(1, t / 0.006) * a; } };
  thump(0, 47, 1, 17); thump(0.27, 56, 0.66, 22);
  return fade(normalize(b, 0.85), sr, 0.002, 0.05);
}

// 濡れた、短い音(まばたき)
export function blink(sr, seed = 12) {
  const r = rng(seed), b = buf(0.16, sr);
  for (let k = 0; k < 7; k++) {
    const at = r() ** 1.4 * 0.08, f = lerp(1400, 3600, r()), o = Math.round(at * sr), g = lerp(0.2, 0.8, r());
    for (let i = 0; i < 0.02 * sr && o + i < b.length; i++) { const t = i / sr; b[o + i] += Math.sin(TAU * (f + 5200 * t * 6) * t) * Math.exp(-t * 330) * g; }
  }
  const s = noise(b.length, r); filt(s, 'bp', 2600, 1.2, sr);
  for (let i = 0; i < b.length; i++) b[i] += s[i] * Math.exp(-(i / sr) * 60) * 0.12;
  return fade(normalize(b, 0.5), sr, 0.0005, 0.03);
}

// ---- 印刷 -----------------------------------------------------------------

// 一行ぶんのドットインパクト音。density は 0..1 の配列(行の黒さ)
export function printLine(sr, density, seed = 1, sec = 0.13) {
  const r = rng(seed), n = Math.round((sec + 0.03) * sr), out = new Float32Array(n), m = Math.round(sec * sr);
  const step = Math.max(1, Math.round(sr / 880));
  for (let i = 0; i < m; i += step) {
    const d = density.length ? density[Math.min(density.length - 1, Math.floor(i / m * density.length))] : 0.2;
    if (r() < 0.12 + d * 0.88) out[i] += (0.5 + 0.5 * r()) * (0.25 + 0.75 * d);
  }
  const bank = [[1080, 5, 1], [2300, 5, 0.75], [3900, 4, 0.4], [420, 4, 0.5]].map(([f, q, a]) => [new Biquad('bp', f, q, sr), a]);
  const res = new Float32Array(n);
  for (let i = 0; i < n; i++) { let y = 0; for (const [b, a] of bank) y += b.run(out[i]) * a; res[i] = y * 5; }
  // 紙送り
  const w = noise(Math.round(0.03 * sr), r); filt(w, 'bp', 700, 1, sr); mix(res, w, m - 10, 0.12);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(res[i]));
  if (pk > 0.7) for (let i = 0; i < n; i++) res[i] *= 0.7 / pk;
  return fade(res, sr, 0.001, 0.01);
}

// ---- 衝撃 -----------------------------------------------------------------

// 悲鳴の「粗さ」(30〜150Hz の振幅変調)を持つ金属質の叫びと、低域の衝撃
export function shriek(sr, seed = 21, sec = 1.6) {
  const r = rng(seed), n = Math.round(sec * sr), out = new Float32Array(n);
  const voices = 7, ph = [], det = [];
  for (let k = 0; k < voices; k++) { ph.push(r()); det.push(lerp(0.86, 1.19, r())); }
  const F = [[980, 5, 1], [1850, 6, 1], [2950, 6, 0.9], [4200, 5, 0.6]].map(([f, q, a]) => [new Biquad('bp', f, q, sr), a, f]);
  const nz = noise(n, r); const nbp = new Biquad('bp', 3100, 0.8, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr, p = t / sec;
    const f = 520 * (1 + 0.55 * Math.exp(-t * 6)) * (1 + 0.05 * Math.sin(TAU * 7.3 * t)) * (1 - 0.35 * smooth((p - 0.5) / 0.5));
    let x = 0;
    for (let k = 0; k < voices; k++) { ph[k] += f * det[k] / sr; x += (ph[k] % 1) * 2 - 1; }
    x /= voices;
    if (i % 48 === 0) for (const v of F) v[0].set('bp', v[2] * (1 + 0.18 * Math.sin(TAU * 5.1 * t + v[2])), 5);
    let y = 0; for (const [b, a] of F) y += b.run(x) * a;
    const rough = 0.5 + 0.5 * Math.sin(TAU * (68 + 24 * Math.sin(TAU * 1.7 * t)) * t);
    const env = Math.min(1, t / 0.004) * Math.pow(1 - p, 1.15);
    out[i] = (Math.tanh(y * 5) * (0.35 + 0.65 * rough) * 0.8 + nbp.run(nz[i]) * 0.55 * Math.exp(-t * 5)) * env;
  }
  return fade(normalize(out, 0.95), sr, 0.0005, 0.12);
}

export function impact(sr, seed = 22, sec = 2.4) {
  const r = rng(seed), n = Math.round(sec * sr), out = new Float32Array(n);
  let p1 = 0; const nz = noise(n, r), lp = new Biquad('lp', 1400, 0.7, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = 38 + 92 * Math.exp(-t * 9); p1 += f / sr;
    if (i % 64 === 0) lp.set('lp', 180 + 6500 * Math.exp(-t * 13), 0.7);
    out[i] = Math.tanh(Math.sin(TAU * p1) * 2.2) * Math.exp(-t * 2.3) * 0.9 + lp.run(nz[i]) * Math.exp(-t * 7) * 1.1;
  }
  return fade(normalize(out, 0.95), sr, 0.0005, 0.3);
}

// 持続する不穏(ループ用)。半音のうなりを含む束
export function dread(sr, sec = 16, seed = 24) {
  const n = Math.round(sec * sr), out = new Float32Array(n), r = rng(seed);
  const q = (f) => Math.round(f * sec) / sec;
  const parts = [[41.2, 0.9], [43.65, 0.75], [61.74, 0.45], [87.31, 0.35], [92.5, 0.32], [130.8, 0.14], [138.6, 0.13], [277.2, 0.035], [293.7, 0.035]].map(([f, a]) => [q(f), a, r() * TAU, q(lerp(0.06, 0.2, r())), r() * TAU]);
  for (let i = 0; i < n; i++) {
    const t = i / sr; let y = 0;
    for (const [f, a, p, lf, lp] of parts) y += Math.sin(TAU * f * t + p) * a * (0.55 + 0.45 * Math.sin(TAU * lf * t + lp));
    out[i] = y;
  }
  return normalize(out, 0.6);
}

// 耳鳴り
export function tinnitus(sr, sec = 8) {
  const n = Math.round(sec * sr), out = new Float32Array(n), q = (f) => Math.round(f * sec) / sec;
  const a = q(6120), b = q(6124.5), c = q(8230);
  for (let i = 0; i < n; i++) { const t = i / sr; out[i] = Math.sin(TAU * a * t) * 0.5 + Math.sin(TAU * b * t) * 0.35 + Math.sin(TAU * c * t) * 0.15; }
  return normalize(out, 0.5);
}

// ---- かごめかごめ(オルゴール) -------------------------------------------

// ---- 朝 -------------------------------------------------------------------

export function bird(sr, seed = 31) {
  const r = rng(seed), out = buf(1.5, sr); let at = 0.02;
  const n = 2 + Math.floor(r() * 4), base = lerp(3200, 4700, r());
  for (let k = 0; k < n; k++) {
    const len = lerp(0.05, 0.14, r()), f0 = base * lerp(0.85, 1.2, r()), f1 = f0 * lerp(0.75, 1.3, r()), o = Math.round(at * sr);
    let ph = 0;
    for (let i = 0; i < len * sr && o + i < out.length; i++) {
      const p = i / (len * sr), f = lerp(f0, f1, p) * (1 + 0.03 * Math.sin(TAU * 38 * p)); ph += f / sr;
      out[o + i] += Math.sin(TAU * ph) * Math.sin(Math.PI * p) ** 0.8 * 0.6;
    }
    at += len + lerp(0.04, 0.16, r());
  }
  return fade(normalize(out, 0.5), sr, 0.002, 0.05);
}

// ---- 残響 -----------------------------------------------------------------

// 小さな部屋(プレイヤーの部屋の広さを想定)。左右で別の乱数にして広がりを作る
export function roomIR(sr, { sec = 0.55, damp = 3200, pre = 0.006, seed = 41 } = {}) {
  const n = Math.round(sec * sr), L = new Float32Array(n), R = new Float32Array(n);
  [L, R].forEach((b, c) => {
    const r = rng(seed + c * 97), o = Math.round(pre * sr), lp = new Biquad('lp', damp, 0.6, sr);
    for (let i = o; i < n; i++) {
      const t = (i - o) / sr;
      if (i % 128 === 0) lp.set('lp', damp * Math.exp(-t * 3.2) + 350, 0.6);
      b[i] = lp.run(r() * 2 - 1) * Math.exp(-t * (6.9 / sec));
    }
    for (let k = 0; k < 9; k++) { const at = o + Math.round((0.002 + r() * 0.03) * sr); if (at < n) b[at] += (r() < 0.5 ? -1 : 1) * lerp(0.3, 0.8, r()); }
    let e = 0; for (let i = 0; i < n; i++) e += b[i] * b[i];
    const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) b[i] *= g;
  });
  return [L, R];
}

export function hallIR(sr) { return roomIR(sr, { sec: 2.6, damp: 2400, pre: 0.02, seed: 57 }); }
