// 音。効果音はすべて実行時に合成し、頭部伝達関数(HRTF)で「部屋の中の位置」に置く。
// 方位 az は度: 0 = 画面の方向, 90 = 右, 180 = 真後ろ。距離はメートル。

import * as Y from './synth.js';

const LO = 22050, HI = 44100;

// 名前 → [合成関数, サンプルレート, 追加の引数]
const BANK = {
  hum: ['hum', LO], dread: ['dread', LO], tinnitus: ['tinnitus', HI],
  shutter0: ['shutter', LO, 1], shutter1: ['shutter', LO, 2], shutter2: ['shutter', LO, 3], shutter3: ['shutter', LO, 4],
  beep: ['beep', LO], click: ['clicker', LO],
  step0: ['footstep', LO, 11, { creak: 0 }], step1: ['footstep', LO, 12, { creak: 0.2 }], step2: ['footstep', LO, 13, { creak: 1 }], step3: ['footstep', LO, 14, { creak: 0 }], step4: ['footstep', LO, 15, { creak: 0.6 }],
  doorOpen: ['doorOpen', LO, 9], doorClose: ['doorClose', LO, 10],
  knock: ['knock', LO, 3, 2], knock3: ['knock', LO, 8, 3],
  cloth0: ['cloth', LO, 4, 0.7], cloth1: ['cloth', LO, 5, 0.45], cloth2: ['cloth', LO, 6, 1.1],
  bones: ['bones', LO, 6, 6, 0.5], bones2: ['bones', LO, 27, 14, 1.6], crack: ['bones', LO, 33, 2, 0.05],
  breath: ['breath', LO, 7, {}], breath2: ['breath', LO, 17, { inS: 1.5, hold: 0.35, outS: 2.1, rasp: 0.4 }],
  heart: ['heartbeat', LO], blink: ['blink', HI, 12],
  shriek: ['shriek', HI, 21], impact: ['impact', HI, 22],
  bird0: ['bird', LO, 31], bird1: ['bird', LO, 32], bird2: ['bird', LO, 35], bird3: ['bird', LO, 38],
};
// 起動直後に要るもの。残りは順番に裏で作る
const FIRST = ['beep', 'click', 'hum', 'cloth1', 'knock', 'shutter0', 'shutter1', 'shutter2', 'shutter3'];

