// 検査票(1 枚の画像)と共有

import { wait } from '../core/stage.js';
import { ui, h } from '../core/ui.js';
import { P } from '../core/store.js';
import { Report, stamp } from '../core/report.js';
import { RESULT } from './test1.js';
import { META } from '../core/assets.js';

import { debrief } from './debrief.js';

const HOME = 'https://github30.github.io/opus56-horror/';
const TEXT = {
  B: { name: '見えない', sub: '正常', comp: '同伴のまま帰宅', next: '今夜、就寝時', head: '判定　見えない(正常)', tail: '見えないものは、いないものとして、あつかいます。' },
  C: { name: '見える', sub: '交代', comp: '交代済', next: '次の方', head: '判定　見える', tail: '次の方の付き添いを、お願いします。' },
  D: { name: 'お帰りになりました', sub: '終了', comp: 'お帰りになりました', next: 'なし', head: '判定　両眼で見えた', tail: 'もう、見えなくても、大丈夫です。' },
};
export const shareText = (k) => ({ B: '片目だけの視野検査を受けました。判定は「見えない(正常)」。付き添いの方は、同伴のまま帰宅。', C: '片目だけの視野検査を受けました。判定は「見える」。付き添いの方と、交代しました。', D: '片目だけの視野検査を受けました。付き添いの方は、お帰りになりました。' }[k] + '\n『見えたら、押してください。』');

async function image(kind) {
  const t = TEXT[kind], swap = kind === 'C', me = P.name ? `${P.name} 様` : '記入なし', fr = P.friend ? `${P.friend} 様` : '氏名不詳', r = new Report(722);
  try { await Promise.race([document.fonts.load('16px Dot', '検査'), wait(1200)]); } catch { /* 代替書体で続ける */ }
  r.text('視野検査報告書', 44, r.y, 26, { bold: true }); r.text(`No.${String(P.visits).padStart(6, '0')}`, 576, r.y + 9, 16, { align: 'right' }); r.y += 40; r.rule(4);
  r.pair('氏名', swap ? fr : me, '日時', stamp()); r.pair('付き添い', swap ? me : fr, '検査眼', P.eye === 'R' ? '右眼' : '左眼'); r.pair('付添状況', t.comp, '次回', t.next); r.rule(6);
  const ph = 392, m = r.map({ x0: -13, x1: 21, y0: -11.5, y1: 11.5, height: ph }), f = META.front;
  if (f && kind !== 'D') { const kk = 20 * m.k / (f.foot - f.top), w = kk * f.w / f.h; r.halftone('front', m.X(-6) - f.cx * w, m.bottom - 6 - f.foot * kk, w, kk, { dark: 0.36, contrast: 0.95, cell: 3 }); }
  if (f && kind === 'D') r.halftone('kid', m.X(-6) - 40, m.bottom - 128, 80, 120, { invert: true, dark: 0.32, contrast: 0.4, cell: 3.4 });
  const pts = RESULT.points.length ? RESULT.points.filter((p) => p.seen) : Array.from({ length: 34 }, (_, i) => ({ x: 1.5 + (i * 7.31) % 18, y: -9 + (i * 4.17) % 18 })); for (const p of pts) if (Math.abs(p.y) < 11 && p.x > -2.4 && p.x < 20.5) r.g.fillRect(m.X(p.x) - 1.5, m.Y(p.y) - 1.5, 3, 3);
  r.g.lineWidth = 1.4; r.g.strokeStyle = '#26221d'; r.g.beginPath(); r.g.ellipse(m.X(15.5), m.Y(1.5), 2.7 * m.k, 3.7 * m.k, 0, 0, 7); r.g.stroke(); r.text('盲点', m.X(15.5), m.Y(1.5) - 8, 16, { align: 'center' });
  r.rule(8); r.text(t.head, 44, r.y + 2, 26, { bold: true }); r.y += 44; r.text(t.tail, 44, r.y, 16); r.y += 38; r.text('見えたら、押してください。', 44, r.y, 16); r.text('github30.github.io/opus56-horror', 576, r.y, 16, { align: 'right' });
  r.p.drawImage(r.ink, 0, 0);
  // 判の跡
  const p = r.p, cx = 506 * 2, cy = 601 * 2; p.save(); p.translate(cx, cy); p.rotate(-0.13); p.globalAlpha = 0.78; p.strokeStyle = p.fillStyle = '#b0281e'; p.lineWidth = 6; p.beginPath(); p.arc(0, 0, 84, 0, 7); p.stroke(); p.lineWidth = 2.5; p.beginPath(); p.arc(0, 0, 73, 0, 7); p.stroke(); p.font = '700 46px Ui, sans-serif'; p.textAlign = 'center'; p.textBaseline = 'middle'; p.fillText({ B: '正常', C: '交代', D: '終了' }[kind], 0, 3); p.restore();
  return new Promise((ok) => r.cv.toBlob((b) => ok(b), 'image/png'));
}

