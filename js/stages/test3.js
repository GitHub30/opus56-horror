// 第三検査(近見・30センチ)
//
// 押した光は消えずに残る。残った点が、うずくまった人の関節だったと分かるころには、
// ずっと見つめていた固視点が、その人の片目の中の反射だったことも分かる。

import { S, clock, wait, input, waitPress, setField, rand, shuffle, tween, lerp, ease, clamp, smooth, pxPerM } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload } from '../core/voice.js';
import { P } from '../core/store.js';
import { META } from '../core/assets.js';
import { tall } from '../core/figure.js';
import { BLACK, fadeTo, cut } from '../core/fx.js';

const EYE = 0.031; // 瞳孔間距の半分(m)。30cm の距離では、両目は 12 度離れる
// 関節の位置(m)。x 右、y 上、z 手前。身長 165cm での値
const CROUCH = { crown: [0, 1.03, 0.1], brimL: [-0.17, 0.89, 0.12], brimR: [0.17, 0.89, 0.12], shL: [-0.18, 0.67, 0.08], shR: [0.18, 0.67, 0.08], elL: [-0.25, 0.42, 0.2], elR: [0.25, 0.42, 0.2], wrL: [-0.07, 0.3, 0.36], wrR: [0.08, 0.28, 0.36], hipL: [-0.11, 0.2, -0.16], hipR: [0.11, 0.2, -0.16], knL: [-0.15, 0.5, 0.24], knR: [0.15, 0.5, 0.24], anL: [-0.11, 0.06, 0.05], anR: [0.11, 0.06, 0.05], eye: [-EYE, 0.79, 0.19], eye2: [EYE, 0.79, 0.19] };
const STAND = { crown: [0, 1.72, 0], brimL: [-0.17, 1.575, 0.03], brimR: [0.17, 1.575, 0.03], shL: [-0.19, 1.34, 0], shR: [0.19, 1.34, 0], elL: [-0.25, 1.05, -0.02], elR: [0.25, 1.05, -0.02], wrL: [-0.27, 0.78, 0.04], wrR: [0.27, 0.78, 0.04], hipL: [-0.1, 0.86, 0], hipR: [0.1, 0.86, 0], knL: [-0.1, 0.47, 0.02], knR: [0.1, 0.47, 0.02], anL: [-0.1, 0.09, 0], anR: [0.1, 0.09, 0], eye: [-EYE, 1.5, 0.09], eye2: [EYE, 1.5, 0.09] };
const JOINTS = Object.keys(CROUCH).filter((k) => !k.startsWith('eye'));

