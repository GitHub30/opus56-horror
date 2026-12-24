// 進行。題字 → 同意 → 問診 → 検査 → 結末

import { S, clock, layout, startClock, newRun, abortRun, Cancelled, input, press, wait, setField, onPress, stageClass } from './core/stage.js';
import { gfx } from './core/gfx.js';
import { audio } from './core/audio.js';
import { ui, h, ja, paperTexture } from './core/ui.js';
import { say, has, preload } from './core/voice.js';
import { P, load, save, cleanName } from './core/store.js';
import { loadAll, progress } from './core/assets.js';
import { title, consent, intake, headphones } from './stages/front.js';
import { blindspot, king, guessDist } from './stages/blind.js';
import { test1, report1 } from './stages/test1.js';
import { still } from './stages/still.js';
import { test2, report2 } from './stages/test2.js';
import { kagome } from './stages/kagome.js';
import { faces } from './stages/faces.js';
import { test3 } from './stages/test3.js';
import { final } from './stages/final.js';
import { ending } from './stages/ending.js';
import { debrief } from './stages/debrief.js';

const TITLE = '見えたら、押してください。';
const Q = new URLSearchParams(location.search);

// 検査の順番。途中で閉じても、次はここから再開できる
const PLAN = [
  ['king', '予備検査', king],
  ['test1', '第一検査', async () => { await test1(); await report1(); }],
  ['still', '休憩', still],
  ['test2', '第二検査', async () => { await ui.text(['人の目は、すばやく動くあいだ、なにも見ていない。', '一日に、合わせて四十分ほど。', 'そのあいだに動いたものには、気づけない。']); await test2(); await report2(); }],
  ['kagome', '順応検査', kagome],
  ['faces', '顔の検査', faces],
  ['test3', '第三検査', async () => { await ui.text(['両目を開けていれば、盲点は、もう片方の目が補う。', '視野検査で、片目を隠すのは、そのため。', '隠しているあいだだけ、そこに、いられる。']); await test3(); }],
  ['final', '最終検査', async () => ending(await final())],
];

let running = false, stopping = false;
const DEV = Q.has('debug') ? Q.get('stage') : null; // 動作確認用: ?debug&stage=test2 で途中から始める

async function session(from) {
  if (DEV) {
    await loadAll(); await audio.init(); S.eye = P.eye; S.side = P.eye === 'R' ? 1 : -1; S.door = P.door; document.getElementById('hud').classList.add('on');
    const one = { intake, headphones, blind: blindspot, debrief, sheetB: () => ending('B'), sheetC: () => ending('C'), sheetD: () => ending('D') }[DEV]; if (one) { window.__stage = DEV; await one(); if (Q.has('only')) { window.__stage = 'done'; await wait(1e9); } }
    from = Math.max(0, PLAN.findIndex((p) => p[0] === DEV));
  } else if (from < 0) {
    if (!(await consent())) return;
    await intake(); await headphones();
    save({ stage: 'blind', lastEnd: 'quit', lastAt: Date.now() }); await blindspot(); from = 0;
  } else {
    if (!(await consent())) return;
    S.eye = P.eye; S.side = P.eye === 'R' ? 1 : -1; S.door = P.door; document.getElementById('hud').classList.add('on');
    if (P.ppd > 15 && P.ppd < 100) { S.ppd = P.ppd; S.distCm = guessDist(); setField(true, 'auto'); S.distCm = guessDist(); setField(false, 'center'); }
    await say('sys_again', { gap: 600 }); if (P.stage === 'blind') await blindspot();
    else { setField(true, 'auto'); gfx.resetPost(); await say(P.eye === 'R' ? 'cal_coverL' : 'cal_coverR', { gap: 500 }); await say('cal_keep', { gap: 800 }); }
  }
  for (let i = from; i < PLAN.length; i++) { save({ stage: PLAN[i][0], lastEnd: 'quit', lastAt: Date.now() }); window.__stage = PLAN[i][0]; await PLAN[i][2](); if (DEV && Q.has('only')) { window.__stage = 'done'; await wait(1e9); } }
}

async function app() {
  const invited = cleanName(new URLSearchParams(location.hash.slice(1)).get('t')); if (invited) save({ friend: invited });
  for (;;) {
    newRun(); running = false; document.body.classList.remove('testing'); stageClass('light', false); input.enabled = false; ui.subOff();
    try {
      const at = PLAN.findIndex((p) => p[0] === P.stage), fresh = Date.now() - P.lastAt < 36e5 * 20, can = fresh && P.ppd && (at >= 0 || P.stage === 'blind');
      window.__stage = 'title'; const v = DEV ? 'dev' : await title({ resume: can ? (at >= 0 ? PLAN[at][1] : '準備') : null, invited: P.visits ? '' : invited });
      if (v === 'about') { await debrief(); continue; }
      running = true; window.__stage = 'intro'; await wake(); await session(v === 'resume' ? Math.max(0, at) : -1);
    } catch (e) {
      if (!(e instanceof Cancelled)) { console.error(e); window.__error = String(e && e.stack || e); try { ui.clear(); ui.toast('検査機に、異常が起きました。最初の画面に戻ります。', 4000); await new Promise((r) => setTimeout(r, 2500)); } catch { /* 続ける */ } }
      audio.silence(0.2);
      if (e instanceof Cancelled && e.why === 'quit') { save({ lastAt: Date.now(), quit: P.quit + 1 }); newRun(); try { gfx.resetPost({ bright: 0 }); ui.clear(); ui.subMode('low'); if (has('sys_quit')) await say('sys_quit', { gap: 700 }); } catch { /* 戻る */ } }
    }
    ui.clear(); gfx.resetPost(); document.title = TITLE; release();
  }
}