export async function sheet(kind) {
  const blob = await image(kind), url = URL.createObjectURL(blob), t = TEXT[kind], n = Object.keys(P.ends).length;
  // 招待のリンクにだけ、名前が入る。# より後ろはサーバーへ送られない
  const link = P.name ? `${HOME}#t=${encodeURIComponent(P.name)}` : HOME, text = shareText(kind);
  const file = (() => { try { return new File([blob], 'kensahyo.png', { type: 'image/png' }); } catch { return null; } })();
  const box = h('div.end.dark', {}, h('h2', {}, t.name), h('img', { src: url, alt: `検査票。${t.head}` }));
  const acts = h('div.btns.wide'); const add = (label, note, fn) => acts.append(h('button', { type: 'button', onclick: fn }, h('b', {}, label), note ? h('small', {}, note) : null));
  if (kind === 'C') add(P.name ? '次の方を、呼ぶ' : '次の方を、招待する', P.name ? 'あなたが、その人の付き添いになります' : null, async () => { const s = P.name ? `あなたの付き添いは、${P.name} です。` : '次の方、どうぞ。'; try { if (navigator.share) await navigator.share({ text: s, url: link }); else { await navigator.clipboard.writeText(`${s}\n${link}`); ui.toast(P.name ? 'お名前入りのリンクを、コピーしました。' : 'リンクを、コピーしました。'); } } catch { /* 取り消し */ } });
  add('検査票を、保存する', '画像(PNG)', async () => { const a = h('a', { href: url, download: 'kensahyo.png' }); document.body.append(a); a.click(); a.remove(); });
  add('結果を、共有する', null, async () => { try { if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: `${text}\n${HOME}` }); else window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(HOME)}`, '_blank', 'noopener'); } catch { /* 取り消し */ } });
  box.append(acts);
  box.append(h('p', { style: { marginTop: '22px', textAlign: 'center' } }, `結末 ${n} / 3`, n < 3 ? h('br') : null, n < 3 ? hint(kind) : null));
  ui.show(box, 'scroll'); ui.hud(); box.style.opacity = 0; box.style.transition = 'opacity 1.6s'; await wait(60); box.style.opacity = 1;
  const [v] = await ui.buttons(box, [['about', '種明かしを読む', 'あなたの目に、実際に起きていたこと'], ['top', 'おわる', null]], 'wide');
  if (v === 'about') await debrief(true);
  URL.revokeObjectURL(url);
}

const hint = (k) => { const e = P.ends; if (!e.D) return e.B && e.C ? '付き添いの方は、最後に、お願いをしていました。' : k === 'B' ? '見えていたなら、そう答えることもできました。' : '最後まで、押さずにいることもできました。'; return !e.C ? 'すぐに押していたら、どうなっていたでしょうか。' : '最後まで、なにも見なかったことにすることもできます。'; };
