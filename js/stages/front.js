// 題字・注意・問診・イヤホン確認

import { S, clock, wait, onPress, input, rand, pick, at, setField, extent, abortRun, isTouch, smooth } from '../core/stage.js';
import { gfx } from '../core/gfx.js';
import { audio } from '../core/audio.js';
import { ui, h, svg } from '../core/ui.js';
import { say, sayTime, preload, has } from '../core/voice.js';
import { P, save, wipe, cleanName, agoText } from '../core/store.js';
import { loadAll, progress, META } from '../core/assets.js';
import { DARK, BLACK, fadeTo } from '../core/fx.js';
import { figure } from '../core/figure.js';

// ---- 題字 --------------------------------------------------------------------

export async function title({ resume, invited }) {
  setField(false, 'center'); gfx.resetPost({ bright: 0 }); ui.hud(); ui.clear(); document.getElementById('hud').classList.remove('on');
  let light = null, next = clock.t + 2600, hits = 0; const rings = [];
  gfx.draw = (g, t) => {
    g.field({ ...DARK, dust: 0.02 });
    // 目の端にいる。中央を見ているあいだだけ、いるような気がする
    if (META.front) figure(g, 'front', 4.4, { x: S.W * (S.W > S.H ? 0.84 : 0.9), eye: 0.62, bright: 0.055 + hits * 0.012 + 0.012 * Math.sin(t * 0.0007), blur: 1.4, darkB: 0.1 });
    g.fixation(0.95, 0.11);
    if (t > next && !light) { const e = extent(), a = rand(0, Math.PI * 2), r = rand(3.5, Math.min(e.v * 0.72, 11)); light = { x: Math.cos(a) * r * (S.W > S.H ? 1.5 : 0.75), y: Math.sin(a) * r * 0.8, t }; if (audio.ctx) audio.play(pick(['shutter0', 'shutter1']), { vol: 0.12 }); }
    if (light) { const k = t - light.t; if (k > 900) { light = null; next = t + rand(1500, 3600); } else { const p = at(light.x, light.y); g.dot(p.x, p.y, Math.max(2.4, 0.16 * S.ppd), [1, 1, 1], smooth(0, 60, k) * (1 - smooth(780, 900, k)) * 0.85); } }
    for (const r of rings) { const k = (t - r.t) / 700; if (k < 1) g.dot(r.x, r.y, 6 + k * 46, [1, 1, 1], 0.1 * (1 - k), { hard: 0 }); }
  };
  input.enabled = true;
  const off = onPress(() => { if (light) { const p = at(light.x, light.y); rings.push({ ...p, t: clock.t }); hits = Math.min(9, hits + 1); light = null; next = clock.t + rand(1200, 2600); audio.play('beep', { vol: 0.25 }); } });

  const ago = P.lastAt ? agoText(Date.now() - P.lastAt) : '';
  const opts = [];
  if (resume) opts.push(['resume', 'つづきから', resume]);
  opts.push(['start', P.visits ? 'もう一度、検査を受ける' : '検査を受ける', null]);
  const note = invited ? `${invited} 様が、付き添いとして登録されています。` : P.lastEnd === 'quit' && ago ? `前回の検査は、${ago}前に中断されたままです。` : P.visits && ago ? `前回の検査から、${ago}。` : 'ホラーゲームです。暗い部屋で、イヤホンをつけて、ひとりで。';
  const box = h('div.title.dark', {},
    h('h1', {}, h('span', {}, '見えたら、'), h('span', {}, '押してください。'), h('small.en', {}, 'VISUAL FIELD TEST')));
  const node = ui.show(box);
  const wait4 = ui.buttons(box, opts);
  const p = h('p.warn', {}, note); box.append(p);
  const links = h('div.links', {}, P.visits ? h('button', { type: 'button', onclick: () => pickLink('about') }, '種明かし') : null, P.visits ? h('button', { type: 'button', onclick: () => { wipe(); abortRun('reload'); } }, '記録を消す') : null);
  if (P.visits) box.append(links);
  let pickLink; const link = new Promise((r) => { pickLink = r; });
  fadeTo(1, 1600).catch(() => {});
  try { const r = await Promise.race([wait4.then(([v]) => v), link]); return r; } finally { off(); input.enabled = false; }
}

// ---- 注意と同意 ---------------------------------------------------------------