// ---- 中止と一時停止 -----------------------------------------------------------

const modal = document.getElementById('modal');
function pause() {
  if (!running || stopping) return; stopping = true; clock.paused = true; audio.suspend(); document.body.classList.add('paused');
  const close = () => { modal.classList.remove('on'); modal.replaceChildren(); stopping = false; document.body.classList.remove('paused'); clock.last = performance.now(); clock.paused = false; };
  const box = h('div.box', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '一時停止' }, h('h2', {}, '検査を、止めています'), h('p', {}, '気分が悪いときは、画面から目を離して、明るい場所で遠くを見てください。'),
    h('div.btns', {}, h('button', { type: 'button', onclick: async () => { await audio.resume(); close(); } }, h('b', {}, '再開する')), h('button', { type: 'button', onclick: async () => { await audio.resume(); close(); abortRun('quit'); } }, h('b', {}, '中止して、最初の画面へ'), h('small', {}, 'つづきは、この端末に残ります'))));
  modal.replaceChildren(box); modal.classList.add('on'); box.querySelector('button').focus();
}
document.getElementById('stop').addEventListener('click', pause);
window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !e.repeat) { if (stopping) modal.querySelector('button')?.click(); else pause(); } });

// ---- 目を離したとき ------------------------------------------------------------

let away = 0, told = false;
document.addEventListener('visibilitychange', async () => {
  if (!running || stopping) return;
  if (document.hidden) {
    away = Date.now(); document.title = 'そこにいます'; if (!told && has('w_where') && audio.ctx) { const c = clock.paused; clock.paused = false; say('w_where', { hold: false, sub: false, az: 170, dist: 0.2 }).catch(() => {}); clock.paused = c; }
    setTimeout(() => { if (document.hidden) audio.suspend(); }, 2600);
  } else {
    document.title = TITLE; await audio.resume(); const s = Date.now() - away; if (s < 1500 || told || !has('w_okaeri')) return; told = true;
    pause0(async () => { await rest(500); await speak('w_okaeri', { az: 175, dist: 0.18, vol: 1.1 }); await rest(500); await speak('sys_away'); await speak('sys_during'); });
  }
});
// 検査を止めたまま、声だけ流す
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
async function pause0(fn) { clock.paused = true; stopping = true; try { await fn(); } catch { /* 無視 */ } finally { clock.last = performance.now(); clock.paused = false; stopping = false; } }
async function speak(id, o) { const { info } = await import('./core/voice.js'); const m = info(id); say(id, { hold: false, sub: false, ...o }).catch(() => {}); const w = id.startsWith('w_'), e = w ? ui.subW : ui.subEl; e.replaceChildren(...(w ? [m.s] : ja(m.s))); e.classList.add('on'); await rest(m.d * 1000 + 350); e.classList.remove('on'); }

// ---- 画面を消さない ------------------------------------------------------------

let lock = null;
async function wake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }
function release() { try { lock?.release(); } catch { /* 済み */ } lock = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && running) wake(); });

// ---- 起動 ---------------------------------------------------------------------

window.addEventListener('error', (e) => { window.__error = window.__error || String(e.message); });
window.addEventListener('unhandledrejection', (e) => { if (e.reason instanceof Cancelled) e.preventDefault(); else window.__error = window.__error || String(e.reason && e.reason.stack || e.reason); });
document.addEventListener('contextmenu', (e) => { if (!(e.target instanceof HTMLElement && e.target.closest('img,input,a'))) e.preventDefault(); });

load(); S.eye = P.eye; S.side = P.eye === 'R' ? 1 : -1; S.door = P.door; audio.loud = P.loud;
paperTexture(); layout();
if (!gfx.init()) { ui.show(h('div.prose', {}, h('p.on', {}, 'このブラウザでは、検査を行えません。'), h('p.on.src', {}, 'WebGL2 に対応したブラウザ(Chrome・Safari・Firefox・Edge の新しい版)でお試しください。')), 'mid'); } else {
  ui.init(); gfx.resize(); startClock();
  if (Q.has('speed')) S.speed = Math.max(0.25, Math.min(30, +Q.get('speed') || 1));
  if (Q.has('debug')) window.__vft = { S, P, clock, gfx, audio, input, press, PLAN, save, wait, onPress, abortRun, progress, preload, setField, ui };
  loadAll().catch(() => {});
  app();
}
