// 第二検査(中間・1メートル) ―― だるまさんがころんだ
//
// 背中を向けて唱えているあいだだけ、光に「見えた」と答えられる。
// 振り向いているときに押せば、見えていることがばれる。
// 正しく押すたびに、一歩近づく。近づいているのは、付き添いではなく、押しているあなたのほう。

import { S, clock, wait, input, onPress, extent, setField, rand, pick, tween, ease, lerp, clamp, at } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload, info } from '../core/voice.js';
import { P, save } from '../core/store.js';
import { figure } from '../core/figure.js';
import { Report } from '../core/report.js';
import { META } from '../core/assets.js';
import { BLACK, fadeTo, cut, glitch, jump } from '../core/fx.js';

export const T2 = { ok: 0, seen: 0, miss: 0, d: 5, dead: 0 };
const NEED = 9;

export async function test2() {
  T2.dead = 0; let r; do { r = await round(T2.dead); if (r === 'dead') { T2.dead++; await death(); } } while (r === 'dead');
  await wait(300);
}

async function round(dead) {
  setField(true, 'auto'); gfx.resetPost({ bright: 0, grain: 0.06 }); ui.subMode('below', 3.2); audio.silence(0.4);
  const st = { d: 5.2, name: 'front', sq: 1, lit: 1, tilt: 0, x: 0 }, lights = []; const hud = () => ui.hud('第二検査', P.eye === 'R' ? '右眼' : '左眼', `${st.d.toFixed(1)} m`);
  Object.assign(T2, { ok: 0, seen: 0, miss: 0, d: 5 }); hud();
  gfx.draw = (g, t) => {
    g.field({ ...BLACK, base: [0.008, 0.008, 0.009], glow: [0.02, 0.021, 0.024], rad: 13 });
    figure(g, st.name, st.d, { bright: st.lit * lerp(0.62, 0.3, clamp((st.d - 1) / 4, 0, 1)), squeeze: st.sq, rot: st.tilt, dx: st.x, darkB: 0.12, blur: 0 });
    for (const l of lights) if (!l.off) { const p = at(l.x, l.y), k = Math.min(1, (t - l.t0) / 60); g.dot(p.x, p.y, Math.max(3.2, 0.25 * S.ppd), [1, 0.98, 0.93], k * (0.9 + 0.1 * Math.sin(t * 0.02))); }
  };
  preload('t2_title', 'w_play', 'w_rule', 'daru_a', 'daru_b', 'daru_c', 'daru_d', 'daru_e', 'daru_f', 'w_saw1', 'w_saw2', 'w_saw3', 'w_caught', 't2_missed', 't2_touch', 't2_end', 'dead_stop', 'dead_again');
  document.body.classList.add('testing');
  if (!dead) { audio.loop('hum', 'hum', 0.05); await say('t2_title', { gap: 400 }); await say('t_press', { gap: 300 }); await fadeTo(1, 2600); await wait(1500); audio.loop('hum', null, 0, { fade: 1 }); await say('w_play', { az: 0, dist: 1.4, gap: 900 }); await say('w_rule', { az: 0, dist: 1.1, gap: 900 }); } else { await fadeTo(1, 900); await say('w_rule', { az: 0, dist: 1.1, gap: 600 }); }

  const turn = async (to) => { audio.play(to === 'front' ? 'cloth1' : 'cloth0', { az: 0, dist: Math.max(0.6, st.d * 0.6), vol: 0.9 }); if (to === 'front') audio.play('crack', { az: 0, dist: Math.max(0.6, st.d * 0.5), vol: 0.9 }); const ms = to === 'front' ? 120 : 520; await tween(ms / 2, (p) => { st.sq = lerp(1, 0.2, p); }); st.name = to; await tween(ms / 2, (p) => { st.sq = lerp(0.2, 1, p); }); };

  // facing: 'away' | 'watch'。振り向いた直後の 170ms は、もう指が動いてしまっていたとみなす
  S.dbg = { kind: 'daru', lights, away: () => facing === 'away' };
  let facing = 'watch', since = clock.t, busy = false, over = false, missed = 0; const limit = dead === 0 ? 4 : dead === 1 ? 6 : 99; const seenQ = [];
  const off = onPress((t) => {
    if (over) return; const l = lights.find((q) => !q.off);
    if (facing === 'watch' && t - since > 170) { if (!busy) seenQ.push(t); return; }
    if (!l) return; l.off = true; T2.ok++; audio.play('beep', { vol: 0.28 }); const a = st.d, b = Math.max(1.15, a - 0.44); audio.play(`step${T2.ok % 5}`, { vol: 0.5, rate: 0.86 }); tween(520, (p) => { st.d = lerp(a, b, p); }, ease.io).then(hud).catch(() => {});
  });

  // 見られた
  const caught = async () => {
    busy = true; T2.seen++; const a = st.d, b = Math.max(0.9, a - 0.75); audio.play('impact', { vol: 0.32 }); glitch(300, 0.8).catch(() => {}); st.d = b; st.lit = 1.25; hud(); if (T2.seen >= limit || b <= 0.92 && limit < 99 && T2.seen >= 3) return true;
    await wait(500); st.tilt = (T2.seen % 2 ? 1 : -1) * 0.05 * T2.seen; await say(['w_saw1', 'w_saw2', 'w_saw3'][Math.min(2, T2.seen - 1)], { az: pick([-28, 28]), dist: 0.5, gap: 500 }); st.lit = 1; busy = false; return false;
  };

  const e = extent(), spots = () => { for (let i = 0; i < 40; i++) { const x = rand(-Math.min(e.nasal - 1.2, 11), Math.min(e.temporal - 2, 12)), y = rand(-Math.min(e.v - 2, 6.5), Math.min(e.v - 1.6, 6.5)); if (Math.hypot(x, y) > 3.2 && !(Math.abs(x - 15.5) < 4) && lights.every((l) => l.off || Math.hypot(l.x - x, l.y - y) > 3)) return { x, y }; } return { x: 4, y: 3 }; };
  const chants = ['daru_a', 'daru_b', 'daru_f', 'daru_c', 'daru_d', 'daru_a', 'daru_e', 'daru_c', 'daru_f', 'daru_d', 'daru_b', 'daru_c'];
  let n = 0, dead2 = false; input.enabled = true; audio.loop('heart', 'heart', 0.001, { bus: 'sfx' });
  try {
    await wait(700);
    while (T2.ok < NEED && !dead2) {
      // 背中を向ける
      await turn('back'); facing = 'away'; since = clock.t; st.tilt *= 0.5;
      const id = chants[n % chants.length], m = info(id), T = m.turn * 1000, t0 = clock.t; n++;
      say(id, { hold: false, sub: false, az: 0, dist: Math.max(0.5, st.d * 0.42), vol: 1.15, rev: 0.5 }); ui.chant(m.s, T).catch(() => {}); audio.loop('hum', 'hum', 0.02, { fade: 0.3 });
      const k = T2.ok < 2 ? 1 : T > 2000 ? 2 : 1, times = Array.from({ length: k }, (_, i) => (i === 0 ? rand(0.12, 0.45) : rand(0.6, 0.93)) * T);
      for (const at0 of times) { await wait(Math.max(0, t0 + at0 - clock.t)); if (T2.ok + lights.filter((l) => !l.off).length < NEED + 1) { const p = spots(); lights.push({ ...p, t0: clock.t, n }); audio.play(`shutter${n % 4}`, { az: clamp(S.side * p.x * 4, -80, 80), dist: 1, vol: 0.22 }); } }
      await wait(Math.max(0, t0 + T - clock.t));
      // 振り向く
      facing = 'watch'; since = clock.t; audio.loop('hum', null, 0, { fade: 0.05 }); await turn('front');
      const until0 = clock.t + rand(1300, 2700) - Math.min(600, n * 40); seenQ.length = 0;
      while (clock.t < until0 || busy) { if (seenQ.length && !busy) { seenQ.length = 0; if (await caught()) { dead2 = true; break; } } await wait(16); }
      if (dead2) break;
      // 二回ぶんのあいだ答えなかった光は、消える
      for (const l of lights) if (!l.off && n - l.n >= 1 && clock.t - l.t0 > 5200) { l.off = true; T2.miss++; if (missed++ < 2) { const a = st.d; tween(300, (p) => { st.d = lerp(a, Math.max(1.15, a - 0.4), p); }).then(hud).catch(() => {}); await say('t2_missed', { gap: 300 }); } }
    }
  } finally { off(); over = true; input.enabled = false; audio.loop('heart', null, 0); }
  T2.d = st.d; hud();
  if (dead2) return 'dead';

  // 最後の一回。唱え終わっても、振り向かない
  for (const l of lights) l.off = true; await turn('back'); const s0 = st.d; tween(3300, (p) => { st.d = lerp(s0, 0.98, p); }, ease.io).then(hud).catch(() => {});
  ui.chant(info('daru_e').s, info('daru_e').turn * 1000).catch(() => {}); await say('daru_e', { az: 0, dist: 0.6, vol: 1.1, rev: 0.4, gap: 0, sub: false }); audio.loop('hum', null, 0, { fade: 0.05 }); await wait(3400);
  audio.play('cloth2', { az: S.side * 95, dist: 0.25, vol: 0.9 }); await wait(700); await say('t2_touch', { gap: 1000 }); T2.d = 1; await fadeTo(0, 900); await say('t2_end', { gap: 500 });
  document.body.classList.remove('testing'); return 'ok';
}

