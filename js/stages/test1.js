// 第一検査(遠見・5メートル)と、最初の結果票
//
// 光を出す位置のうち、5m 先に立つ「誰か」と重なる点では、機械の音だけが鳴って光は出ない。
// プレイヤーは「音はしたのに見えなかった」場所を、自分の押し方で描かされる。

import { S, BLIND, clock, wait, input, onPress, extent, setField, rand, pick, shuffle, clamp, pxPerM, at } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui } from '../core/ui.js';
import { say, preload } from '../core/voice.js';
import { P, save } from '../core/store.js';
import { inside, tall } from '../core/figure.js';
import { META } from '../core/assets.js';
import { Report, field } from '../core/report.js';
import { DARK, fadeTo, cut } from '../core/fx.js';

export const RESULT = { points: [], fix: 0, probes: 0, fp: 0, fn: 0, n: 0, cx: 0, foot: 0, deg: 0 };

// 検査点を 1 つ出して、押されたかを返す
export function prober(lights) {
  let last = null; const off = onPress((t) => { last = t; });
  return {
    off,
    async trial({ x, y, a = 1, r = 0.215, ms = 350, sound = true, mute = false, win = 1150, extra = 0 }) {
      const p = at(x, y), az = clamp((p.x - S.fix.x) / S.ppd * 2.4, -80, 80);
      if (sound) audio.play(`shutter${Math.floor(Math.random() * 4)}`, { az, dist: 1, vol: 0.3, rate: rand(0.94, 1.06), rev: 0.14 });
      await wait(205); const t0 = clock.t; last = null;
      if (!mute) lights.push({ x, y, r, a, t0, t1: t0 + ms });
      await wait(win); const hit = last !== null && last - t0 > 90;
      if (extra) await wait(extra);
      return { hit, rt: hit ? last - t0 : null };
    },
  };
}
export function drawLights(g, lights) {
  for (let i = lights.length - 1; i >= 0; i--) { const l = lights[i], t = clock.t; if (t > l.t1 + 60) { lights.splice(i, 1); continue; } const k = Math.min(1, (t - l.t0) / 25) * (1 - clamp((t - l.t1) / 50, 0, 1)), p = at(l.x, l.y); g.dot(p.x, p.y, Math.max(2.6, l.r * S.ppd), [1, 0.985, 0.95], l.a * k); }
}

