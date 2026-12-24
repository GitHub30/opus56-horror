// 結果票。ドットインパクトプリンタの紙が、下から一行ずつ出てくる。
// 音も一行ごとに、その行の黒さから合成する。人の形の行は、人の形の音がする。

import { S, wait, tween, clamp, now } from './stage.js';
import { h, ui } from './ui.js';
import { audio } from './audio.js';
import { printLine, rng } from './synth.js';
import { P } from './store.js';
import { gfx } from './gfx.js';
import { info } from './voice.js';

const W = 620, K = 2, INK = '#26221d', PAPER = '#e8e4d8';
export const pad2 = (n) => String(n).padStart(2, '0');
export const stamp = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

export class Report {
  constructor(height = 1500) {
    this.H = height; this.y = 26; this.done = 0; this.seed = 1;
    const mk = () => { const c = document.createElement('canvas'); c.width = W * K; c.height = height * K; return c; };
    this.cv = mk(); this.ink = mk(); this.g = this.ink.getContext('2d', { willReadFrequently: true }); this.g.scale(K, K); this.g.fillStyle = INK; this.g.textBaseline = 'top';
    const p = this.cv.getContext('2d'); this.p = p; p.fillStyle = PAPER; p.fillRect(0, 0, W * K, height * K);
    // 紙の繊維と、送り穴
    const r = rng(9); for (let i = 0; i < height * 5; i++) { p.fillStyle = r() < 0.5 ? 'rgba(90,80,60,.05)' : 'rgba(255,255,255,.12)'; p.fillRect(r() * W * K, r() * height * K, 1 + r() * 5, 1); }
    for (let y = 14; y < height; y += 26) for (const x of [11, W - 11]) { p.fillStyle = '#0b0b0c'; p.beginPath(); p.arc(x * K, y * K, 4.6 * K, 0, 7); p.fill(); }
    p.strokeStyle = 'rgba(60,50,40,.2)'; p.setLineDash([5, 6]); for (const x of [22, W - 22]) { p.beginPath(); p.moveTo(x * K, 0); p.lineTo(x * K, height * K); p.stroke(); } p.setLineDash([]);
  }

