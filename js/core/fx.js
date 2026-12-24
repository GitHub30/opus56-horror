// 画面の瞬間的な変化。大きな面積の明滅は 1 秒に 3 回を超えないようにしている。

import { gfx } from './gfx.js';
import { S, wait, tween, clock, ease, at } from './stage.js';
import { audio } from './audio.js';
import { META } from './assets.js';

// 何も映っていない視野。各検査の地になる
export const DARK = { base: [0.017, 0.017, 0.019], glow: [0.030, 0.030, 0.032], rad: 9.5, tex: 1, dust: 0.012 };
export const BLACK = { base: [0.004, 0.004, 0.005], glow: [0.004, 0.004, 0.004], rad: 9, tex: 1, dust: 0 };

export async function fadeTo(v, ms = 700) { const a = gfx.post.bright; await tween(ms, (p) => { gfx.post.bright = a + (v - a) * p; }, ease.io); }
export function cut(v = 0) { gfx.post.bright = v; }

export async function glitch(ms = 260, level = 0.6) {
  const t0 = clock.t; gfx.post.glitch = level; gfx.post.ca = 0.006;
  await wait(ms); if (clock.t - t0 >= ms - 1) { gfx.post.glitch = 0; gfx.post.ca = 0; }
}

// 目の前に来る。顔は一度だけ、明滅はさせない
export async function jump({ ms = 900, vol = 1 } = {}) {
  const t0 = clock.t, prev = gfx.draw, m = META.face; if (!m) return;
  const gap = (m.eyeR[0] - m.eyeL[0]) * m.w, ex = (m.eyeL[0] + m.eyeR[0]) / 2, ey = (m.eyeL[1] + m.eyeR[1]) / 2;
  audio.jump(vol); gfx.resetPost({ grain: 0.12, vig: 0.3, ca: 0.004 });
  gfx.draw = (g, t) => {
    const p = Math.min(1, (t - t0) / 150), q = (t - t0) / ms, k = 0.62 + 0.42 * ease.out(p) + q * 0.16;
    g.clear(0, 0, 0);
    // 目は、いつも画面の少し上。口が下端にかかるまで寄る
    const H = Math.min(S.H * 1.62, S.W * 0.64 / gap * m.h) * k, W = H * m.w / m.h, j = 9 * Math.exp(-q * 2.2);
    g.sprite('face', S.W / 2 + (0.5 - ex) * W + (Math.random() - 0.5) * j, S.H * 0.41 + (0.5 - ey) * H + (Math.random() - 0.5) * j, W, H, { bright: 1.12, rot: (Math.random() - 0.5) * 0.012 });
  };
  await wait(ms); gfx.draw = prev; cut(0); gfx.resetPost({ bright: 0 });
}

export const spot = (g, x, y, r, a = 1, col = [1, 1, 1]) => { const p = at(x, y); g.dot(p.x, p.y, Math.max(2, r * S.ppd), col, a); };