class Audio {
  constructor() {
    this.ctx = null; this.bufs = {}; this.jobs = {}; this.loud = true; this.loops = {}; this.live = new Set(); this.seq = 0;
    this.held = false; // こちらの都合(一時停止)で止めているか
    // 着信や機器の切り替えで止められた音は、次の操作で戻す
    for (const ev of ['pointerup', 'touchend', 'keydown']) window.addEventListener(ev, () => { if (this.ctx && !this.held && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }, true);
  }

  // 必ず利用者の操作の中で呼ぶ(ブラウザの自動再生制限)
  async init() {
    if (this.ctx) { await this.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    // iPhone のマナーモードでも鳴るように、対応ブラウザでは「再生」用途だと宣言する
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 非対応 */ }
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -5; lim.knee.value = 4; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.14;
    lim.connect(ctx.destination);
    this.master = G(1, lim);
    this.duck = G(1, this.master);        // 環境音。声が出ている間は少し下がる
    this.bus = { sfx: G(1, this.master), voice: G(1, this.master), amb: G(1, this.duck), music: G(1, this.master) };
    this.room = ctx.createConvolver(); this.hall = ctx.createConvolver();
    this.roomIn = G(1, this.room); this.hallIn = G(1, this.hall);
    this.room.connect(G(0.42, this.master)); this.hall.connect(G(0.5, this.master));
    const L = ctx.listener;
    if (L.forwardX) { L.forwardX.value = 0; L.forwardY.value = 0; L.forwardZ.value = -1; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } else L.setOrientation(0, 0, -1, 0, 1, 0);
    await this.resume();
    this.startWorker();
    this.synth('roomIR', [LO]).then((b) => { this.room.buffer = this.ir(b); }).catch(() => {});
    this.synth('hallIR', [LO]).then((b) => { this.hall.buffer = this.ir(b); }).catch(() => {});
    for (const n of FIRST) this.get(n);
    for (const n of Object.keys(BANK)) this.get(n);
    return true;
  }

  // 畳み込みの IR は出力と同じサンプルレートでなければならない
  ir([l, r]) {
    const sr = this.ctx.sampleRate, k = LO / sr, n = Math.floor(l.length / k), b = this.ctx.createBuffer(2, n, sr);
    [l, r].forEach((src, c) => { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), f = x - j; d[i] = (src[j] || 0) * (1 - f) + (src[j + 1] || 0) * f; } });
    return b;
  }

  startWorker() {
    try {
      this.worker = new Worker(new URL('./synth-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => { const p = this.jobs[e.data.id]; if (!p) return; delete this.jobs[e.data.id]; if (e.data.error) p.no(new Error(e.data.error)); else p.ok(e.data.ch); };
      this.worker.onerror = () => { const js = this.jobs; this.jobs = {}; this.worker = null; for (const p of Object.values(js)) p.local(); };
    } catch { this.worker = null; }
  }

  synth(fn, args) {
    return new Promise((ok, no) => {
      const local = () => setTimeout(() => { try { const o = Y[fn](...args); ok(Array.isArray(o) ? o : [o]); } catch (e) { no(e); } }, 0);
      if (!this.worker) return local();
      const id = ++this.seq; this.jobs[id] = { ok, no, local };
      this.worker.postMessage({ id, fn, args });
    });
  }

  get(name) {
    if (this.bufs[name]) return this.bufs[name];
    const [fn, sr, ...rest] = BANK[name];
    return this.bufs[name] = this.synth(fn, [sr, ...rest]).then(([d]) => {
      const b = this.ctx.createBuffer(1, d.length, sr); b.copyToChannel(d, 0); this.bufs[name].val = b; return b;
    });
  }

  async resume() { this.held = false; try { if (this.ctx && this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 600))]); } catch { /* 次の操作で再試行 */ } }
  async suspend() { this.held = true; try { if (this.ctx) await this.ctx.suspend(); } catch { /* 無視 */ } }
  get t() { return this.ctx ? this.ctx.currentTime : 0; }

  // 音を部屋の中に置く。返り値の move() で動かし、stop() で消す
  place(node, { az = null, dist = 1, el = 0, bus = 'sfx', rev = 0.25, hall = 0, vol = 1, lp = 0 } = {}) {
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = vol;
    let head = node, pan = null, flt = null;
    if (lp) { flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = lp; head.connect(flt); head = flt; }
    head.connect(g);
    const tail = [node, g, flt];
    if (az !== null) {
      pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 1; pan.rolloffFactor = 1; pan.maxDistance = 50;
      g.connect(pan); pan.connect(this.bus[bus]); tail.push(pan);
    } else g.connect(this.bus[bus]);
    // 遠い音ほど、直接音より部屋の響きが勝つ
    const send = ctx.createGain(); send.gain.value = rev * (az === null ? 1 : 1 / Math.sqrt(Math.max(0.6, dist))); g.connect(send); send.connect(this.roomIn); tail.push(send);
    if (hall) { const s2 = ctx.createGain(); s2.gain.value = hall; g.connect(s2); s2.connect(this.hallIn); tail.push(s2); }
    const pos = (a, d, e) => { const r = a * Math.PI / 180, q = Math.max(0.12, d); return [Math.sin(r) * q, e, -Math.cos(r) * q]; };
    const set = (a, d, e = 0, over = 0) => {
      if (!pan) return; const p = pos(a, d, e), t = ctx.currentTime;
      if (pan.positionX) ['positionX', 'positionY', 'positionZ'].forEach((k, i) => { const P = pan[k]; if (over > 0) { P.cancelScheduledValues(t); P.setValueAtTime(P.value, t); P.linearRampToValueAtTime(p[i], t + over); } else P.value = p[i]; });
      else pan.setPosition(...p);
      send.gain.setTargetAtTime(rev / Math.sqrt(Math.max(0.6, d)), t, Math.max(0.01, over / 3));
    };
    if (pan) set(az, dist, el);
    return { g, set, off: () => tail.forEach((n) => { try { n && n.disconnect(); } catch { /* 済み */ } }) };
  }

  playBuffer(b, o = {}) {
    if (!this.ctx || !b) return NULL;
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = o.rate || 1; src.loop = !!o.loop;
    const pl = this.place(src, o), t = ctx.currentTime + (o.delay || 0);
    if (o.fade) { pl.g.gain.setValueAtTime(0, t); pl.g.gain.linearRampToValueAtTime(o.vol ?? 1, t + o.fade); }
    if (o.from !== undefined) src.start(t, o.from, o.len); else src.start(t);
    const h = {
      src, vol: (v, over = 0.05) => { const T = ctx.currentTime; pl.g.gain.cancelScheduledValues(T); pl.g.gain.setTargetAtTime(v, T, Math.max(0.005, over / 3)); },
      move: pl.set, rate: (r, over = 0.1) => src.playbackRate.setTargetAtTime(r, ctx.currentTime, over / 3),
      stop: (f = 0.03) => { const T = ctx.currentTime; try { pl.g.gain.cancelScheduledValues(T); pl.g.gain.setValueAtTime(pl.g.gain.value, T); pl.g.gain.linearRampToValueAtTime(0, T + f); src.stop(T + f + 0.02); } catch { /* 済み */ } },
    };
    this.live.add(h);
    src.onended = () => { this.live.delete(h); pl.off(); };
    return h;
  }

  play(name, o = {}) {
    if (!this.ctx) return NULL;
    const p = this.get(name);
    if (p.val) return this.playBuffer(p.val, o);
    // まだ合成中なら、でき次第鳴らす(遅れすぎたら諦める)
    let real = null, dead = false; const t0 = performance.now();
    p.then((b) => { if (!dead && performance.now() - t0 < 1200) real = this.playBuffer(b, o); }).catch(() => {});
    return { vol: (...a) => real && real.vol(...a), move: (...a) => real && real.move(...a), rate: (...a) => real && real.rate(...a), stop: (...a) => { dead = true; if (real) real.stop(...a); } };
  }

  // 名前つきの持続音。同じ鍵で呼ぶと音量だけ変わる。vol 0 で消える
  async loop(key, name, vol, o = {}) {
    if (!this.ctx) return;
    const cur = this.loops[key];
    if (vol <= 0) { if (cur) { delete this.loops[key]; cur.dead = true; if (cur.h) cur.h.stop(o.fade ?? 1); } return; }
    if (cur) { cur.v = vol; if (cur.h) cur.h.vol(vol, o.fade ?? 1); return; }
    const slot = this.loops[key] = { v: vol };
    const b = await this.get(name).catch(() => null);
    if (slot.dead || !b) return;
    slot.h = this.playBuffer(b, { bus: 'amb', rev: 0, fade: o.fade ?? 1.5, ...o, vol: slot.v, loop: true });
  }

  stopLoops(fade = 0.6) { for (const k of Object.keys(this.loops)) this.loop(k, null, 0, { fade }); }
  silence(fade = 0.05) { this.stopLoops(fade); for (const h of [...this.live]) h.stop(fade); }

  duckFor(sec) {
    if (!this.ctx) return; const g = this.duck.gain, t = this.t;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.45, t, 0.05); g.setTargetAtTime(1, t + sec, 0.35);
  }

  step(i, o = {}) { return this.play(`step${i % 5}`, { rate: 0.94 + Math.random() * 0.12, rev: 0.3, ...o }); }

  jump(vol = 1) {
    const k = (this.loud ? 1 : 0.16) * vol;
    this.play('impact', { vol: 0.9 * k, rev: 0.1 }); this.play('shriek', { vol: 0.8 * k, rev: 0.12, hall: 0.2 });
  }
}

const NULL = { vol() {}, move() {}, rate() {}, stop() {} };
export const audio = new Audio();
