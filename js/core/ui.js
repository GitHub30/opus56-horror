// 文字と紙。DOM はすべてここで組み立てる。

import { S, wait, onLayout, tween, ease, stageClass } from './stage.js';
import { audio } from './audio.js';

const $ = (id) => document.getElementById(id);

// 日本語を文節で折り返す。Chrome は自分で文節を見つけるが、Safari と Firefox は言葉の途中で折ってしまうので、
// 「、」「。」のうしろと、ひらがなから漢字・カタカナへ変わるところに、改行してよい印(wbr)を入れておく
const PHRASE = !(window.CSS && CSS.supports && CSS.supports('word-break', 'auto-phrase'));
const JOIN = /き添|み込|い込|り出|い出|っ暗|き声|り図|り話|だ名|う一/; // 途中で切ってはいけない言葉
export function ja(t) {
  if (!PHRASE) return [t];
  const out = [], re = /[、。?!]+(?=[^、。?!」』)])|[ぁ-ん](?=[一-龠々ァ-ヶA-Za-z0-9「『(])/g; let from = 0, m;
  while ((m = re.exec(t))) { const z = m.index + m[0].length; if (/[おご]/.test(t[z - 1]) || JOIN.test(t.slice(z - 1, z + 1))) continue; out.push(t.slice(from, z), document.createElement('wbr')); from = z; }
  out.push(t.slice(from)); return out;
}
export function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.'); const e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(e.style, v);
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  const jp = /^(H2|P|B|SMALL)$/.test(e.tagName);
  for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) { if (c.nodeType) e.append(c); else e.append(...(jp ? ja(String(c)) : [String(c)])); }
  return e;
}
export function svg(tag, props = {}, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  for (const c of kids.flat(9)) if (c) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}

