// 三つの結末と、検査票

import { S, wait, setField, tween, lerp, ease, clamp, smooth } from '../core/stage.js';
import { stageClass } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui, h } from '../core/ui.js';
import { say, preload } from '../core/voice.js';
import { P, save } from '../core/store.js';
import { META } from '../core/assets.js';
import { fadeTo, cut, BLACK } from '../core/fx.js';
import { sheet } from './sheet.js';

const blank = (g, t) => { const v = 0.77 + 0.075 * Math.sin(t * 0.0026); g.clear(v, v * 0.995, v * 0.985); };

// B ―― 見えない、と答えた
export async function endB() {
  setField(false, 'center'); ui.hud('最終検査'); ui.subMode('low'); stageClass('light', true); gfx.draw = blank; gfx.resetPost({ grain: 0.012, vig: 0 });
  preload('b_normal', 'b_treat', 'b_next', 'w_again', 'take_care'); await say('b_normal', { gap: 900 }); audio.loop('tin', null, 0, { fade: 2 }); await say('b_treat', { gap: 1100 });
  // まぶたが閉じる。残像は、閉じたまぶたの裏にも付いてくる
  stageClass('light', false); say('b_next', { hold: false }); await tween(3600, (p) => { gfx.post.lid = ease.io(p); }); cut(0); gfx.post.lid = 0; await wait(3200);
  await say('w_again', { az: 176, dist: 0.18, vol: 1.2, gap: 2200 }); await say('take_care', { gap: 1200 });
}

// C ―― 見えた、と答えた。画面が、付き添いの視野に切り替わる
const YOU = { head: [0, 1.31, 0], hd1: [-0.085, 1.235, 0.02], hd2: [0.085, 1.235, 0.02], neck: [0, 1.07, -0.02], sh1: [-0.19, 1.0, -0.02], sh2: [0.19, 1.0, -0.02], el1: [-0.31, 0.9, 0.16], wr1: [-0.1, 1.16, 0.17], el2: [0.27, 0.75, 0.05], wr2: [0.2, 0.71, 0.33], hp1: [-0.15, 0.5, 0], hp2: [0.15, 0.5, 0], sp: [0, 0.77, -0.05], kn1: [-0.17, 0.5, 0.42], kn2: [0.17, 0.5, 0.42], an1: [-0.16, 0.08, 0.4], an2: [0.16, 0.08, 0.4] };
const SCR = [[-0.27, 1.27, 0.62], [0.27, 1.27, 0.62], [0.27, 0.95, 0.62], [-0.27, 0.95, 0.62]];
// 画面の光をさえぎる、体の影。[始点, 終点, 始点の太さ, 終点の太さ](m)
const SHADE = [0.0022, 0.0022, 0.0026], BONES = [['hp1', 'kn1', 0.15, 0.12], ['hp2', 'kn2', 0.15, 0.12], ['kn1', 'an1', 0.11, 0.08], ['kn2', 'an2', 0.11, 0.08], ['sh1', 'el1', 0.1, 0.085], ['el1', 'wr1', 0.085, 0.07], ['sh2', 'el2', 0.1, 0.085], ['el2', 'wr2', 0.085, 0.07], [[0, 1.12, 0], [0, 1.0, -0.02], 0.115, 0.15], [[0, 1.245, 0], [0, 1.175, 0.01], 0.2, 0.165]];