  // ---- 書き込み(まだ紙には出ない) ----------------------------------------------
  text(s, x, y = this.y, size = 16, { align = 'left', color = INK, bold = false } = {}) {
    const g = this.g; g.font = `${size}px Dot, "MS Gothic", monospace`; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); if (bold) g.fillText(s, x + 0.8, y); g.fillStyle = INK; return this;
  }
  line(t, size = 16, o = {}) { this.text(t, o.x ?? 44, this.y, size, o); this.y += size + 10; return this; }
  pair(a, b, c, d) {
    this.text(a, 44); this.text(b, 132); if (c) { this.text(c, 330); this.text(d, 418); } this.y += 25; return this;
  }
  rule(gap = 10) { this.y += gap - 4; this.g.fillRect(44, this.y, W - 88, 1.5); this.y += gap; return this; }
  gap(n) { this.y += n; return this; }

  head(title, stats) {
    this.text('視野検査報告書', 44, this.y, 26, { bold: true }); this.text(`No.${pad2(P.visits + 1)}-${String(P.height)}`, W - 44, this.y + 9, 16, { align: 'right' }); this.y += 40; this.rule(4);
    this.pair('氏名', P.name ? `${P.name} 様` : '記入なし', '年代', P.age >= 60 ? '60代〜' : `${P.age}代`);
    this.pair('検査眼', P.eye === 'R' ? '右眼' : '左眼', '日時', stamp());
    this.pair('検査', title, '画面まで', `約${S.distCm}cm`);
    for (const r of stats) this.pair(...r);
    this.rule(6); return this;
  }

  // 視野の図。1 マスが 1 度
  map({ x0, x1, y0, y1, height = 268 }) {
    const w = W - 100, k = Math.min(w / (x1 - x0), height / (y1 - y0)), ox = W / 2 - (x0 + x1) / 2 * k, oy = this.y + height / 2 - (y0 + y1) / 2 * k, g = this.g;
    const m = { X: (d) => ox + d * k, Y: (d) => oy + d * k, k, top: this.y, bottom: this.y + height, left: ox + x0 * k, right: ox + x1 * k };
    g.fillRect(m.left, m.Y(0) - 0.5, m.right - m.left, 1); g.fillRect(m.X(0) - 0.5, m.top, 1, height);
    for (let d = Math.ceil(x0 / 5) * 5; d <= x1; d += 5) g.fillRect(m.X(d) - 0.5, m.Y(0) - 3, 1, 6);
    for (let d = Math.ceil(y0 / 5) * 5; d <= y1; d += 5) g.fillRect(m.X(0) - 3, m.Y(d) - 0.5, 6, 1);
    this.y += height + 8; return m;
  }
  // 濃さ 0..1 を、点の並びで表す(ベイヤー配列)
  shade(m, fn, cell = 4, clip = m) {
    const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], g = this.g, d = cell / 2; let j = 0;
    for (let y = Math.max(m.top, clip.top ?? m.top); y < Math.min(m.bottom, clip.bottom ?? m.bottom); y += d, j++) { let i = 0; for (let x = m.left; x < m.right; x += d, i++) { if (fn((x - m.X(0)) / m.k, (y - m.Y(0)) / m.k, x, y) > (B[(j & 3) * 4 + (i & 3)] + 0.5) / 16) g.fillRect(x, y, d * 0.94, d * 0.94); } }
  }
  // 画像を網点で刷る
  halftone(name, x, y, w, hgt, { contrast = 1.3, dark = 0, cell = 3.2, uv = [0, 0, 1, 1], invert = false, gamma = 1 } = {}) {
    const im = gfx.images[name]; if (!im) return this; const n = Math.round(w / (cell / 2)), q = Math.round(hgt / (cell / 2)), c = document.createElement('canvas'); c.width = n; c.height = q;
    const t = c.getContext('2d', { willReadFrequently: true }), iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height; t.imageSmoothingQuality = 'high'; t.drawImage(im, uv[0] * iw, uv[1] * ih, (uv[2] - uv[0]) * iw, (uv[3] - uv[1]) * ih, 0, 0, n, q);
    const d = t.getImageData(0, 0, n, q).data, B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], g = this.g;
    for (let j = 0; j < q; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4, a = d[o + 3] / 255; if (a < 0.35) continue; let l = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11) / 255; l = clamp((Math.pow(l, gamma) - 0.5) * contrast + 0.5 - dark, 0, 1); if (invert) l = 1 - l; if (1 - l > (B[(j & 3) * 4 + (i & 3)] + 0.5) / 16) g.fillRect(x + i * cell / 2, y + j * cell / 2, cell * 0.47, cell * 0.47); }
    return this;
  }

  // ---- 紙を出す ------------------------------------------------------------------
  mount() {
    this.el = h('div.report', {}, this.cv, h('div.slot')); ui.show(this.el); this.place(); return this;
  }
  place() { const k = this.el.clientWidth / W; this.cv.style.top = (this.el.clientHeight - 14 - this.done * k) + 'px'; }

  async print(to = this.y, { ms = 78, row = 11, vol = 0.5, slow = null } = {}) {
    // インクの擦れ。打鍵の強さは行ごとに少し違う
    while (this.done < to) {
      const y = this.done, dh = Math.min(row, to - y), d = this.g.getImageData(0, y * K, W * K, Math.max(1, dh * K)).data, bins = new Float32Array(48); let sum = 0;
      for (let j = 0; j < dh * K; j += 3) for (let i = 0; i < W * K; i += 5) { const a = d[((j * W * K) + i) * 4 + 3]; if (a > 60) { bins[Math.floor(i / (W * K) * 48)]++; sum++; } }
      const full = Math.ceil(dh * K / 3) * (W * K / 48 / 5); for (let i = 0; i < 48; i++) bins[i] = Math.min(1, bins[i] / full);
      const T = sum ? (slow ? slow(y, ms) : ms) : 16;
      if (sum && audio.ctx && S.speed < 4) { const sec = T / 1000 * 0.94, b = printLine(22050, bins, this.seed++, sec), ab = audio.ctx.createBuffer(1, b.length, 22050); ab.copyToChannel(b, 0); audio.playBuffer(ab, { vol, rev: 0.08, az: null }); }
      this.p.globalAlpha = 0.8 + 0.2 * Math.random(); this.p.drawImage(this.ink, 0, y * K, W * K, dh * K, 0, y * K, W * K, dh * K); this.p.globalAlpha = 1;
      const t0 = now(), a0 = this.done; while (now() - t0 < T) { this.done = a0 + dh * Math.min(1, (now() - t0) / T); this.place(); await wait(1); }
      this.done = a0 + dh; this.place();
    }
  }
  async feed(px, ms = 700) { const a = this.done; await tween(ms, (p) => { this.done = a + px * p; this.place(); }, (x) => x * x * (3 - 2 * x)); }

  // 返答欄に絵が隠れないように、必要なぶんだけ紙を送る(y: 見せたいところの下端, room: そのために空けてある余白)
  async lift(y, room) {
    const k = this.el.clientWidth / W, ht = this.el.clientHeight, d = Math.min(room, (ht - 14 - (this.done - y) * k + 12 - (ht - Math.max(26, S.H * 0.04) - 58)) / k); if (d > 0) await this.feed(d, 650);
  }

  // [置いている] などの返答欄。聞かれたこと(ask)は、答えるまで表示窓に残す
  async answer(opts, ask) { ui.sub(info(ask).s, 'm', 1e9); const box = h('div.answer'); this.el.append(box); const [v] = await ui.buttons(box, opts, 'row'); ui.subOff(); await wait(260); box.remove(); return v; }
}

// 実測点を、距離で重みづけして塗りつぶす
export function field(points) {
  return (x, y) => { let s = 0, w = 0; for (const p of points) { const d = (p.x - x) ** 2 + (p.y - y) ** 2, k = 1 / (d * d + 0.35); s += k * (p.seen ? 0.1 + (p.weak || 0) : 0.96); w += k; } return clamp(s / w, 0, 1); };
}