export async function test1() {
  setField(true, 'auto'); gfx.resetPost({ bright: 0 }); ui.subMode('below', 1.7); ui.hud('第一検査', P.eye === 'R' ? '右眼' : '左眼', '5.0 m');
  const lights = []; gfx.draw = (g) => { g.field(DARK); g.fixation(1); drawLights(g, lights); }; S.dbg = { kind: 'lights', lights };
  audio.loop('hum', 'hum', 0.075); preload('t1_title', 't_press', 't1_back', 'fp', 'sys_eye', 't1_door', 't1_wait', 't1_end', 'sys_open', 'sys_cover');
  document.body.classList.add('testing'); await fadeTo(1, 900);
  await say('t1_title', { gap: 500 }); await say('t_press', { gap: 400 }); await say('t1_back', { gap: 900 });

  // 立っている位置。鼻側に余裕があればそちら、狭い画面では盲点の手前
  const e = extent(), pd = pxPerM(5) / S.ppd, H = tall() + 0.05, cx = e.nasal > 11.5 ? -7.4 : 7.6, foot = Math.min(e.v - 0.6, 0.56 * H * pd);
  const top = foot - H * pd, vis = (y) => Math.abs(y) < e.v - 1.1;
  const step = clamp((H * pd) / 5.1, 1.9, 3.9), pts = [];
  const lx = -(e.nasal - 1), rx = Math.min(e.temporal - 1, 23.5);
  for (let x = cx - Math.ceil((cx - lx) / step) * step; x <= rx; x += step) for (let y = foot - step * 0.5; y > -e.v; y -= step) if (x >= lx && vis(y)) pts.push({ x: x + rand(-0.25, 0.25), y: y + rand(-0.2, 0.2) });
  for (const p of pts) { p.block = inside((p.x - cx) / pd, (foot - p.y) / pd, 0.03); p.blind = ((p.x - BLIND.x) / 3) ** 2 + ((p.y - BLIND.y) / 4) ** 2 < 1; p.near = Math.hypot(p.x, p.y) < 1.7; }
  // 体の中心線の左右にも点を足して、形がつながるように
  for (let y = top + 0.25; y < Math.min(foot, e.v - 1.1); y += step * 0.62) if (vis(y) && !pts.some((p) => p.block && Math.abs(p.y - y) < step * 0.3)) pts.push({ x: cx + rand(-0.4, 0.4), y, block: true });
  const blocked = shuffle(pts.filter((p) => p.block && !p.near)).slice(0, 11), open = pts.filter((p) => !p.block && !p.blind && !p.near);
  open.sort((a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx)); const near = open.slice(0, 13), rest = shuffle(open.slice(13)).slice(0, 13);
  let seq = shuffle([...near, ...rest, ...blocked]); while (seq[0].block || seq[1].block) seq = shuffle(seq);
  const probes = Math.min(3, e.temporal > 17 ? 3 : 0); for (let i = 0; i < probes; i++) seq.splice(Math.floor(seq.length * (0.18 + i * 0.3)), 0, { x: BLIND.x, y: BLIND.y, probe: true });

  Object.assign(RESULT, { points: [], fix: 0, probes, fp: 0, fn: 0, n: 0, cx, foot, deg: H * pd });
  const pr = prober(lights); input.enabled = true; let warned = 0, eyeWarn = false; const doorAt = Math.floor(seq.length * 0.56);
  try {
    for (let i = 0; i < seq.length; i++) {
      const p = seq[i];
      if (i === doorAt) { await door(); await wait(900); }
      if (p.probe) {
        const r = await pr.trial({ x: p.x, y: p.y, a: 0.95, r: 0.32 }); if (r.hit) { RESULT.fix++; if (!eyeWarn) { eyeWarn = true; await say('sys_eye', { gap: 500 }); } else if (RESULT.fix >= 2) { await say('sys_open', { gap: 100 }); await say('sys_cover', { gap: 700 }); } }
        continue;
      }
      if (p.block) {
        const r = await pr.trial({ ...p, mute: true, win: rand(1250, 1500) }); if (r.hit) { RESULT.fp++; if (warned < 1) { warned++; await say('fp', { gap: 600 }); } }
        RESULT.points.push({ x: p.x, y: p.y, seen: false, block: true }); continue;
      }
      const r = await pr.trial({ ...p, a: pick([1, 0.85, 0.7]), extra: rand(0, 260) }); RESULT.n++; if (!r.hit) RESULT.fn++;
      RESULT.points.push({ x: p.x, y: p.y, seen: r.hit, weak: r.hit ? 0 : 0.1 });
    }
  } finally { pr.off(); input.enabled = false; }
  await wait(500); await say('t1_end', { gap: 500 }); await fadeTo(0, 700); document.body.classList.remove('testing');
}

// ドアが、答えたとおりの方角で開く
async function door() {
  const az = P.door; input.enabled = false; audio.loop('hum', 'hum', 0.03, { fade: 1.2 }); await wait(1300);
  audio.play('doorOpen', { az, dist: 2.7, vol: 1.5, rev: 0.7 }); await wait(5300);
  await say('t1_door', { gap: 900 });
  audio.play('doorClose', { az, dist: 2.7, vol: 1.35, rev: 0.7 }); await wait(2100);
  // 足音が、あなたの真後ろまで来て止まる
  const d = ((180 - az + 540) % 360) - 180, N = 7; for (let i = 0; i < N; i++) { const k = i / (N - 1); audio.step(i, { az: az + d * k, dist: 2.6 - 1.5 * k, vol: 0.85, rev: 0.5 }); await wait(620 + 60 * i + rand(-40, 40)); }
  audio.play('cloth0', { az: 180, dist: 0.9, vol: 0.4 }); await wait(900);
  await say('t1_wait', { gap: 700 }); audio.loop('hum', 'hum', 0.075, { fade: 2 });
  audio.loop('breath', 'breath', 0.05, { az: 180, dist: 0.8, fade: 5, bus: 'sfx', rate: 0.9 }); input.enabled = true;
}

// ---- 結果票 1 -------------------------------------------------------------------

