// 静止画。20 秒間、中心へ吸い込まれる輪を見たあとでは、止まった写真がこちらへ膨らんで見える(運動残効)。

import { S, clock, wait, input, waitPress, setField, tween, lerp, clamp } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload } from '../core/voice.js';
import { figure } from '../core/figure.js';
import { META } from '../core/assets.js';
import { fadeTo, cut } from '../core/fx.js';

// 廊下の写真。消失点を固視点に合わせる
export function hall(g, d, { bright = 0.62, fig = 1, blur = 0, zoom = 1, view = 'front', dx = 0 } = {}) {
  const m = META.hall; g.clear(0, 0, 0); if (!m) return;
  const k = Math.max(S.W / m.w, S.H / m.h) * 1.12 * zoom, w = m.w * k, h = m.h * k;
  const x = clamp(S.fix.x + (0.5 - m.vx) * w, S.W - w / 2, w / 2), y = clamp(S.fix.y + (0.5 - m.vy) * h, S.H - h / 2, h / 2);
  g.sprite('hall', x, y, w, h, { bright, blur });
  if (d) figure(g, view, d, { dx, x: x + (m.vx - 0.5) * w, eye: 0.8, bright: fig * lerp(0.5, 0.13, clamp((d - 1) / 7, 0, 1)), darkB: 0.55, blur: d > 5 ? 0.6 : 0 });
}

export async function still() {
  S.dbg = null; setField(false, 'center'); ui.hud('休憩'); ui.subMode('low'); gfx.resetPost({ bright: 0, grain: 0.02, vig: 0.2 }); audio.loop('hum', 'hum', 0.07);
  let mode = 'rings', phase = 0, last = clock.t; const st = { d: 8.2, k: 0 };
  gfx.draw = (g) => { const t = clock.t; if (mode === 'rings') { phase += (t - last) / 1000 * 1.5; g.rings(phase, { freq: 1.75, level: 0.4 }); g.dot(S.fix.x, S.fix.y, Math.max(3, 0.13 * S.ppd), [0.92, 0.16, 0.12], 1, { add: false }); } else hall(g, st.d); last = t; };
  preload('s_rest', 's_still', 's_move', 's_not', 's_more', 'w_moved', 's_talk');
  document.body.classList.add('testing'); fadeTo(1, 1500).catch(() => {});
  await say('s_rest'); await wait(17500);

  // 一枚目
  mode = 'photo'; gfx.post.grain = 0.075; gfx.post.vig = 0.75; audio.play('shutter2', { vol: 0.35 }); audio.loop('hum', 'hum', 0.03, { fade: 0.4 });
  say('s_still', { hold: false }); input.enabled = true; const p1 = waitPress(9500); p1.catch(() => {});
  await wait(2300); say('s_move', { hold: false }); await wait(2600); await p1; input.enabled = false; audio.play('beep', { vol: 0.2 }); await wait(400); await say('s_not', { gap: 900 });

  // 二枚目。さっきより近い
  mode = 'rings'; gfx.post.grain = 0.02; gfx.post.vig = 0.2; audio.play('shutter1', { vol: 0.3 }); await say('s_more', { gap: 0 }); await wait(11000);
  mode = 'photo'; st.d = 4.1; gfx.post.grain = 0.075; gfx.post.vig = 0.75; audio.play('shutter2', { vol: 0.35 });
  say('s_still', { hold: false }); input.enabled = true; await waitPress(8000); input.enabled = false; audio.play('beep', { vol: 0.2 }); await wait(300); await say('s_not', { gap: 1300 });
  audio.loop('hum', null, 0, { fade: 0.8 }); await wait(900);
  await say('w_moved', { az: 172, dist: 0.28, gap: 1100 }); await say('s_talk', { gap: 1200 });

  // もう誰も「静止画です」とは言わない
  audio.loop('dread', 'dread', 0.2, { fade: 3 }); let s = 0, acc = 0;
  await tween(6400, (p) => { const q = p * p * p; st.d = lerp(4.1, 0.86, q); if (q > acc) { acc += 0.17; audio.step(s++, { az: 0, dist: Math.max(0.5, st.d), vol: 0.9 }); } gfx.post.ca = q * 0.004; });
  cut(0); gfx.post.ca = 0; audio.play('crack', { az: 0, dist: 0.4, vol: 0.9 }); audio.loop('dread', null, 0, { fade: 0.12 }); document.body.classList.remove('testing'); await wait(1900);
}