async function death() {
  audio.silence(0.02); cut(1); gfx.post.bright = 0; await wait(1250); await say('w_caught', { az: 180, dist: 0.2, gap: 60, vol: 1.2 });
  ui.hush(); await jump({ ms: 950 }); await wait(2300); audio.loop('hum', 'hum', 0.05); await say('dead_stop', { gap: 900 }); await say('dead_again', { gap: 700 });
}

// ---- 結果票 2 -------------------------------------------------------------------

export async function report2() {
  setField(false, 'center'); ui.hud(); ui.subOff(); ui.subMode('low'); gfx.draw = (g) => g.clear(0.02, 0.02, 0.022); gfx.resetPost(); cut(1);
  const dur = `p2_dur${clamp(P.age, 10, 60)}`; preload('p2_near', 'p2_three', 'p2_saw', 'p2_treat', dur, 'p2_expire');
  const r = new Report(1420), yrs = { 10: '十', 20: '二十', 30: '三十', 40: '四十', 50: '五十', 60: '六十' }[clamp(P.age, 10, 60)];
  r.head('第二検査(中間 1.0m)', [['応答', `${T2.ok}回`, '見逃し', `${T2.miss}回`], ['見られて押した回数', '', '', `${T2.seen}回`], ['対象まで', '5.0m → 1.0m', '動いた側', '患者']]);
  const y0 = r.y; r.line('推定形状(拡大)', 16);
  const f = META.front, w = 430, u0 = f.cx - 0.5 * (f.collar + 0.2 - f.top) * f.h / f.w * 1.02, u1 = f.cx + 0.5 * (f.collar + 0.2 - f.top) * f.h / f.w * 1.02, v1 = f.collar + 0.2;
  const cu0 = Math.max(0, u0), cu1 = Math.min(1, u1), hh = (v1 - f.top + 0.01) * f.h / ((cu1 - cu0) * f.w) * w; r.halftone('front', (620 - w) / 2, r.y, w, hh, { uv: [cu0, Math.max(0, f.top - 0.01), cu1, v1], dark: 0.2, contrast: 1.35, cell: 3.4 }); const yFace = r.y; r.y += hh + 8;
  const y1 = r.y; r.rule(8); r.line('既往歴', 16); r.pair('三歳児健診', '視覚検査 受診済', '', ''); r.pair('当時の判定', '見える', '', ''); r.pair('処置', '見えなくする処置(両眼)', '', ''); const y2 = r.y; r.pair('効果', `およそ${yrs}年`, '残り', '0日'); r.gap(80); const y3 = r.y;
  r.mount(); audio.loop('hum', 'hum', 0.06); await wait(500); await r.print(y0 - 6, { ms: 50 }); await wait(300);
  audio.loop('dread', 'dread', 0.12, { fade: 8 }); await r.print(yFace + hh * 0.62, { ms: 98 }); say('p2_near', { hold: false }); await r.print(y1 - 4, { ms: 80 }); await wait(1300);
  say('p2_three', { hold: false }); await r.print(y2, { ms: 100 }); await wait(1700); await say('p2_saw', { gap: 900 }); await say('p2_treat', { gap: 900 });
  await say(dur, { gap: 500 }); await r.print(y3, { ms: 90 }); await say('p2_expire', { gap: 1700 });
  audio.loop('dread', null, 0, { fade: 1.5 }); await fadeTo(0, 200); await ui.fadeOut(600); save();
}
