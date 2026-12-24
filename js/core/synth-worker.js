// 効果音の合成は重いので、画面を止めないように別スレッドで行う。
import * as Y from './synth.js';

self.onmessage = (e) => {
  const { id, fn, args } = e.data;
  try {
    const out = Y[fn](...args);
    const ch = Array.isArray(out) ? out : [out];
    self.postMessage({ id, ch }, ch.map((c) => c.buffer));
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