export const ui = {
  layer: $('layer'), subEl: $('sub'), subW: $('subw'), hudL: $('hud-l'), hudEl: $('hud'),
  where: 'below', dy: 1.9, kbd: false, // kbd: 直前の操作がキーボードなら、最初の選択肢に焦点を合わせる

  init() { onLayout(() => this.placeSub()); this.placeSub(); },

  // ---- 字幕 -----------------------------------------------------------------
  placeSub() {
    const e = this.subEl, W = S.W, H = S.H;
    if (S.field && this.where !== 'low') {
      const w = Math.min(W - 24, Math.max(300, 15 * S.ppd)), l = Math.max(12, Math.min(W - w - 12, S.fix.x - w / 2));
      e.style.width = w + 'px'; e.style.left = l + 'px';
      const off = Math.max(34, this.dy * S.ppd), tall = Math.max(34, e.offsetHeight) + 12; // 小さな画面でも、上下にはみ出さない
      if (this.where === 'above') { e.style.top = 'auto'; e.style.bottom = Math.min(H - S.fix.y + off, H - tall) + 'px'; } else { e.style.bottom = 'auto'; e.style.top = Math.min(S.fix.y + off, H - tall) + 'px'; }
    } else {
      e.style.width = Math.min(W - 32, 720) + 'px'; e.style.left = (W - Math.min(W - 32, 720)) / 2 + 'px'; e.style.top = 'auto'; e.style.bottom = Math.max(26, H * 0.07) + 'px';
    }
  },
  subMode(where, dy = 1.9) { this.where = where; this.dy = dy; this.placeSub(); },
  sub(text, kind = 'm', ms = 2500, still = () => true) {
    const e = kind === 'w' ? this.subW : this.subEl;
    if (kind === 'w') {
      // ささやきは、決まった場所には出ない
      const a = Math.random() * 6 - 3, x = S.W * (0.5 + (Math.random() - 0.5) * 0.24), y = S.H * (Math.random() < 0.5 ? 0.24 : 0.74);
      e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.transform = `translate(-50%,-50%) rotate(${a}deg)`;
    }
    if (kind === 'w') e.textContent = text; else { e.replaceChildren(...ja(text)); this.placeSub(); } e.classList.add('on');
    const my = e._n = (e._n || 0) + 1;
    wait(ms).then(() => { if (e._n === my && (kind === 'w' || still())) e.classList.remove('on'); }).catch(() => e.classList.remove('on'));
  },
  // 唱え歌の字幕。声に合わせて一文字ずつ現れ、全部そろったときが、振り向くとき(耳の聞こえにくい方にも合図が届くように)
  async chant(text, ms) {
    const e = this.subW, my = e._n = (e._n || 0) + 1, cs = Array.from(text).map((c) => h('span', { style: { opacity: 0, transition: 'opacity .12s' } }, c));
    e.replaceChildren(...cs); e.style.left = Math.max(190, Math.min(S.W - 190, S.fix.x)) + 'px'; e.style.top = S.H * 0.88 + 'px'; e.style.transform = 'translate(-50%,-50%)'; e.classList.add('on');
    for (const c of cs) { if (e._n !== my) return; c.style.opacity = 1; await wait(ms / cs.length); }
    await wait(650); if (e._n === my) e.classList.remove('on');
  },
  subOff() { this.subEl.classList.remove('on'); this.subW.classList.remove('on'); },
  // 文字をすべて、一瞬で消す(顔に字が重ならないように)
  hush() { for (const e of [this.subEl, this.subW]) { e.style.transition = 'none'; e.classList.remove('on'); void e.offsetWidth; e.style.transition = ''; } this.hud(); },
  hud(...parts) { this.hudL.replaceChildren(...parts.filter(Boolean).map((p) => h('span', {}, p))); },

  // ---- 画面の部品 -------------------------------------------------------------
  clear() { this.layer.replaceChildren(); this.layer.className = ''; stageClass('slip', false); },
  show(node, cls = '') { this.layer.replaceChildren(node); this.layer.className = 'on ' + cls; this.layer.scrollTop = 0; stageClass('slip', node.matches('.report')); return node; },
  async fadeOut(ms = 500) { const c = this.layer.firstElementChild; if (c) { c.style.transition = `opacity ${ms}ms`; c.style.opacity = 0; await wait(ms); } this.clear(); },

  // 固視点のそばに、短い文章を一行ずつ置く。押すと次へ
  async text(rows, { cls = '', hold = 0, press: needPress = true } = {}) {
    const box = this.show(h('div.prose.' + (cls || 'x')), 'mid');
    for (const r of rows) { const p = h('p', {}, r); box.append(p); await wait(30); p.classList.add('on'); await wait(Math.max(500, Math.min(1700, r.length * 45))); }
    if (hold) await wait(hold);
    if (needPress) { await this.next(box); }
    await this.fadeOut(420);
  },

  // 「つぎへ」。ボタンでも、画面を押しても進む
  next(parent, label = 'つぎへ') {
    return new Promise((resolve, reject) => {
      const b = h('button.next', { type: 'button', onclick: () => done() }, label); parent.append(b);
      setTimeout(() => { b.classList.add('on'); if (this.kbd) b.focus({ preventScroll: true }); }, 20);
      let over = false; const done = () => { if (over) return; over = true; audio.play('click', { vol: 0.4 }); b.disabled = true; resolve(); };
      wait(1e9).catch((e) => { over = true; reject(e); });
      this.lastNext = done;
    });
  },

  buttons(parent, opts, cls = '') {
    return new Promise((resolve, reject) => {
      let over = false;
      const box = h('div.btns.' + (cls || 'x')), done = (v, el) => { if (over) return; over = true; audio.play('click', { vol: 0.4 }); box.querySelectorAll('button').forEach((b) => { b.disabled = true; if (b === el) b.classList.add('sel'); }); resolve([v, el]); };
      for (const [v, label, note] of opts) box.append(h('button', { type: 'button', onclick: (e) => done(v, e.currentTarget) }, h('b', {}, label), note ? h('small', {}, note) : null));
      parent.append(box); setTimeout(() => { const b = box.querySelector('button'); if (b && this.kbd) b.focus({ preventScroll: true }); }, 30);
      wait(1e9).catch((e) => { over = true; reject(e); });
    });
  },

  // 手書きの丸。鉛筆でひと回り半、少しずれて重なる
  async circle(el, { color = '#b0281e', ms = 620, wide = 1 } = {}) {
    const r = el.getBoundingClientRect(), w = el.offsetWidth, ht = el.offsetHeight, pad = 7;
    if (!r.width) return null;
    const s = svg('svg', { class: 'mark', width: w + pad * 4, height: ht + pad * 4, viewBox: `0 0 ${w + pad * 4} ${ht + pad * 4}` });
    const cx = w / 2 + pad * 2, cy = ht / 2 + pad * 2, rx = w / 2 + pad * wide, ry = ht / 2 + pad * wide * 0.8; let d = '';
    const a0 = -2.3 + Math.random() * 0.3, turns = 1.09, N = 44, j = () => (Math.random() - 0.5) * 1.6;
    for (let i = 0; i <= N; i++) { const p = i / N, a = a0 + p * turns * Math.PI * 2, k = 1 + 0.035 * Math.sin(p * 5) + (p > 0.92 ? (p - 0.92) * 0.7 : 0); d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rx * k + j()).toFixed(1) + ' ' + (cy + Math.sin(a) * ry * k + j()).toFixed(1); }
    const path = svg('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.append(path); s.style.left = -pad * 2 + 'px'; s.style.top = -pad * 2 + 'px'; el.append(s);
    const L = path.getTotalLength(); path.style.strokeDasharray = L; path.style.strokeDashoffset = L;
    audio.play('cloth1', { vol: 0.35, rate: 1.7 });
    await tween(ms, (p) => { path.style.strokeDashoffset = L * (1 - p); }, ease.io);
    return s;
  },

  toast(t, ms = 2600) { const e = h('div.toast', {}, t); $('stage').append(e); requestAnimationFrame(() => e.classList.add('on')); setTimeout(() => { e.classList.remove('on'); setTimeout(() => e.remove(), 500); }, ms); },
};

// 紙の地合い。画像は使わず、起動時に一度だけ作る
export function paperTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d'), d = g.createImageData(160, 160);
  for (let i = 0; i < d.data.length; i += 4) { const v = 118 + Math.random() * 40 + (Math.random() < 0.012 ? -60 : 0); d.data[i] = v; d.data[i + 1] = v * 0.98; d.data[i + 2] = v * 0.93; d.data[i + 3] = 26; }
  g.putImageData(d, 0, 0); document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`);
}

window.addEventListener('keydown', () => { ui.kbd = true; }, true);
window.addEventListener('pointerdown', () => { ui.kbd = false; }, true);
// Space / Enter で「つぎへ」を押せるように
window.addEventListener('keydown', (e) => {
  if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter')) return;
  const b = document.querySelector('#layer .next:not([disabled])');
  if (b && document.activeElement !== b && !(e.target instanceof HTMLElement && e.target.closest('input,button,a,select'))) { e.preventDefault(); b.click(); }
});
