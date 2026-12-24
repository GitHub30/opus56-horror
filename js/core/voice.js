// 声。すべての行を 1 本の MP3 に詰め、必要な行のフレームだけを切り出して復号する。
// (全部を展開すると 100MB を超えるため)

import { audio } from './audio.js';
import { wait } from './stage.js';
import { ui } from './ui.js';

let bytes = null, frames = null, meta = null;
const FRAME = 1152 / 44100, DELAY = 0.026;
const cache = new Map();

export async function loadVoice(base) {
  const [j, b] = await Promise.all([
    fetch(base + 'voice.json').then((r) => { if (!r.ok) throw new Error('voice.json ' + r.status); return r.json(); }),
    fetch(base + 'voice.mp3').then((r) => { if (!r.ok) throw new Error('voice.mp3 ' + r.status); return r.arrayBuffer(); }),
  ]);
  meta = j; bytes = new Uint8Array(b); frames = index(bytes);
}

// MP3 のフレーム境界を先頭から数える(MPEG1 Layer3)
function index(u) {
  const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], SR = [44100, 48000, 32000], out = [];
  let i = 0;
  if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) i = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127));
  while (i + 4 < u.length) {
    if (u[i] === 0xff && (u[i + 1] & 0xfe) === 0xfa) {
      const br = BR[u[i + 2] >> 4], sr = SR[(u[i + 2] >> 2) & 3];
      if (br && sr) { out.push(i); i += Math.floor(144000 * br / sr) + ((u[i + 2] >> 1) & 1); continue; }
    }
    i++;
  }
  // 先頭の Xing/Info フレームは音ではない
  const f0 = out[0] + 4 + 17, tag = String.fromCharCode(...u.subarray(f0, f0 + 4)), tag2 = String.fromCharCode(...u.subarray(f0 + 15, f0 + 19));
  if (['Xing', 'Info'].includes(tag) || ['Xing', 'Info'].includes(tag2)) out.shift();
  return out;
}

function decode(ab) {
  return new Promise((ok, no) => { const p = audio.ctx.decodeAudioData(ab, ok, no); if (p && p.catch) p.then(ok, no); });
}

function clip(id) {
  if (cache.has(id)) return cache.get(id);
  const m = meta[id];
  const p = (async () => {
    const pre = 0.12, a = Math.max(0, Math.floor((m.t - pre) / FRAME)), z = Math.min(frames.length - 1, Math.ceil((m.t + m.d + 0.12) / FRAME));
    const buf = await decode(bytes.slice(frames[a], frames[z]).buffer);
    return { buf, from: Math.max(0, m.t - a * FRAME + DELAY), d: m.d };
  })();
  cache.set(id, p); p.catch(() => cache.delete(id));
  return p;
}

export const has = (id) => !!(meta && meta[id]);
export const info = (id) => meta[id];
export function preload(...ids) { for (const id of ids.flat()) if (has(id)) clip(id).catch(() => {}); }

let turn = 0;
// 声を出す。既定では言い終わるまで待つ
export async function say(id, { hold = true, gap = 260, vol = 1, az = null, dist = 0.35, sub = true, rate = 1, bus = 'voice', rev, hall = 0, text } = {}) {
  const m = meta && meta[id]; if (!m) { console.warn('voice?', id); return; }
  const w = id.startsWith('w_') || id.startsWith('daru_'), my = ++turn;
  const o = w ? { az: az ?? (Math.random() < 0.5 ? 1 : -1) * (120 + Math.random() * 30), dist, rev: rev ?? 0.12 } : { az, dist: az === null ? 1 : dist, rev: rev ?? 0.1 };
  if (audio.ctx) {
    const c = await clip(id).catch((e) => { console.warn('decode', id, e); return null; });
    if (c) { audio.duckFor(c.d); audio.playBuffer(c.buf, { ...o, bus, hall, vol: vol * (w ? 0.9 : 0.8), rate, from: c.from, len: c.d + 0.05 }); }
  }
  if (sub) ui.sub(text ?? m.s, w ? 'w' : 'm', m.d * 1000 / rate + (w ? 700 : 350), () => my === turn);
  if (hold) await wait(m.d * 1000 / rate + gap);
}


// 「ただいまの時刻は 午後十一時 42分です。」
export async function sayTime() {
  const d = new Date(), h = `h_${d.getHours()}`, n = `n_${d.getMinutes()}`;
  preload(h, n);
  const text = '現在時刻　' + meta[h].s + (d.getMinutes() ? `${d.getMinutes()}分` : 'ちょうど');
  ui.sub(text, 'm', (meta.time_now.d + meta[h].d + meta[n].d) * 1000 + 700);
  await say('time_now', { gap: 60, sub: false }); await say(h, { gap: 20, sub: false }); await say(n, { sub: false });
}

// 長い音源(歌)
const tracks = {};
export function loadTrack(name, url) {
  return tracks[name] = tracks[name] || fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); });
}
const dec = {};
export async function track(name) { return dec[name] = dec[name] || tracks[name].then(decode); }