export async function test3() {
  S.dbg = null; setField(true, 'center'); gfx.resetPost({ bright: 0, grain: 0.055 }); ui.subMode('below', 1.9); ui.hud('第三検査', P.eye === 'R' ? '右眼' : '左眼', '0.3 m'); audio.silence(0.3);
  const k = tall() / 1.65, lit = {}, st = { d: 3.6, up: 0, walk: 0, breathe: 0, face: 0, burn: 0, eye2: 0, blink: 0, sway: 0, joints: 1, fixr: 0.12 };
  const pose = (n) => { const a = CROUCH[n], b = STAND[n], hd = n === 'crown' || n.startsWith('brim') || n.startsWith('eye'), q = ease.io(clamp(hd ? st.up * 1.35 - 0.35 : st.up * 1.12, 0, 1)); return [0, 1, 2].map((i) => lerp(a[i], b[i], q) * k); };
  // 歩き。正面から見た脚と腕の振り、上下動、左右の揺れ
  const gait = (n, v) => { const w = st.walk; if (w <= 0) return v; const ph = st.sway, s = Math.sin(ph), c = Math.cos(ph), L = n.endsWith('L') ? 1 : -1; let [x, y, z] = v; y += 0.022 * Math.abs(c) * w; x += 0.024 * s * w; if (n.startsWith('an')) { z += 0.24 * s * L * w; y += Math.max(0, 0.09 * c * L) * w; } if (n.startsWith('kn')) { z += 0.15 * s * L * w; y += Math.max(0, 0.05 * c * L) * w; } if (n.startsWith('wr')) { z -= 0.16 * s * L * w; } if (n.startsWith('el')) { z -= 0.08 * s * L * w; } return [x, y, z]; };
  const breathe = (n, v, t) => { if (!st.breathe) return v; const q = Math.sin(t * 0.00155) * st.breathe, top = n.startsWith('sh') || n.startsWith('el') || n === 'crown' || n.startsWith('brim') ? 1 : n.startsWith('wr') ? 0.4 : 0; return [v[0] * (1 + 0.035 * q * (n.startsWith('sh') ? 1 : 0)), v[1] + 0.016 * q * top, v[2]]; };
  const proj = (n, t) => { const e = gait('eye', pose('eye')), v = breathe(n, gait(n, pose(n)), t), pm = pxPerM(Math.max(0.12, st.d - (v[2] - e[2]))); return { x: S.fix.x + (v[0] - e[0]) * pm, y: S.fix.y - (v[1] - e[1]) * pm, s: 3.6 / Math.max(0.12, st.d - (v[2] - e[2])) }; };
  gfx.draw = (g, t) => {
    g.field({ ...BLACK, base: [0.005, 0.005, 0.006], glow: [0.008, 0.008, 0.01] });
    // 暗さに慣れたころ、点のまわりに顔があることに気づく
    if (st.face > 0 && META.face) { const m = META.face, dist = 2 * EYE * pxPerM(Math.max(st.d, 0.3)), H = dist / ((m.eyeR[0] - m.eyeL[0]) * m.w / m.h), W = H * m.w / m.h, tw = Math.sin(t * 0.0011) * 0.012; g.sprite('face', S.fix.x - (m.eyeL[0] - 0.5) * W, S.fix.y - (m.eyeL[1] - 0.5) * H, W, H, { bright: st.burn || st.face * (1 + tw), blur: st.burn ? 0 : 0.6 }); if (st.burn) return; }
    if (st.blink < 0.5) { const r = Math.max(2.3, st.fixr * S.ppd); g.dot(S.fix.x, S.fix.y, r, [1, 1, 1], 1); if (st.eye2 > 0) { const m = META.face, dx = 2 * EYE * pxPerM(Math.max(st.d, 0.3)), sl = m ? (m.eyeR[1] - m.eyeL[1]) * m.h / ((m.eyeR[0] - m.eyeL[0]) * m.w) : 0; g.dot(S.fix.x + dx, S.fix.y + sl * dx, r, [1, 1, 1], st.eye2); } }
    for (const n of JOINTS) if (lit[n]) { const p = proj(n, t), a = Math.min(1, (t - lit[n].t) / 60) * lit[n].a * st.joints; if (a > 0) g.dot(p.x, p.y, Math.max(2.4, 0.13 * S.ppd * Math.sqrt(Math.min(6, p.s))), [1, 0.98, 0.94], a * 0.95); }
  };
  preload('t3_peer', 't3_title', 't3_stay', 't3_all', 't3_eye', 'w_seen', 'fp'); document.body.classList.add('testing');
  audio.loop('hum', 'hum', 0.05); await say('t3_peer', { gap: 700 }); await fadeTo(1, 900); await say('t3_title', { gap: 400 }); await say('t3_stay', { gap: 700 });

  // 形が最後まで分からないよう、体のあちこちを飛び回る順に出す
  const q = shuffle(['shL', 'knR', 'elR', 'anL', 'wrL', 'hipR', 'elL', 'anR']).concat(shuffle(['shR', 'hipL', 'knL', 'wrR']), shuffle(['brimL', 'brimR']), ['crown']); input.enabled = true; let miss = 0;
  while (q.length) {
    const n = q.shift(), p = proj(n, clock.t); audio.play(`shutter${q.length % 4}`, { az: clamp((p.x - S.fix.x) / S.ppd * 3, -80, 80), dist: 1, vol: 0.24 }); await wait(rand(210, 330)); lit[n] = { t: clock.t, a: 1 };
    const r = await waitPress(miss > 5 ? 900 : 3200); if (r === null && miss <= 5) { miss++; lit[n].a = 0; delete lit[n]; q.push(n); await wait(500); } else { audio.play('beep', { vol: 0.2 }); await wait(rand(300, 620) * (q.length > 6 ? 1 : 0.8)); }
  }
  input.enabled = false; await wait(900); await say('t3_all', { gap: 900 }); audio.loop('hum', null, 0, { fade: 1.4 }); await wait(1900);

  // 呼吸している
  const br = () => audio.play('breath2', { az: 0, dist: st.d * 0.7, vol: 0.85, rev: 0.5 }); br(); await tween(2600, (p) => { st.breathe = p; }); await wait(2700); br(); await wait(3000);
  // 立ち上がる
  audio.play('bones2', { az: 0, dist: 2.2, vol: 1.1 }); audio.play('cloth2', { az: 0, dist: 2.2, vol: 0.8 }); await tween(3400, (p) => { st.up = p; if (p > 0.6 && !st.b) { st.b = 1; audio.play('bones', { az: 0, dist: 2, vol: 1 }); } }); await wait(1500);
  // 歩いてくる。目は、固視点から一度も動かない
  audio.loop('dread', 'dread', 0.16, { fade: 5 }); let i = 0;
  for (const [to, ms] of [[3.1, 900], [2.6, 860], [2.15, 800], [1.72, 740], [1.32, 700], [0.95, 680], [0.62, 760], [0.3, 1500]]) {
    const a = st.d, s0 = st.sway; await tween(ms, (p) => { st.d = lerp(a, to, ease.io(p)); st.sway = s0 + Math.PI * p; st.walk = Math.min(1, st.walk + 0.02); st.fixr = lerp(0.12, 0.2, smooth(1.5, 0.3, st.d)); st.joints = smooth(0.3, 0.75, st.d); }); audio.step(i++, { az: 0, dist: Math.max(0.35, to), vol: 0.95 });
  }
  st.walk = 0; audio.loop('dread', null, 0, { fade: 0.3 }); await wait(1300);
  audio.loop('breath', 'breath', 0.42, { az: 0, dist: 0.3, bus: 'sfx', fade: 1 }); await tween(5200, (p) => { st.face = 0.17 * ease.in(p); }); await wait(900);
  audio.play('blink', { az: 0, dist: 0.3, vol: 0.8 }); st.eye2 = 1; await wait(1500); await say('t3_eye', { gap: 1300 });
  const wink = async () => { st.blink = 1; const f = st.face; st.face = f * 0.35; audio.play('blink', { az: 0, dist: 0.25, vol: 1 }); await wait(130); st.blink = 0; st.face = f; }; await wink(); await wait(1500); await wink(); await wait(260); await wink(); await wait(1100);
  await say('w_seen', { az: -70, dist: 0.16, vol: 1.2, gap: 380 }); ui.hush();
  // 一度だけ、写真のように光る。暗さに慣れた目には、真っ暗になったあとも、同じ場所に顔が残る
  audio.loop('breath', null, 0, { fade: 0.05 }); st.burn = 1.3; audio.jump(0.9); await wait(210); cut(0); await wait(5200); document.body.classList.remove('testing');
}