export async function report1() {
  setField(false, 'center'); ui.hud(); ui.subOff(); ui.subMode('low'); gfx.draw = (g) => g.clear(0.02, 0.02, 0.022); gfx.resetPost(); cut(1);
  preload('p1_print', 'p1_miss', 'p1_weak', 'p1_block', 'p1_ask', 'p1_move', 'p1_see', 'p1_no', 'p1_height');
  const R = RESULT, r = new Report(1600); const x0 = Math.min(-9, Math.min(...R.points.map((p) => p.x)) - 1.5), x1 = Math.max(20, Math.max(...R.points.map((p) => p.x)) + 1.5), sd = S.side;
  // 紙の上では、実際に見ていた向き(左眼なら左右が逆)に合わせる
  const pts = R.points.map((p) => ({ ...p, x: p.x * sd })), X0 = sd > 0 ? x0 : -x1, X1 = sd > 0 ? x1 : -x0, ym = Math.max(8.5, R.deg * 0.62);
  r.head('第一検査(遠見 5.0m)', [['固視不良', `${R.fix}/${R.probes}`, '偽陽性', `${R.fp}`], ['偽陰性', `${R.fn}/${R.n}`, '在室', P.alone === false ? '3名以上' : '2名'], ['付き添い', P.friend ? `${P.friend} 様` : '1名', '続柄', '(記入なし)']]);
  const y0 = r.y; r.line('実測値', 16); const m1 = r.map({ x0: X0, x1: X1, y0: -ym, y1: ym });
  for (const p of pts) { const x = m1.X(p.x), y = m1.Y(p.y); if (y < m1.top || y > m1.bottom) continue; if (p.seen) r.g.fillRect(x - 1.3, y - 1.3, 2.6, 2.6); else r.g.fillRect(x - 5, y - 5, 10, 10); }
  { const x = m1.X(BLIND.x * sd), y = m1.Y(BLIND.y); r.g.beginPath(); r.g.ellipse(x, y, 2.7 * m1.k, 3.7 * m1.k, 0, 0, 7); r.g.lineWidth = 1.3; r.g.strokeStyle = '#26221d'; r.g.stroke(); r.text('盲点', x, y - 7, 14, { align: 'center' }); }
  r.text('■ 見えていない点', 44, r.y - 2, 14); r.y += 24;
  const y1 = r.y; r.line('補間', 16); const m2 = r.map({ x0: X0, x1: X1, y0: -ym, y1: ym }); const f = field(pts); r.shade(m2, (x, y) => f(x, y) * 1.02, 6);
  const y2 = r.y; r.line('推定形状', 16); const m3 = r.map({ x0: X0, x1: X1, y0: -ym, y1: ym }); shape(r, m3, R, sd); r.gap(4);
  const y3 = r.y, room = Math.round(100 / Math.min(1, (S.W - 20) / 620)); r.gap(room); r.pair('高さ', `${P.height}cm(推定)`, '距離', '5.0m'); r.pair('動き', '検出中', '', ''); r.gap(70); const y4 = r.y;
  document.fonts && await Promise.race([document.fonts.load('16px Dot').catch(() => {}), wait(800)]);
  r.mount(); say('p1_print', { hold: false }); await wait(1200); await r.print(y0 - 6, { ms: 52 });
  await wait(300); await r.print(y1 - 6, { ms: 62 }); await wait(500);
  await say('p1_miss', { gap: 700 }); audio.loop('dread', 'dread', 0.1, { fade: 8 });
  say('p1_weak', { hold: false }); await r.print(y2 - 6, { ms: 78 }); await wait(700);
  await say('p1_block', { gap: 900 });
  await r.print(y3 - 6, { ms: 78, slow: (y) => (y > m3.Y(R.foot - R.deg) - 12 && y < m3.Y(R.foot - R.deg) + 70 ? 210 : 105) }); await wait(1500); await r.lift(m3.Y(R.foot), room - 8);
  await say('p1_ask', { gap: 200 });
  const a = await r.answer([['yes', '置いている'], ['no', 'なにもない']], 'p1_ask');
  if (a === 'yes') { await say('p1_move', { gap: 100 }); const b = await r.answer([['mv', '動く'], ['st', '動かない']], 'p1_move'); await say('p1_see', { gap: 500 }); if (b === 'st') await say('p1_no', { gap: 900 }); } else { await say('p1_see', { gap: 500 }); await say('p1_no', { gap: 900 }); }
  await r.print(y4, { ms: 90 }); await say('p1_height', { gap: 1500 });
  audio.loop('dread', null, 0, { fade: 1.5 }); audio.loop('breath', null, 0, { fade: 1 }); await fadeTo(0, 200); await ui.fadeOut(600); save();
}

function shape(r, m, R, sd) {
  const f = META.front; if (!f) return; const k = R.deg * m.k / (f.foot - f.top), w = k * f.w / f.h, x = m.X(R.cx * sd) - f.cx * w, y = m.Y(R.foot) - f.foot * k;
  const z = Math.min(1, (m.bottom - y) / k), a = Math.max(0, (m.top - y) / k); r.halftone('front', x, y + a * k, w, (z - a) * k, { uv: [0, a, 1, z], dark: 0.36, contrast: 0.95, cell: 3 });
}