export async function endC() {
  setField(false, 'center'); ui.hud('最終検査'); ui.subMode('low'); preload('c_yes', 'w_found', 'c_show', 'c_still', 'w_swap', 'c_nextp');
  stageClass('light', true); gfx.draw = blank; gfx.resetPost({ grain: 0.012, vig: 0 }); audio.loop('tin', null, 0, { fade: 0.6 });
  await say('c_yes', { gap: 1200 }); stageClass('light', false); cut(0); await wait(900); await say('w_found', { az: 178, dist: 0.18, vol: 1.2, gap: 1500 });
  if (!gfx.tex.px) { const c = document.createElement('canvas'); c.width = c.height = 4; const q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, 4, 4); gfx.upload('px', c); }
  const mir = P.eye === 'R' ? 1 : -1, door = ((P.door - 180 + 540) % 360) - 180, st = { d: 3.4, a: door * Math.PI / 180, turn: 0, hand: 0, ph: 0 }, sd = door < 0 ? -1 : 1, END = 0.4 * sd; // 最後は、肩ごしに画面が見える位置で止まる
  // 体を、付き添いの立つ向きから見た位置へ回す
  const scene = (g, cx, cy, s, depth, t) => {
    const pm0 = S.H * 0.95 * s, cam = st.d, eyeY = lerp(1.18, 1.34, smooth(3, 0.6, cam)), co = Math.cos(st.a), si = Math.sin(st.a), sw = Math.sin(t * 0.0011) * 0.006 + Math.sin(st.ph) * 0.012 * smooth(0.5, 1.2, cam);
    const pj = ([x, y, z]) => { x *= mir; const X = x * co - z * si, Z = x * si + z * co, q = pm0 / Math.max(0.16, cam + Z); return [cx + (X + sw) * q, cy - (y - eyeY + Math.abs(Math.cos(st.ph)) * 0.014 * smooth(0.5, 1.2, cam)) * q, q]; };
    const c = SCR.map(pj), W = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), mx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, my = (c[0][1] + c[2][1]) / 2; if (W < 1.5) return;
    const br = Math.sin(t * 0.0016) * 0.006, behind = co > 0.08;
    g.dot(mx, my, W * 1.5, [0.36, 0.41, 0.46], 0.2, { hard: 0 }); const panel = (v) => g.strip('px', [[[c[0][0], c[0][1]], [c[1][0], c[1][1]]], [[c[3][0], c[3][1]], [c[2][0], c[2][1]]]], { tint: [0.92 * v, v, 1.09 * v], a: 1 });
    // その画面の中にも、同じ部屋が映っている
    if (behind) { panel(0.15); if (depth < 3) scene(g, mx, my, W / S.W, depth + 1, t); }
    if (depth < 2) {
      const q = (k) => { const v = (typeof k === 'string' ? YOU[k] : k).slice(); if (v[1] > 0.9) v[1] += br; return pj(v); };
      const T = [[-0.2, 1.035, 0], [0.2, 1.035, 0], [-0.155, 0.77, -0.03], [0.155, 0.77, -0.03], [-0.18, 0.46, 0], [0.18, 0.46, 0]].map(q); g.strip('px', [[T[0], T[1]], [T[2], T[3]], [T[4], T[5]]], { tint: SHADE });
      for (const [ka, kb, wa, wb] of BONES) { const u = q(ka), v = q(kb), dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, ra = wa * u[2] / 2, rb = wb * v[2] / 2; g.strip('px', [[[u[0] + nx * ra, u[1] + ny * ra], [u[0] - nx * ra, u[1] - ny * ra]], [[v[0] + nx * rb, v[1] + ny * rb], [v[0] - nx * rb, v[1] - ny * rb]]], { tint: SHADE }); g.dot(u[0], u[1], ra, SHADE, 1, { add: false }); g.dot(v[0], v[1], rb, SHADE, 1, { add: false }); }
    }
    for (const k of Object.keys(YOU)) { const v = YOU[k].slice(); if (k[0] === 's' || k === 'neck' || k[0] === 'h') v[1] += br; if (k === 'hd1') { v[0] = lerp(v[0], -0.02, st.turn); v[2] -= 0.08 * st.turn; } if (k === 'hd2') { v[0] = lerp(v[0], 0.1, st.turn); v[2] += 0.03 * st.turn; } const p = pj(v); g.dot(p[0], p[1], Math.max(depth ? 0.8 : 2.2, 0.0105 * p[2]), [1, 0.985, 0.95], depth ? 0.85 : 1); }
    if (!behind) panel(0.02);  // 正面のドアから来たときは、画面の裏側が見える
  };
  gfx.draw = (g, t) => {
    g.field({ ...BLACK, base: [0.004, 0.004, 0.005], glow: [0.005, 0.005, 0.006] }); scene(g, S.W / 2, S.H / 2, 1, 0, t);
    if (st.hand > 0) { const u = S.H * 0.0125, q = ease.io(st.hand), bx = S.W * 0.5 + sd * S.H * lerp(0.56, 0.3, q), by = lerp(S.H * 1.16, S.H * 0.74, q); for (let i = 0; i < 5; i++) { const a = -2.35 + i * 0.27 - 0.12 * (1 - q), L = [8.5, 13, 14.2, 13, 10.5][i] * u; for (const f of [0.5, 0.76, 1]) g.dot(bx + sd * Math.cos(a) * L * f, by + Math.sin(a) * L * f, u * 0.44, [1, 0.985, 0.95], 0.95); } g.dot(bx + sd * u * 1.5, by + u * 2, u * 0.5, [1, 0.985, 0.95], 0.95); }
  };
  gfx.resetPost({ bright: 0, grain: 0.06 }); say('c_show', { hold: false }); ui.hud('付き添いの方', '両眼', `${st.d.toFixed(1)} m`); await fadeTo(1, 2600); await wait(3000);
  // 画面の中の「あなた」に近づく足音は、あなたの部屋の、ドアのほうから聞こえる
  audio.loop('dread', 'dread', 0.1, { fade: 10 }); const N = 8, a0 = st.a; for (let i = 0; i < N; i++) { const k = (i + 1) / N, d0 = st.d, d1 = lerp(3.4, 0.62, k), a1 = END + (a0 - END) * (1 - k) ** 1.2, s0 = st.a, p0 = st.ph; audio.step(i, { az: 180 + s0 * 57.3 * 1, dist: d1 * 0.9, vol: 1.05, rev: 0.4 }); await tween(lerp(980, 1350, k), (p) => { st.d = lerp(d0, d1, ease.io(p)); st.a = lerp(s0, a1, p); st.ph = p0 + Math.PI * p; }); ui.hud('付き添いの方', '両眼', `${st.d.toFixed(1)} m`); if (i === 4) await wait(900); }
  audio.loop('breath', 'breath2', 0.5, { az: 180 + END * 57.3, dist: 0.3, bus: 'sfx', fade: 1.2 }); await wait(1800); await say('c_still', { gap: 1500 });
  tween(4200, (p) => { st.hand = p; }).catch(() => {}); await wait(3000); tween(900, (p) => { st.turn = p; }).catch(() => {}); await wait(520);
  cut(0); audio.silence(0.02); audio.play('cloth1', { az: -120 * sd, dist: 0.2, vol: 0.9 }); await wait(2600);
  await say('w_swap', { az: -95 * sd, dist: 0.13, vol: 1.3, gap: 2400 }); audio.loop('hum', 'hum', 0.06); await say('c_nextp', { gap: 1300 });
}

