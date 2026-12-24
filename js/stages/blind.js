// 盲点の測定と、王の遊び
//
// 盲点は視線の 15.5 度外側にある。だから「どこで消えたか」を押してもらえば、
// 1 度が何ピクセルかが分かり、画面から目までの距離まで逆算できる。カメラは要らない。

import { S, BLIND, clock, wait, until, input, waitPress, at, setField, setFix, isTouch, clamp, lerp, tween, ease, onPress } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui, h, svg } from '../core/ui.js';
import { say, preload } from '../core/voice.js';
import { P, save } from '../core/store.js';
import { META } from '../core/assets.js';
import { DARK, fadeTo, cut, spot } from '../core/fx.js';

const RED = [0.92, 0.16, 0.12];

export function guessPpd() {
  const w = Math.max(screen.width, screen.height), n = Math.min(screen.width, screen.height);
  if (isTouch() && n < 520) return 29;
  if (isTouch()) return 35;
  return w >= 2400 ? 41 : w >= 1900 ? 36 : w >= 1600 ? 40 : 44;
}
// 画面までの距離の推定。1 画素の実寸は機種からの推測なので、5cm 刻みに丸めて「約」を付ける
export function guessDist() {
  const w = Math.max(screen.width, screen.height), n = Math.min(screen.width, screen.height), hi = (window.devicePixelRatio || 1) > 1.2;
  const mm = isTouch() ? (n < 520 ? 0.16 : 0.192) : w >= 2400 ? 0.233 : w >= 1900 ? (hi ? 0.18 : 0.277) : w >= 1600 ? 0.22 : hi ? 0.2 : 0.23;
  return clamp(Math.round(S.ppd * mm * 57.3 / 50) * 5, 20, 90);
}

export const FIXING = { on: true };
const base = (g) => { g.field(DARK); if (FIXING.on) g.fixation(1); };

export async function hold() {
  // 縦持ちのスマートフォンでは、舞台のほうを横倒しにしてある
  if (!isTouch() || !S.rot) return;
  const box = h('div.dark', { style: { textAlign: 'center' } }, svg('svg', { class: 'phone', viewBox: '0 0 120 70' }, svg('rect', { x: 8, y: 8, width: 104, height: 54, rx: 8, fill: 'none', stroke: '#cfccc3', 'stroke-width': 2.5 }), svg('circle', { cx: 60, cy: 35, r: 3, fill: '#fff' })), h('p', { style: { fontSize: '16px', lineHeight: 2 } }, '端末を、横に持ってください。', h('br'), '顔から 30cm ほど離して、まっすぐに。'));
  ui.show(box); await ui.next(box, '持ちました'); await ui.fadeOut(300);
}

export async function blindspot() {
  S.eye = P.eye; S.side = P.eye === 'R' ? 1 : -1; S.door = P.door; S.ppd = guessPpd();
  setField(true, 'cal'); ui.hud('準備', P.eye === 'R' ? '右眼' : '左眼'); ui.subMode('above', 1.7);
  gfx.resetPost({ bright: 0 }); FIXING.on = false; gfx.draw = base; audio.loop('hum', 'hum', 0.08); fadeTo(1, 900).catch(() => {});
  const cover = P.eye === 'R' ? 'cal_coverL' : 'cal_coverR';
  preload(cover, 'cal_keep', 'cal_fix', 'cal_red', 'cal_in', 'cal_vanish', 'cal_notgone', 'cal_hole', 'cal_fill', 'cal_what', 'cal_done');
  await hold();
  await say(cover, { gap: 500 });
  await say('cal_keep', { gap: 500 });
  FIXING.on = true; audio.play('beep', { vol: 0.2, rate: 0.75 }); await wait(400);
  await say('cal_fix', { gap: 500 });
  document.body.classList.add('testing');

  let ok = false;
  for (let n = 0; n < 2 && !ok; n++) {
    ok = await measure();
    if (!ok && n === 0) await say('cal_retry', { gap: 500 });
  }
  if (!ok) S.ppd = guessPpd();
  S.calibrated = ok; S.distCm = guessDist(); save({ ppd: S.ppd });
  await reveal();
  document.body.classList.remove('testing');
}

