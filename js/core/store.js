// 端末の中だけに残す記録。サーバーへは何も送らない。

const KEY = 'vft.v1';
const DEF = {
  name: '', friend: '', height: 160, age: 20, alone: null, comp: null, door: 135, hadFriend: null,
  eye: 'R', loud: true, ppd: 0, visits: 0, lastAt: 0, lastEnd: '', ends: {}, stage: '', quit: 0,
};

export const P = { ...DEF, ends: {} };

export function load() {
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') for (const k of Object.keys(DEF)) if (k in j && (DEF[k] === null || typeof j[k] === typeof DEF[k])) P[k] = j[k]; } catch { /* 記録なしで続ける */ }
  return P;
}
export function save(o = {}) { Object.assign(P, o); try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* 保存できない環境 */ } }
export function wipe() { try { localStorage.removeItem(KEY); } catch { /* 無視 */ } for (const k of Object.keys(P)) P[k] = k === 'ends' ? {} : DEF[k]; }

// 入力された名前は、表示専用の短い文字列に整える
export function cleanName(s, max = 12) {
  return Array.from(String(s || '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>&"'`\\]/g, '').trim()).slice(0, max).join('');
}

export const agoText = (ms) => {
  const m = Math.floor(ms / 60000); if (m < 1) return ''; if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}時間`; return `${Math.floor(h / 24)}日`;
};