// D ―― 両目を開けて、盲点にいるものの光に答えた
export async function endD() {
  setField(false, 'center'); ui.hud(); ui.subMode('low'); stageClass('light', true); gfx.resetPost({ grain: 0.012, vig: 0 }); preload('d_opened', 'w_finally', 'w_bye', 'd_left', 'd_fine', 'take_care');
  const st = { a: 0, d: 1.5, k: 0, warm: 0, ph: 0 };
  gfx.draw = (g, t) => {
    const v = 0.77 + 0.05 * Math.sin(t * 0.0026) * (1 - st.warm), w = st.warm; g.clear(lerp(v, 0.93, w), lerp(v * 0.995, 0.885, w), lerp(v * 0.985, 0.8, w));
    if (st.a <= 0) return; const f = META.back, pm = Math.min(1, S.H / 700) * 620 / st.d, H = lerp(P.height / 100, 0.98, st.k), y1 = S.H * 0.5 + 1.0 * pm, x = S.W / 2 + Math.sin(st.ph) * 0.02 * pm, hb = H * pm, bob = Math.abs(Math.cos(st.ph)) * 0.02 * pm;
    // 背丈は、歩くごとに三歳のころへ戻っていく
    const fog = clamp((st.d - 1.5) / 9, 0, 1), c = [lerp(0.46, 0.88, fog), lerp(0.53, 0.86, fog), lerp(0.6, 0.79, fog)];
    if (f) { const hh = hb / (f.foot - f.top); g.sprite('back', x + (0.5 - f.cx) * hh * f.w / f.h, y1 - bob - (f.foot - 0.5) * hh, hh * f.w / f.h, hh, { a: st.a * (1 - smooth(0.35, 0.75, st.k)), bright: lerp(1.05, 1.3, fog), blur: 0.5 }); }
    g.sprite('kid', x, y1 - bob - hb * 0.5, hb * 0.8, hb * 1.067, { mode: 1, tint: c, a: st.a * smooth(0.35, 0.75, st.k), blur: 1.2 });
  };
  audio.loop('tin', null, 0, { fade: 1 }); await say('d_opened', { gap: 1100 }); await say('w_finally', { az: 0, dist: 0.5, vol: 1.15, gap: 1200 });
  tween(5000, (p) => { st.warm = p; }).catch(() => {}); await tween(2600, (p) => { st.a = p; }); await wait(700);
  let s = 0; const N = 15; for (let i = 0; i < N; i++) { const d0 = st.d, k0 = st.k, p0 = st.ph; audio.play(`step${i % 5}`, { az: 0, dist: st.d, vol: 0.55, rate: lerp(1, 1.55, i / N), rev: 0.4 }); await tween(lerp(620, 400, i / N), (p) => { st.d = d0 * (1 + 0.115 * p); st.k = Math.min(1, k0 + p / (N * 0.8)); st.ph = p0 + Math.PI * p; }); if (i === 9) say('w_bye', { az: 0, dist: 1.6, hold: false, vol: 1.2 }); if (i > 5 && i % 2) audio.play(`bird${s++ % 4}`, { az: -60 + 40 * s, dist: 3, vol: 0.35, rev: 0.4 }); }
  await tween(1800, (p) => { st.a = 1 - p; }); for (const [i, az] of [[0, -50], [2, 40]]) audio.play(`bird${i}`, { az, dist: 3, vol: 0.4, delay: i * 0.6, rev: 0.4 });
  await wait(700); await say('d_left', { gap: 1200 }); audio.play('bird1', { az: 20, dist: 3, vol: 0.4 }); await say('d_fine', { gap: 1100 }); await say('take_care', { gap: 1500 }); stageClass('light', false);
}

export async function ending(kind) {
  if (kind === 'B') await endB(); else if (kind === 'C') await endC(); else await endD();
  const ends = { ...P.ends, [kind]: (P.ends[kind] || 0) + 1 }; save({ ends, lastEnd: kind, visits: P.visits + 1, lastAt: Date.now(), stage: '' });
  gfx.resetPost(); gfx.draw = (g) => g.clear(0.03, 0.03, 0.032); cut(1); audio.stopLoops(1.5); document.getElementById('hud').classList.remove('on'); await sheet(kind);
}