async function measure() {
  const p0 = S.ppd = guessPpd(); setFix('cal');
  const dot = { x: 0, a: 0 }; const room = () => (S.side > 0 ? S.W - S.fix.x : S.fix.x) - 7, y = 1.3 * p0;
  gfx.draw = (g) => { base(g); if (dot.a > 0) g.dot(S.fix.x + S.side * dot.x, S.fix.y + y, 0.62 * p0, RED, dot.a); };
  const RT = 0.38, v = 3.1 * p0; S.dbg = { kind: 'sweep', dot };

  // 内側から外へ
  say('cal_red', { hold: false }); dot.x = 6 * p0; await tween(500, (p) => { dot.a = p; });
  let e1 = null;
  for (let k = 0; k < 3 && e1 === null; k++) { if (k) say('cal_red', { hold: false }); e1 = await sweep(dot, 6 * p0, room(), v, RT, p0 * 8); }
  audio.play('beep', { vol: 0.25 }); dot.a = 0; if (e1 === null) return false;
  await wait(700);

  // 外から内へ。画面が狭くて外縁まで届かない端末では省く
  const far = Math.min(room(), e1 * (24.5 / 12.75)); let e2 = null;
  if (far > e1 * (19.4 / 12.75)) {
    say('cal_in', { hold: false }); dot.x = far; await wait(900); await tween(400, (p) => { dot.a = p; }); await wait(700);
    e2 = await sweep(dot, far, e1 * 0.55, -v * 0.85, RT, 0); audio.play('beep', { vol: 0.25 }); dot.a = 0;
    if (e2 === null) return false;
    const r = e1 / e2; if (r < 0.55 || r > 0.9) return false;
    S.ppd = (e1 + e2) / 2 / 15.5;
  } else S.ppd = e1 / 12.75;
  if (S.ppd < 17 || S.ppd > 95) { S.ppd = p0; return false; }
  await wait(500); return true;
}

// 等速で動かし、押された位置から反応時間ぶんを差し戻す
async function sweep(dot, from, to, v, rt, min) {
  const t0 = clock.t, x = (t) => from + v * (t - t0) / 1000; let hit = null;
  input.enabled = true; const off = onPress((t) => { const q = x(t); if (Math.abs(q - from) > 0.6 * S.ppd && q > min) hit = q; });
  try { await until(() => { dot.x = x(clock.t); return hit !== null || (v > 0 ? dot.x >= to : dot.x <= to); }); } finally { off(); input.enabled = false; }
  return hit === null ? null : hit - v * rt;
}

// 消えたのではなく、隠されている
async function reveal() {
  setFix('auto'); const d = { x: 9.5, a: 0, face: 0 };
  gfx.draw = (g, t) => {
    base(g); if (d.a > 0) spot(g, d.x, BLIND.y, 0.72, d.a * (1 - d.face), RED);
    if (d.face > 0 && META.face) { const p = at(BLIND.x, BLIND.y), m = META.face, H = 4.4 * S.ppd; g.sprite('face', p.x, p.y, H * m.w / m.h, H, { a: d.face, bright: 0.6 + 0.05 * Math.sin(t * 0.002) }); }
  };
  await tween(400, (p) => { d.a = p; }); await tween(2300, (p) => { d.x = lerp(9.5, BLIND.x, p); }, ease.io); await wait(900);
  await say('cal_vanish', { gap: 900 });
  await say('cal_notgone', { gap: 500 });
  await tween(1500, (p) => { d.x = lerp(BLIND.x, 9, p); }, ease.io); await wait(700); await tween(1500, (p) => { d.x = lerp(9, BLIND.x, p); }, ease.io);
  // 目を動かして確かめた人だけが見る
  tween(2600, (p) => { d.face = p; }).catch(() => {});
  await say('cal_hole', { gap: 500 }); await say('cal_fill', { gap: 700 }); await say('cal_what', { gap: 1500 });
  d.a = 0; d.face = 0; await say('cal_done', { gap: 300 });
  ui.hud(P.eye === 'R' ? '右眼' : '左眼', `画面まで 約${S.distCm}cm`); await wait(1500);
}