export async function consent() {
  const load = loadAll(); load.catch(() => {});
  const chk = h('input', { type: 'checkbox' }); chk.checked = !P.loud;
  const bar = h('i'), state = h('p.fine', { style: { margin: '10px 0 0' } }, '');
  const card = h('div.card', {}, h('header', {}, h('b', {}, '検査を受ける前に'), h('span', {}, '必ずお読みください')),
    h('h3', {}, 'これは、ホラーゲームです'),
    h('ul', {}, h('li', {}, '検査機関・健診・記録・処置は、すべて架空のものです。医療機器ではなく、目の病気の有無は何もわかりません。'), h('li', {}, '不安をあおる音声、ささやき声、突然現れる顔があります。小さなお子さん、怖いものが苦手な方には向きません。')),
    h('h3', {}, '次の方は、プレイしないでください'),
    h('ul', {}, h('li', {}, 'てんかん、または光で発作を起こしたことがある'), h('li', {}, '目の治療中、または手術のあと'), h('li', {}, '光や縞模様で、片頭痛やめまいが起きやすい')),
    h('h3', {}, '遊びかた'),
    h('ul', {}, h('li', {}, h('b', {}, 'ボタンはひとつだけ。'), '光が見えたら、画面のどこかを押します(パソコンは Space キーでも)。'), h('li', {}, '途中から、片目を手で覆います。まぶたは押さえず、手のひらをかざすだけにしてください。メガネやコンタクトはつけたままで。'), h('li', {}, '暗い部屋・イヤホン・画面は明るめ。所要およそ15分。'), h('li', {}, '気分が悪くなったら、', h('b', {}, '右上の「中止」か Esc キー'), 'で、いつでもやめられます。')),
    h('h3', {}, '入力した内容について'),
    h('ul', {}, h('li', {}, 'お名前などは、この端末の中だけに保存し、どこにも送信しません。カメラとマイクも使いません。')),
    h('label.check', {}, chk, h('span', {}, '突然の大きな音を、使わない')),
    state, h('div.bar', {}, bar));
  const sheet = h('div.sheet', {}, card); ui.show(sheet, 'scroll');
  const box = h('div', { style: { marginTop: '22px' } }); card.append(box);
  await fadeTo(0.35, 500);
  const [v] = await ui.buttons(box, [['ok', '同意して、はじめる'], ['no', 'やめておく']], 'wide');
  await audio.init();
  save({ loud: !chk.checked }); audio.loud = P.loud;
  if (v === 'no') { try { await Promise.race([load, wait(1500)]); if (has('take_care')) await say('take_care'); } catch { /* 声が間に合わなければ黙って戻る */ } return false; }
  // 読み込みが終わるまで
  while (progress.done < progress.all) {
    if (progress.error) { state.textContent = '読み込みに失敗しました。通信環境を確かめて、もう一度お試しください。'; await ui.buttons(box, [['r', 'もう一度読み込む']]); progress.error = null; loadAll().catch(() => {}); }
    state.textContent = '検査機を、準備しています。'; bar.style.width = `${progress.done / progress.all * 100}%`; await wait(120);
  }
  bar.style.width = '100%'; await wait(200); await ui.fadeOut(400);
  return true;
}

// ---- 問診 --------------------------------------------------------------------

let no = 0;
function page(q, small, right) {
  const card = h('div.card', {}, h('header', {}, h('b', {}, '視野検査 問診票'), h('span', {}, right ?? `問${++no}`)), h('h2', {}, q, small ? h('small', {}, small) : null));
  ui.show(card); audio.play('cloth1', { vol: 0.3, rate: 1.5 }); return card;
}
const speak = (id) => say(id, { hold: false, sub: false });

async function choose(card, opts, cls) { const [v, el] = await ui.buttons(card, opts, cls); await ui.circle(el); await wait(380); return v; }

async function field(card, ph, skip) {
  const inp = h('input', { type: 'text', maxlength: 12, placeholder: ph, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done' }); card.append(inp);
  if (!isTouch()) setTimeout(() => inp.focus(), 60);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ui.lastNext(); } });
  await ui.next(card, skip); inp.blur(); return cleanName(inp.value);
}

