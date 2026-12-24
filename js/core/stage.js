// 画面と時間と入力。すべてのステージはここを通して「見て」「待って」「押される」。
//
// 座標は CSS ピクセルだが、図形の大きさは視角(度)で決める。
// S.ppd (1度あたりのピクセル数) はプレイヤー自身の盲点の位置から実測する。
// そのため、同じ「5メートル先の人」はどの端末でも同じ大きさに見える。

export const S = {
  W: 0, H: 0, dpr: 1,
  rot: false,            // 縦持ちのまま、舞台だけ横倒しにしているか
  field: false,          // 検査視野モード(横長が必要)
  eye: 'R', side: 1,     // 検査する目。side は盲点のある側 (+1 = 右)
  ppd: 40, calibrated: false, distCm: 55,
  fix: { x: 0, y: 0 }, fixMode: 'auto',
  door: 135,             // 部屋のドアの方位(問診で答えた向き)
  speed: 1,              // 自動テスト用の早送り
  dbg: null,             // 自動テストが中の様子を見るための窓
};

export class Cancelled extends Error { constructor(why) { super('cancelled'); this.why = why; } }

const root = document.getElementById('stage');

// ---- 時計 ------------------------------------------------------------------

export const clock = {
  t: 0, paused: false, last: performance.now(), waiters: new Set(), frame: null,
};

let token = { dead: false, why: null };
export function newRun() { token = { dead: false, why: null }; return token; }
export function abortRun(why) {
  token.dead = true; token.why = why;
  for (const w of [...clock.waiters]) { clock.waiters.delete(w); w.reject(new Cancelled(why)); }
  for (const p of [...pressWaiters]) { pressWaiters.delete(p); p.reject(new Cancelled(why)); }
}
export function check() { if (token.dead) throw new Cancelled(token.why); }

export function wait(ms) {
  check();
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => clock.waiters.add({ at: clock.t + ms, resolve, reject }));
}

// 条件が満たされるまで待つ
export function until(fn, timeout = Infinity) {
  check();
  return new Promise((resolve, reject) => clock.waiters.add({ at: clock.t + timeout, fn, resolve, reject }));
}

function step(dt) {
  clock.t += dt;
  for (const w of [...clock.waiters]) {
    if (w.fn && w.fn()) { clock.waiters.delete(w); w.resolve(true); }
    else if (clock.t >= w.at) { clock.waiters.delete(w); w.resolve(false); }
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(120, now - clock.last); clock.last = now;
  if (clock.paused) return;
  step(dt * S.speed);
  if (clock.frame) clock.frame(clock.t, dt * S.speed);
}
export function startClock() { clock.last = performance.now(); requestAnimationFrame(tick); }

export const now = () => clock.t;

// 値を時間で動かす
export async function tween(ms, fn, ease = (x) => x) {
  const t0 = clock.t; fn(ease(0));
  while (true) {
    const p = Math.min(1, (clock.t - t0) / ms);
    fn(ease(p));
    if (p >= 1) return;
    await wait(1);
  }
}
export const ease = {
  io: (x) => x * x * (3 - 2 * x),
  in: (x) => x * x,
  in3: (x) => x * x * x,
  out: (x) => 1 - (1 - x) * (1 - x),
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---- レイアウト --------------------------------------------------------------

const layoutHooks = new Set();
export function onLayout(fn) { layoutHooks.add(fn); }

export function isTouch() { return matchMedia('(pointer: coarse)').matches; }

export function layout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const rot = S.field && vh > vw * 1.05 && Math.min(vw, vh) < 620;
  S.rot = rot;
  S.W = rot ? vh : vw; S.H = rot ? vw : vh;
  S.dpr = Math.min(2, window.devicePixelRatio || 1);
  root.style.width = S.W + 'px'; root.style.height = S.H + 'px';
  root.style.transform = rot ? `translate(${vw}px,0) rotate(90deg)` : 'none';
  root.classList.toggle('field', S.field);
  root.style.setProperty('--sh', S.H + 'px');
  root.style.setProperty('--sw', S.W + 'px');
  placeFix();
  for (const f of layoutHooks) f();
}

// 固視点の置き場所。
//  auto   … 盲点(外側15.5度)と、その外縁までが画面に入るように鼻側へ寄せる
//  center … 画面の中央
//  cal    … 測定用。外側をできるだけ広く空ける
export function placeFix() {
  let fx = S.W / 2;
  if (S.fixMode === 'cal') fx = Math.max(52, S.W * 0.11);
  else if (S.fixMode === 'auto') { const need = 19.2 * S.ppd; if (fx + need > S.W - 6) fx = Math.max(S.W * 0.1, S.W - 6 - need); }
  S.fix.x = S.side > 0 ? fx : S.W - fx;
  S.fix.y = S.H / 2;
}
export function setFix(mode) { S.fixMode = mode; placeFix(); for (const f of layoutHooks) f(); }

// 度 → ピクセル。x は耳側(盲点側)が正
export const px = (d) => d * S.ppd;
export const at = (dx, dy) => ({ x: S.fix.x + S.side * dx * S.ppd, y: S.fix.y + dy * S.ppd });
export const BLIND = { x: 15.5, y: 1.5, w: 5.5, h: 7.5 };
// 距離 d[m] にある 1m の物が、画面で何ピクセルになるか。
// 原則は実寸。画面が小さく 5m 先の人が収まらない端末でだけ、世界ごと縮める
export const pxPerM = (d) => S.ppd * 57.3 * Math.min(1, S.H * 0.9 / (S.ppd * 57.3 / 5 * 1.62)) / d;
// 画面に映っている範囲(度)
export function extent() {
  const L = S.fix.x / S.ppd, R = (S.W - S.fix.x) / S.ppd;
  return { nasal: S.side > 0 ? L : R, temporal: S.side > 0 ? R : L, v: S.H / 2 / S.ppd };
}

export function setField(on, fix = 'auto') {
  S.fixMode = fix;
  if (S.field === on) { placeFix(); for (const f of layoutHooks) f(); return; }
  S.field = on; layout();
}
export const stageClass = (name, on) => root.classList.toggle(name, on);

window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 120));

// ---- 1ボタン入力 -------------------------------------------------------------

const pressWaiters = new Set();
const pressHooks = new Set();
export const input = { enabled: false, count: 0, lastAt: -1e9, held: false };

export function onPress(fn) { pressHooks.add(fn); return () => pressHooks.delete(fn); }

export function press(src = 'key') {
  if (!input.enabled || clock.paused) return;
  if (clock.t - input.lastAt < 90) return;
  input.lastAt = clock.t; input.count++;
  if (navigator.vibrate && src === 'touch') { try { navigator.vibrate(12); } catch { /* 無くてもよい */ } }
  for (const f of [...pressHooks]) f(clock.t, src);
  for (const p of [...pressWaiters]) { pressWaiters.delete(p); p.resolve(clock.t); }
}

export function waitPress(timeout = Infinity) {
  check();
  return new Promise((resolve, reject) => {
    const p = { resolve, reject }; pressWaiters.add(p);
    if (timeout < Infinity) wait(timeout).then(() => { if (pressWaiters.delete(p)) resolve(null); }, reject);
  });
}

root.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button,input,select,a,label,.ui')) return;
  e.preventDefault();
  press(e.pointerType === 'mouse' ? 'mouse' : 'touch');
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.target instanceof HTMLElement && e.target.closest('input,select,button,a')) return;
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); press('key'); }
});