// ---- 王の遊び -------------------------------------------------------------------

export async function king() {
  S.dbg = null;   setField(true, 'auto'); gfx.resetPost({ bright: 0 }); FIXING.on = false; gfx.draw = base; audio.loop('hum', 'hum', 0.07);
  preload('king_head', 'king_next', 'hp_ok', 'king_none', 'king_where', 'king_dont', 'cal_fix'); await fadeTo(1, 500);
  await ui.text(['三百五十年ほど前、片目を閉じると、', '人の首が消える場所が、見つかった。', '王は、宮廷の人々の首を消して、遊んだという。', 'あなたの目でも、できます。'], { press: true });
  document.body.classList.add('testing'); ui.subMode('above', 1.7); FIXING.on = true; ui.hud('予備検査', P.eye === 'R' ? '右眼' : '左眼');
  const HEAD = 5.0; // 頭の高さ(度)。盲点 5.5×7.5 度に収まる
  const s = { name: 'man', x: 9.2, a: 0 };
  const person = (g, name, x, y, o = {}) => {
    const m = META[name]; if (!m) return; const H = HEAD * S.ppd / m.headH, W = H * m.w / m.h, p = at(x, y);
    g.sprite(name, p.x + (0.5 - m.headX) * W, p.y + (0.5 - m.headY) * H, W, H, { bright: 0.62, fadeB: 0.2, darkB: 0.3, ...o });
  };
  gfx.draw = (g) => { base(g); person(g, s.name, s.x, BLIND.y, { a: s.a }); };
  await say('cal_fix', { gap: 300 });
  for (const who of ['man', 'woman']) {
    s.name = who; s.x = 9.2; if (who === 'woman') await say('king_next', { gap: 200 }); else say('king_head', { hold: false });
    await tween(900, (p) => { s.a = p; }); await wait(900);
    let done = false; input.enabled = true; const pr = waitPress(16000).then((v) => { done = true; return v; });
    pr.catch(() => {}); const t1 = clock.t; await until(() => { s.x = Math.min(BLIND.x, 9.2 + (clock.t - t1) * 0.0013); return s.x >= BLIND.x || done; });
    await pr; input.enabled = false; audio.play('beep', { vol: 0.25 });
    const x0 = s.x; await tween(500, (p) => { s.x = lerp(x0, BLIND.x, p); });
    await say('hp_ok', { gap: 1300 }); await tween(700, (p) => { s.a = 1 - p; }); await wait(300);
  }
  // 三人目は、はじめから首がない
  const c = { a: 0, n: 0, head: 1 }; const m = META.front, HH = 5.4;
  gfx.draw = (g, t) => {
    base(g); if (!m || c.a <= 0) return;
    const k = HH * S.ppd / (m.chin - m.top), W = k * m.w / m.h, q = at(BLIND.x, BLIND.y - 0.1), oy = q.y - ((m.chin + m.top) / 2 - 0.5) * k, ox = q.x + (0.5 - m.cx) * W;
    const Y = (v) => oy + (v - 0.5) * k, cut0 = m.collar, cutZ = Math.min(0.99, m.collar + 0.42);
    // 首と顔。顔は、盲点から固視点のほうへ出てくる
    const e = ease.io(c.n), hx = lerp(BLIND.x, 5.6, e), hy = lerp(BLIND.y - 0.1, 0.2, e) + Math.sin(t * 0.0013) * 0.05 * e, hp = at(hx, hy);
    const neckTop = { x: hp.x, y: hp.y + (m.chin - (m.chin + m.top) / 2) * k - 0.1 * k * (m.chin - m.top) }, nb = { x: q.x, y: Y(cut0) + 0.02 * k };
    // 首は、襟からいったん持ち上がり、重みで垂れて、頭の下へつながる
    const c1 = { x: neckTop.x + S.side * 0.5 * S.ppd * e, y: neckTop.y + 2.7 * S.ppd * e }, c2 = { x: nb.x, y: nb.y - 3.1 * S.ppd * e };
    const w = (m.neckW ?? 0.16) * W, N = 30, pts = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, v = 1 - u, B = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], D = [3 * v * v, 6 * v * u, 3 * u * u], K = [neckTop, c1, c2, nb];
      let x = 0, y = 0, tx = 0, ty = 0; for (let j = 0; j < 4; j++) { x += B[j] * K[j].x; y += B[j] * K[j].y; } for (let j = 0; j < 3; j++) { tx += D[j] * (K[j + 1].x - K[j].x); ty += D[j] * (K[j + 1].y - K[j].y); }
      const l = Math.hypot(tx, ty) || 1, r = w * (1 - 0.26 * e * Math.sin(Math.PI * u)); pts.push([[x - ty / l * r * 0.5, y + tx / l * r * 0.5], [x + ty / l * r * 0.5, y - tx / l * r * 0.5]]);
    }
    if (c.n > 0.001) g.strip('skin', pts, { a: c.a, bright: 0.5, uv: [0, 0, 1, 1] });
    // 胴。襟が、首の付け根を隠す
    const soft = lerp(1, 0, Math.min(1, c.n * 6)), cut1 = cut0 + 0.016; g.sprite('front', ox, (Y(cut0) + Y(cut1)) / 2, W, (cut1 - cut0) * k, { uv: [0, cut0, 1, cut1], a: c.a, bright: 0.5, fadeT: soft });
    g.sprite('front', ox, (Y(cut1) + Y(cutZ)) / 2, W, (cutZ - cut1) * k, { uv: [0, cut1, 1, cutZ], a: c.a, bright: 0.5, fadeB: 0.1, darkB: 0.2 });
    // 頭。あごから下は、伸びた首へ溶け込ませる。伸びはじめるまでは、もとの首をそのまま見せておく
    const top = Math.max(0, m.top - 0.01), hb = m.neck ?? m.chin + 0.004; if (soft > 0) g.sprite('front', ox, (Y(hb) + Y(cut0)) / 2, W, (cut0 - hb) * k, { uv: [0, hb, 1, cut0], a: c.a * soft, bright: 0.46 });
    const rot = S.side * -0.16 * e, bright = lerp(0.42, 0.62, e), mid = (m.chin + m.top) / 2;
    for (const [v0, v1, fadeB] of [[top, m.chin, 1], [m.chin, hb, soft]]) {
      const dy = ((v0 + v1) / 2 - mid) * k, dx = (0.5 - m.cx) * W; g.sprite('front', hp.x + dx * Math.cos(rot) - dy * Math.sin(rot), hp.y + dx * Math.sin(rot) + dy * Math.cos(rot), W, (v1 - v0) * k, { uv: [0, v0, 1, v1], a: c.a * c.head, bright, rot, fadeB });
    }
  };
  await say('king_next', { gap: 500 }); await tween(1200, (p) => { c.a = p; }); await wait(2200);
  audio.loop('dread', 'dread', 0.16, { fade: 6 });
  await say('king_none', { gap: 500 }); await say('king_where', { gap: 900 });
  say('king_dont', { hold: false }); audio.play('bones2', { az: 20 * S.side, dist: 1.4, vol: 0.5 });
  let b = 0; await tween(8600, (p) => { c.n = p; if (p > 0.3 && b < 1) { b = 1; audio.play('bones', { az: 18 * S.side, dist: 1, vol: 0.55 }); } if (p > 0.62 && b < 2) { b = 2; audio.play('bones2', { az: 12 * S.side, dist: 0.8, vol: 0.6 }); } });
  await wait(1500); cut(0); audio.play('crack', { az: 8 * S.side, dist: 0.4, vol: 1 }); audio.loop('dread', null, 0, { fade: 0.15 }); FIXING.on = true;
  await wait(1700); document.body.classList.remove('testing');
}
