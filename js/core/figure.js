// 付き添いの方。いつも「実際にそこに立っていたら」の大きさで描く。

import { S, pxPerM, clamp, lerp } from './stage.js';
import { P } from './store.js';
import { META } from './assets.js';

export const tall = () => P.height / 100;

// d メートル先に立つ姿。eye は、背丈のうち固視点の高さに来る割合
export function figure(g, name, d, { dx = 0, x = null, eye = null, bright = 0.3, blur = 0, tint = [1, 1, 1], a = 1, mode = 0, args = null, fadeB = 1, darkB = 0.35, squeeze = 1, rot = 0, flip = false } = {}) {
  const m = META[name]; if (!m) return null;
  const pm = pxPerM(d), H = tall() + 0.05, hp = H * pm / (m.foot - m.top), wp = hp * m.w / m.h;
  const e = eye ?? lerp(0.9, 0.56, clamp((d - 0.8) / 4.2, 0, 1)) ;
  const cy = S.fix.y - ((1 - e) * H * pm) - m.top * hp + hp / 2;
  const cx = (x ?? S.fix.x) + dx * pm + (0.5 - m.cx) * wp * squeeze;
  g.sprite(name, cx, cy, wp * squeeze, hp, { bright, blur, tint, a, mode, args, fadeB, darkB, rot, flip });
  return { cx, cy, w: wp, h: hp, pm, top: S.fix.y - (1 - e) * H * pm, foot: S.fix.y + e * H * pm };
}

// 5m 先の輪郭の内側か(x: 中心からの m、y: 床からの m)。帽子・頭・スモック・脚
export function inside(x, y, grow = 0) {
  const H = tall() + 0.05, a = Math.abs(x) - grow;
  if (y > H + grow || y < -grow) return false;
  if (y > H - 0.13) return a < 0.13;
  if (y > H - 0.2) return a < 0.19;
  if (y > H - 0.34) return a < 0.13;
  if (y > 0.4) return a < 0.2 + 0.09 * (1 - (y - 0.4) / (H - 0.74));
  return a < 0.13;
}
