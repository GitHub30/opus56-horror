// 順応検査。灰色の霧の中で、薄紅色の子が 12 人、輪になっている。時計回りに一人ずつ、一瞬だけ消える。
// 中央を見つめていると、消えた場所を「緑色の子」が走りはじめる(ライラック・チェイサー錯視)。
// 緑色の画素は、一度も描いていない。

import { S, clock, wait, input, waitPress, setField, tween } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload, info, track } from '../core/voice.js';
import { stageClass } from '../core/stage.js';
import { P } from '../core/store.js';
import { fadeTo, cut } from '../core/fx.js';

const FOG = [0.545, 0.55, 0.555], PINK = [0.735, 0.485, 0.69], N = 12, STEP = 112;

export async function kagome() {
  S.dbg = null; setField(false, 'center'); ui.hud('順応検査'); ui.subMode('low'); gfx.resetPost({ bright: 0, grain: 0.008, vig: 0 }); audio.silence(0.5);
  const st = { a: 0, on: true, chase: false, t0: 0, tall: 0, none: false };
  gfx.draw = (g) => {
    g.clear(...FOG); const R = Math.min(6.4 * S.ppd, Math.min(S.W, S.H) * 0.318), H = R * 0.5, gap = st.chase ? Math.floor((clock.t - st.t0) / STEP) % N : -1;
    if (st.on) for (let i = 0; i < N; i++) {
      if (i === gap) continue; const r = i / N * Math.PI * 2, x = S.fix.x + Math.sin(r) * R, y = S.fix.y - Math.cos(r) * R;
      // 六時の位置 ―― あなたの真後ろにあたる場所だけ、いつのまにか背が高い
      if (i === 6 && st.tall > 0) { const h = H * (1 + 0.72 * st.tall) / 0.84; g.sprite('tall', x, y + H * 0.5 - 0.42 * h, h / 2, h, { mode: 1, tint: PINK, blur: 3.6, a: st.a }); continue; }
      g.sprite('kid', x, y, H * 0.75, H, { mode: 1, tint: PINK, blur: 2.7, a: st.a });
    }
    g.dot(S.fix.x, S.fix.y, Math.max(3.4, 0.14 * S.ppd), [0.12, 0.12, 0.13], 1, { add: false }); g.dot(S.fix.x, S.fix.y, Math.max(1.4, 0.05 * S.ppd), [1, 1, 1], 1, { add: false });
  };
  preload('k_title', 'cal_fix', 'k_green', 'k_none', 'k_nobody', 'w_dare'); const kids = track('kagome').catch(() => null), low = track('kagome_low').catch(() => null);
  document.body.classList.add('testing'); stageClass('light', true); await fadeTo(1, 1800); await tween(2200, (p) => { st.a = p; });
  await say('k_title', { gap: 300 }); await say('cal_fix', { gap: 400 }); st.chase = true; st.t0 = clock.t; await say('k_green', { gap: 600 });

  // 緑色の子が見えたら
  input.enabled = true; let pressed = false; waitPress(60000).then((t) => { if (t) { pressed = true; audio.play('beep', { vol: 0.16 }); } }).catch(() => {});
  const K = info('_kagome'), kb = await kids, lb = await low, h1 = audio.playBuffer(kb, { bus: 'music', vol: 0.5, rev: 0.35 }), h2 = audio.playBuffer(lb, { bus: 'music', vol: 0.001, rev: 0.25, az: 180, dist: 5 }), t0 = clock.t;
  h2.vol(0.95, 14); h2.move(180, 0.45, 0, K.end); const at = (s) => wait(Math.max(0, s * 1000 - (clock.t - t0)));
  let told = false; const tell = async () => { if (pressed && !told) { told = true; h1.vol(0.24, 0.3); await say('k_none', { gap: 200 }); h1.vol(0.5, 0.8); } };
  try {
    while (clock.t - t0 < K.phrases[3] * 1000) { await tell(); await wait(80); }
    tween(5200, (p) => { st.tall = p; }).catch(() => {});
    while (clock.t - t0 < K.phrases[5] * 1000 - 3600) { await tell(); await wait(80); }
    h1.vol(0.12, 4.5);                       // 子どもの声が、ひとりずつ抜けていく
    await at(K.last[0]); h1.stop(0.4); await at(K.last[1] - 0.15); h2.stop(0.05);
    st.on = false; input.enabled = false;    // 輪が消える。目には、緑色の輪が残る
    if (P.friend) document.title = P.friend;
    await wait(1100); await say('k_nobody', { gap: 1900 });
  } finally { h1.stop(0.1); h2.stop(0.1); stageClass('light', false); input.enabled = false; }
  cut(0); await wait(900); await say('w_dare', { az: 180, dist: 0.2, vol: 1.25, gap: 1600 });
  document.body.classList.remove('testing'); document.title = '見えたら、押してください。';
}
