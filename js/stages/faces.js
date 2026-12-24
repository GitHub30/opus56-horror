// 顔の検査。目の高さをそろえた普通の証明写真を、視野の左右で次々に替える。
// 中央を見ていると、脳が前の顔との差を誇張して、どの顔も化け物に見える(フラッシュト・フェイス・ディストーション)。
// 写真そのものは、一枚も歪めていない。

import { S, clock, wait, input, onPress, setField, tween, shuffle } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload } from '../core/voice.js';

import { META } from '../core/assets.js';
import { fadeTo, cut } from '../core/fx.js';

const cell = (i) => { const m = META.ids, c = i % m.cols, r = Math.floor(i / m.cols), p = 0.0012; return [c / m.cols + p, r / m.rows + p, (c + 1) / m.cols - p, (r + 1) / m.rows - p]; };

export async function faces() {
  S.dbg = { kind: 'none' }; setField(true, 'center'); ui.hud('顔の検査'); ui.subMode('low'); gfx.resetPost({ bright: 0, grain: 0.03, vig: 0.15 }); audio.silence(0.4);
  const n = META.ids.n; let a = shuffle([...Array(n).keys()]), b = [...a.slice(Math.floor(n / 2)), ...a.slice(0, Math.floor(n / 2))], k = -1, t0 = 0, run = false, still = 0; const st = { a: 0, grid: 0, reveal: 0, last: 0, near: 0 };
  const FL = 236;
  gfx.draw = (g) => {
    g.clear(0.02, 0.02, 0.021); const m = META.ids, H = Math.min(8.4 * S.ppd, S.H * 0.66), W = H * m.cw / m.ch, dx = Math.max(W * 0.5 + 1.15 * S.ppd, 4.3 * S.ppd);
    if (st.grid <= 0) {
      const i = run ? Math.floor((clock.t - t0) / FL) : still; if (run && i !== k) { k = i; still = i; audio.play('click', { vol: 0.13, rate: 0.7, rev: 0.05 }); }
      const y = S.fix.y + (0.5 - m.eye) * H; g.sprite('ids', S.fix.x - dx, y, W, H, { uv: cell(a[i % n]), a: st.a, bright: 0.86 }); g.sprite('ids', S.fix.x + dx, y, W, H, { uv: cell(b[i % n]), a: st.a, bright: 0.86 });
      g.dot(S.fix.x, S.fix.y, Math.max(3, 0.13 * S.ppd), [0.95, 0.2, 0.15], st.a); return;
    }
    // 一覧
    const cols = S.W > S.H ? 5 : 3, rows = Math.ceil(15 / cols), gw = S.W * 0.92, gh = S.H * (S.W > S.H ? 0.74 : 0.78), ch = Math.min(gh / rows, gw / cols * m.ch / m.cw) * 0.95, cw = ch * m.cw / m.ch, z = 1 + st.near * 3.1;
    const cxs = (i) => (i % cols - (cols - 1) / 2) * cw * 1.07, cys = (i) => (Math.floor(i / cols) - (rows - 1) / 2) * ch * 1.06; const ox = cxs(14) * st.near, oy = cys(14) * st.near;
    for (let i = 0; i < 15; i++) {
      const x = S.W / 2 + (cxs(i) - ox) * z, y = S.H * 0.47 + (cys(i) - oy) * z, w = cw * z, hh = ch * z; const v = Math.max(0, Math.min(1, st.grid * 15 - i * 0.9));
      if (i < n && i < 14) g.sprite('ids', x, y, w, hh, { uv: cell(i), a: v, bright: 0.8 * (1 - 0.5 * st.near) });
      else if (i === 14) {
        // 最後の一枚。人物のいるはずの場所が空いていて、うしろだけが写っている
        g.sprite('ids', x, y, w, hh, { uv: cell(14), a: v, bright: 0.8 });
      }
    }
  };
  preload('f_title', 'cal_fix', 'f_normal', 'f_brain', 'f_prev', 'f_comp', 'f_yours', 'p1_see'); document.body.classList.add('testing');
  await fadeTo(1, 700); await say('f_title', { gap: 300 }); await say('cal_fix', { gap: 300 }); await tween(700, (p) => { st.a = p; });
  audio.loop('dread', 'dread', 0.05, { fade: 1 }); run = true; t0 = clock.t; input.enabled = true; let knew = 0; const off = onPress(() => { knew++; audio.play('beep', { vol: 0.2 }); });
  try { audio.loop('dread', 'dread', 0.26, { fade: 20 }); await wait(24500); } finally { off(); input.enabled = false; }
  run = false; audio.loop('dread', null, 0, { fade: 0.08 }); await wait(1300);
  if (knew) await say('p1_see', { gap: 600 });
  await say('f_normal', { gap: 700 }); await say('f_brain', { gap: 900 }); await tween(500, (p) => { st.a = 1 - p; });
  document.body.classList.remove('testing'); say('f_prev', { hold: false }); st.grid = 0.001; await tween(3000, (p) => { st.grid = Math.max(0.001, p); }); await wait(2300);
  await say('f_comp', { gap: 3400 }); tween(5200, (p) => { st.near = p * p * (3 - 2 * p); }).catch(() => {}); await wait(2600); await say('f_yours', { gap: 1700 });
  cut(0); audio.play('shutter3', { vol: 0.5 }); await wait(1300);
}
