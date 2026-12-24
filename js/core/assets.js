// 素材の読み込み。題字を出してから裏で始め、同意画面を読んでいるあいだに終わらせる。

import { gfx, loadImage } from './gfx.js';
import { loadVoice, loadTrack } from './voice.js';

const BASE = new URL('../../assets/', import.meta.url).href;
const IMG = ['front', 'back', 'face', 'neg', 'hall', 'man', 'woman', 'ids'];
export const META = {};
export const progress = { done: 0, all: 1, error: null };

let job = null;
export function loadAll() {
  if (job) return job;
  const tasks = [
    () => fetch(BASE + 'img/meta.json').then((r) => { if (!r.ok) throw new Error('meta'); return r.json(); }).then((j) => Object.assign(META, j)),
    ...IMG.map((n) => () => loadImage(`${BASE}img/${n}.webp`).then((im) => { gfx.upload(n, im); if (n === 'front') front = im; })),
    () => loadVoice(BASE + 'voice/'),
    () => loadTrack('kagome', BASE + 'voice/kagome.mp3'),
    () => loadTrack('kagome_low', BASE + 'voice/kagome_low.mp3'),
    // 書体も先に読む。初めて使う瞬間に、字の形が入れ替わらないように(読めなくても、代わりの書体で進む)
    () => Promise.all(['16px Dot', '20px Kid', '16px Ui', '700 16px Ui', '20px Mincho'].map((f) => document.fonts.load(f, 'あ').catch(() => {}))),
  ];
  progress.all = tasks.length; progress.done = 0; progress.error = null;
  gfx.upload('kid', kid()); gfx.upload('skin', skin());
  const one = (f, n = 0) => f().then(() => { progress.done++; }, (e) => { if (n < 2) return new Promise((r) => setTimeout(r, 700 * (n + 1))).then(() => one(f, n + 1)); throw e; });
  let front = null;
  job = Promise.all(tasks.map((f) => one(f))).then(() => { gfx.upload('tall', tall(front, META.front)); }).catch((e) => { progress.error = e; job = null; throw e; });
  return job;
}

// 手をつないで輪になる園児の影。三歳児の体つき(頭が大きく、手足が短い)
function kid() {
  const c = document.createElement('canvas'); c.width = 288; c.height = 384; const g = c.getContext('2d'), X = 144;
  g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = 'round';
  g.beginPath(); g.ellipse(X, 74, 58, 58, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(X, 78, 84, 17, 0, 0, Math.PI * 2); g.fill();   // 帽子
  g.beginPath(); g.ellipse(X, 112, 55, 54, 0, 0, Math.PI * 2); g.fill();                                                                       // 頭
  g.beginPath(); g.moveTo(X - 34, 158); g.lineTo(X + 34, 158); g.quadraticCurveTo(X + 58, 214, X + 74, 292); g.lineTo(X - 74, 292); g.quadraticCurveTo(X - 58, 214, X - 34, 158); g.fill(); // スモック
  g.lineWidth = 25; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X + s * 34, 176); g.quadraticCurveTo(X + s * 84, 206, X + s * 122, 262); g.stroke(); }                                // 腕
  g.lineWidth = 32; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X + s * 31, 290); g.lineTo(X + s * 33, 362); g.stroke(); }                                                            // 脚
  return c;
}

// 付き添いの影。強くぼかしても四角い縁が出ないよう、まわりに余白をとる(頭頂 .08、足もと .92、中心 .5)
function tall(im, m) {
  const c = document.createElement('canvas'); c.width = 448; c.height = 896; const h = 896 * 0.84 / (m.foot - m.top), w = h * m.w / m.h;
  c.getContext('2d').drawImage(im, 224 - m.cx * w, 896 * 0.08 - m.top * h, w, h); return c;
}

// 伸びた首の皮膚
function skin() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d');
  const l = g.createLinearGradient(0, 0, 128, 0); [[0, '#232324'], [0.16, '#7c7b7b'], [0.42, '#bcbab8'], [0.62, '#b2b0ae'], [0.86, '#6a6969'], [1, '#1e1e1f']].forEach(([p, v]) => l.addColorStop(p, v)); g.fillStyle = l; g.fillRect(0, 0, 128, 512);
  g.lineWidth = 1.6; for (let i = 0; i < 26; i++) { const y = 10 + i * 20 + Math.random() * 9; g.strokeStyle = `rgba(40,36,36,${0.1 + Math.random() * 0.22})`; g.beginPath(); g.moveTo(8, y); g.quadraticCurveTo(64, y + 9 + Math.random() * 7, 120, y - 1); g.stroke(); }
  for (const x of [38, 92]) { const k = g.createLinearGradient(x - 9, 0, x + 9, 0); k.addColorStop(0, '#0000'); k.addColorStop(0.5, 'rgba(50,38,38,.34)'); k.addColorStop(1, '#0000'); g.fillStyle = k; g.fillRect(x - 9, 0, 18, 512); }
  return c;
}
