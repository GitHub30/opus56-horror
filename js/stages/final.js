// 最終検査(眼内)。ここから先、怪物は画面のどこにもいない。
// 明暗と色を反転した顔を 30 秒見つめると、真っ白な画面に「元の顔」が残像として立つ。
// それは網膜に焼きついているので、目を動かしても、閉じても、ついてくる。

import { S, BLIND, clock, wait, input, onPress, setField, setFix, at, smooth, tween, lerp, ease } from '../core/stage.js';
import { stageClass } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload } from '../core/voice.js';
import { META } from '../core/assets.js';
import { P } from '../core/store.js';
import { fadeTo } from '../core/fx.js';

export async function final() {
  setField(true, 'center'); const eye = P.eye === 'R' ? '右眼' : '左眼'; ui.hud('最終検査', eye); ui.subMode('below', 6); gfx.resetPost({ bright: 0, grain: 0.012, vig: 0 }); audio.silence(0.4);
  const st = { mode: 'neg', t0: 0, red: null, ox: 0, oy: 0 };
  gfx.draw = (g, t) => {
    if (st.mode === 'neg') {
      const m = META.neg, H = Math.min(12.5 * S.ppd, S.H * 0.98), W = H * m.w / m.h, bg = m.bg || [0.9, 0.9, 0.9]; g.clear(bg[0], bg[1], bg[2]);
      const ex = (m.eyeL[0] + m.eyeR[0]) / 2, ey = (m.eyeL[1] + m.eyeR[1]) / 2 + 0.035; g.sprite('neg', S.fix.x + (0.5 - ex) * W, S.fix.y + (0.5 - ey) * H, W, H, { bright: 1, blur: 0.3 });
      g.dot(S.fix.x, S.fix.y, Math.max(5, 0.2 * S.ppd), [0.05, 0.05, 0.05], 1, { add: false }); g.dot(S.fix.x, S.fix.y, Math.max(2.6, 0.1 * S.ppd), [1, 1, 1], 1, { add: false });
    } else {
      // 無地。ゆっくりした明るさの波(約 0.4Hz)が、薄れていく残像を呼び戻す
      const v = 0.77 + 0.075 * Math.sin((t - st.t0) * 0.0026); g.clear(v, v * 0.995, v * 0.985);
      if (st.red && t > st.red.t0 && t < st.red.t0 + 620) { const p = at(BLIND.x, BLIND.y), k = smooth(0, 60, t - st.red.t0) * (1 - smooth(560, 620, t - st.red.t0)); g.dot(p.x, p.y, 1.0 * S.ppd, [0.8, 0.13, 0.1], k, { add: false }); }
      g.dot(S.fix.x + st.ox, S.fix.y + st.oy, Math.max(2.4, 0.08 * S.ppd), [0.2, 0.2, 0.2], 1, { add: false });
    }
  };
  preload('x_title', 'x_fix', 'x_dist', 'x_between', 'x_5m', 'x_1m', 'x_30', 'x_enter', 'x_c5', 'x_c4', 'x_c3', 'x_c2', 'x_c1', 'x_blank', 'x_press', 'w_both', 'x_noboth');
  document.body.classList.add('testing'); await say('x_title', { gap: 500 }); await say('x_fix', { gap: 500 }); stageClass('light', true); stageClass('halo', true); await fadeTo(1, 900);
  audio.loop('hum', 'hum', 0.05); const t0 = clock.t, until = (s) => wait(Math.max(0, t0 + s * 1000 - clock.t));
  await until(2.6); await say('x_dist', { gap: 500 }); await say('x_between', { gap: 700 });
  audio.loop('breath', 'breath', 0.12, { az: 0, dist: 0.6, bus: 'sfx', fade: 6 });
  ui.hud('最終検査', eye, '5.0 m'); await say('x_5m', { gap: 650 }); ui.hud('最終検査', eye, '1.0 m'); await say('x_1m', { gap: 650 }); ui.hud('最終検査', eye, '0.3 m'); await say('x_30', { gap: 700 });
  await say('x_enter', { gap: 400 }); await until(25.5);
  for (const n of [5, 4, 3, 2, 1]) { const a = clock.t; say(`x_c${n}`, { hold: false, sub: false }); await wait(Math.max(0, 1000 - (clock.t - a))); }

  // 画面は、ただの無地になる
  st.mode = 'blank'; st.t0 = clock.t; stageClass('halo', false); audio.silence(0.08); audio.loop('tin', 'tinnitus', 0.012, { fade: 1.5 }); ui.hud('最終検査', eye, '−24 mm');
  // 小さな点が、ゆっくり動く。目で追うと、残像の顔も、いっしょに動いてくる
  const x0 = S.fix.x; setFix('auto'); st.ox = x0 - S.fix.x;
  (async () => { const a = st.ox, b = a + S.side * Math.min(6 * S.ppd, S.W * 0.2), y = -1.4 * S.ppd; await wait(2500); await tween(2700, (p) => { st.ox = lerp(a, b, p); st.oy = y * p; }, ease.io); await wait(500); await tween(3000, (p) => { st.ox = lerp(b, 0, p); st.oy = y * (1 - p); }, ease.io); })().catch(() => {});
  let first = null, sync = 0; const flashes = []; S.dbg = { kind: 'final', flashes };
  const off = onPress((t) => { const f = flashes.find((q) => !q.used && t - q.t0 > 120 && t - q.t0 < 1500); if (f) { f.used = true; sync++; audio.play('beep', { vol: 0.12, rate: 1.5 }); } else if (first === null) { first = t; audio.play('beep', { vol: 0.16 }); } });
  try {
    await say('x_blank', { gap: 300 }); input.enabled = true; await say('x_press', { gap: 300 });
    const flash = () => { st.red = { t0: clock.t + 30, used: false }; flashes.push(st.red); };
    for (let i = 0; ; i++) {
      // 盲点にだけ出す光。片目を覆っていれば、絶対に見えない
      if (first !== null) { await wait(900); if (sync < 1) return 'C'; }
      if (sync >= 2) return 'D';
      if (i === 40) { say('w_both', { az: S.side * 150, dist: 0.22, hold: false, vol: 1.1 }); }
      if (i === 74) say('x_noboth', { hold: false });
      if (i >= 70 && (i - 70) % 38 === 0 && i < 70 + 38 * 5) flash();
      if (i > 70 + 38 * 5 + 6) return 'B'; await wait(100);
    }
  } finally { off(); input.enabled = false; stageClass('light', false); stageClass('halo', false); document.body.classList.remove('testing'); }
}