export async function intake() {
  no = 0; setField(false, 'center'); document.getElementById('hud').classList.add('on');
  gfx.resetPost({ bright: 0 }); gfx.draw = (g) => { g.field({ ...DARK, rad: 14 }); };
  audio.loop('hum', 'hum', 0.09, { fade: 3 }); fadeTo(1, 1200).catch(() => {});
  preload('in_welcome', 'in_first', 'sys_again', 'in_alone');
  await wait(700);
  if (P.visits) await say('sys_again', { gap: 500 });
  await say('in_welcome'); await say('in_first', { gap: 350 });
  preload('in_door', 'in_height', 'in_age', 'in_friend', 'in_name', 'in_comp', 'in_comp_no', 'in_lookup', 'in_found', 'time_now');

  let c = page('いま、お部屋に、ひとりですか。'); speak('in_alone');
  save({ alone: await choose(c, [[true, 'はい'], [false, 'いいえ']], 'row') });

  c = page('お部屋のドアは、どちらにありますか。', '真上から見た図です。ドアに近い位置を、選んでください。'); speak('in_door');
  save({ door: await plan(c) }); S.door = P.door;

  c = page('身長を、教えてください。', 'だいたいで、かまいません。'); speak('in_height');
  save({ height: await stepper(c, P.height, 130, 200, 'cm') });

  c = page('年齢を、教えてください。'); speak('in_age');
  save({ age: await choose(c, [[10, '10代'], [20, '20代'], [30, '30代'], [40, '40代'], [50, '50代'], [60, '60代〜']], 'six') });

  c = page('子どものころ、ほかの人には見えない友だちが、いましたか。'); speak('in_friend');
  const f = await choose(c, [['yes', 'いた'], ['no', 'いなかった'], ['forgot', '覚えていない']]);
  save({ hadFriend: f });
  if (f === 'yes') { c = page('その子の、名前は。', '覚えていれば。空欄でも、かまいません。', `問${no}の二`); const v = await field(c, '', 'つぎへ'); save({ friend: v || P.friend }); }

  c = page('お名前を、教えてください。', '検査票に印字します。あだ名でも、空欄でも、かまいません。'); speak('in_name');
  save({ name: await field(c, '', 'つぎへ') });

  c = page('検査する目を、選んでください。', '反対の目は、手で覆います。見えにくいほうの目は、避けてください。');
  const eye = await choose(c, [['R', '右目を検査する', '左目を覆います'], ['L', '左目を検査する', '右目を覆います']], 'wide');
  save({ eye }); S.eye = eye; S.side = eye === 'R' ? 1 : -1;

  c = page('付き添いの方は、いらっしゃいますか。'); speak('in_comp');
  const [v, el] = await ui.buttons(c, [[true, 'いる'], [false, 'いない']], 'row'); await ui.circle(el);
  if (!v) {
    // 書き直されるのは、これが最初
    await wait(900); await say('in_comp_no', { gap: 500, sub: false });
    const s = el.querySelector('.mark'); if (s) { s.style.transition = 'opacity .5s'; s.style.opacity = 0.16; }
    await ui.circle(c.querySelector('.btns button'), { ms: 1500 }); await wait(1300);
  } else await wait(500);
  save({ comp: v });

  // 照会
  const rows = h('div', { style: { font: '17px/2.1 var(--dot)' } }), k = h('div.card', {}, h('header', {}, h('b', {}, '健診記録 照会'), h('span', {}, '自動')), rows); ui.show(k);
  say('in_lookup', { hold: false, sub: false });
  const line = async (a, b, ms = 420) => { const r = h('div', { style: { display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted #1d1b1855' } }, h('span', {}, a), h('span', {}, '')); rows.append(r); audio.play('click', { vol: 0.25 }); for (let i = 1; i <= b.length; i++) { r.lastChild.textContent = b.slice(0, i); await wait(36); } await wait(ms); };
  await wait(900); await line('照会先', '三歳児健診', 700); await line('氏名', P.name ? `${P.name} 様` : '(記入なし)', 500); await line('視覚検査', '受診済'); await line('判定', '見える', 700); await line('処置', '済', 700); await line('付き添い', '1名', 900);
  await say('in_found', { gap: 700, sub: false }); await ui.fadeOut(500); await sayTime(); await wait(500);
}

// 部屋の見取り図。答えた向きから、あとで本当に音がする
function plan(card) {
  return new Promise((resolve, reject) => {
    const s = svg('svg', { class: 'plan', viewBox: '0 0 300 300', role: 'group', 'aria-label': '部屋の見取り図' });
    s.append(svg('rect', { x: 36, y: 36, width: 228, height: 228, fill: '#fffdf633', stroke: '#1d1b18', 'stroke-width': 3 }));
    // 机と画面と、あなた
    s.append(svg('rect', { x: 112, y: 102, width: 76, height: 26, fill: 'none', stroke: '#1d1b18', 'stroke-width': 1.4 }), svg('rect', { x: 128, y: 106, width: 44, height: 5, fill: '#1d1b18' }));
    s.append(svg('ellipse', { cx: 150, cy: 160, rx: 21, ry: 11, fill: '#1d1b18' }), svg('circle', { cx: 150, cy: 157, r: 9.5, fill: '#e8e4d8', stroke: '#1d1b18', 'stroke-width': 2 }));
    s.append(svg('text', { x: 150, y: 98, 'text-anchor': 'middle' }, '画面'), svg('text', { x: 150, y: 191, 'text-anchor': 'middle' }, 'あなた'));
    let over = false; wait(1e9).catch((e) => { over = true; reject(e); });
    const D = [[0, 150, 36, 0], [45, 226, 36, 0], [90, 264, 150, 90], [135, 226, 264, 180], [180, 150, 264, 180], [225, 74, 264, 180], [270, 36, 150, 270], [315, 74, 36, 0]];
    for (const [az, x, y, r] of D) {
      const g = svg('g', { class: 'door', transform: `translate(${x} ${y}) rotate(${r})`, tabindex: 0, role: 'button', 'aria-label': `ドア ${['正面', '右前', '右', '右後ろ', '後ろ', '左後ろ', '左', '左前'][az / 45]}` });
      g.append(svg('rect', { x: -20, y: -3, width: 40, height: 6, fill: '#e8e4d8' }), svg('path', { d: 'M-20 0 L-20 38 M-20 38 A38 38 0 0 0 20 0', fill: 'none', stroke: '#1d1b18', 'stroke-width': 1.8 }), svg('rect', { class: 'hit', x: -36, y: -34, width: 72, height: 78 }));
      const go = async () => {
        if (over) return; over = true; g.querySelector('path').style.stroke = '#b0281e'; g.querySelector('path').style.strokeWidth = 3.4;
        audio.play('click', { vol: 0.4 }); try { await wait(900); audio.play('click', { az, dist: 2.6, vol: 1.3, rate: 0.55, rev: 0.6 }); await wait(900); resolve(az); } catch (e) { reject(e); }
      };
      g.addEventListener('click', go); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); s.append(g);
    }
    card.append(s);
  });
}

async function stepper(card, v, lo, hi, unit) {
  const out = h('output', {}, ''), rg = h('input', { type: 'range', min: String(lo), max: String(hi), step: '1', 'aria-label': unit }); rg.value = v;
  const set = (x) => { v = Math.max(lo, Math.min(hi, Math.round(x))); rg.value = v; out.replaceChildren(String(v), h('small', {}, unit)); };
  rg.addEventListener('input', () => set(+rg.value)); set(v);
  card.append(h('div.stepper', {}, h('button', { type: 'button', 'aria-label': '減らす', onclick: () => set(v - 1) }, '−'), out, h('button', { type: 'button', 'aria-label': '増やす', onclick: () => set(v + 1) }, '+')), rg);
  await ui.next(card); return v;
}

// ---- イヤホン ------------------------------------------------------------------

export async function headphones() {
  setField(false, 'center'); ui.hud('音響確認'); gfx.draw = (g) => g.field(BLACK); gfx.resetPost(); ui.subMode('below');
  audio.loop('hum', 'hum', 0.05); preload('hp_on', 'hp_knock', 'hp_ok', 'hp_back');
  const box = h('div.dark', { style: { textAlign: 'center', width: 'min(460px, 86vw)' } }, h('p', { style: { fontSize: '15px', lineHeight: 2, color: '#a29f97' } }, 'イヤホンの L を左の耳に、R を右の耳に。音量は、ささやき声が聞きとれるくらいに。')); ui.show(box);
  say('hp_on', { hold: false }); await wait(900); await ui.next(box, 'つけました'); await ui.fadeOut(300);
  await say('hp_knock', { gap: 200 });
  const half = () => {
    const L = h('div', { style: { position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: '1fr 1fr' } }); let give; const got = new Promise((r) => { give = r; });
    for (const [v, t] of [[-90, '左'], [90, '右']]) L.append(h('button', { type: 'button', onclick: () => give(v), style: { background: 'none', border: 0, borderRight: v < 0 ? '1px solid #ffffff14' : 0, color: '#6f6d68', font: '26px var(--mincho)', cursor: 'pointer' } }, t));
    ui.show(L); return got;
  };
  let wrong = 0;
  const key = (give) => { const f = (e) => { if (e.code === 'ArrowLeft') give(-90); if (e.code === 'ArrowRight') give(90); }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); };
  for (const az of [-90, 90, pick([-90, 90])]) {
    let ok = false;
    while (!ok) {
      let k; const got = half(), byKey = new Promise((r) => { k = key(r); });
      await wait(rand(500, 1100)); audio.play('knock', { az, dist: 1.2, vol: 1.1, rev: 0.35 });
      const v = await Promise.race([got, byKey, wait(6000)]); k();
      if (v === az || !audio.ctx) ok = true; else if (typeof v === 'number' && ++wrong >= 2) { ui.toast('左右が逆に聞こえるときは、イヤホンの向きを確かめてください。', 4200); if (wrong >= 4) ok = true; }
    }
    ui.clear(); await say('hp_ok', { gap: 250 });
  }
  // 四回目は、左でも右でもない
  half(); await wait(1500); audio.play('knock3', { az: 180, dist: 0.8, vol: 1.15, rev: 0.4 }); await wait(2600); ui.clear();
  await say('hp_back', { gap: 800 });
}
