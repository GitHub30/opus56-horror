// 共有用の画像とアイコンを作る。
//   python3 -m http.server 8123  を起動してから  node tools/og.cjs
// 共有画像そのものが盲点の実演になっている。左目を閉じ、白い点を見たまま近づくと、右の人が消える。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const OUT = path.join(__dirname, '..', 'assets');
const m = JSON.parse(fs.readFileSync(path.join(OUT, 'img', 'meta.json'), 'utf8')).front;

// 白い点から頭の中心までを 15.5 度とみなすと、頭は 5.5 × 7.5 度の中に収まる
const DOT = { x: 118, y: 352 }, HEAD = { x: 1022, y: 400 }, H = 300;
const k = H / (m.chin - m.top), w = k * m.w / m.h, left = HEAD.x - m.cx * w, top = HEAD.y - (m.top + m.chin) / 2 * k;

const html = `<!DOCTYPE html><meta charset="utf-8"><base href="${BASE}"><style>
@font-face{font-family:M;src:url(assets/fonts/mincho.woff2)}@font-face{font-family:U;src:url(assets/fonts/ui.woff2)}
*{margin:0}body{width:1200px;height:630px;background:#070708;position:relative;overflow:hidden;color:#e9e6dd}
.fig{position:absolute;left:${left}px;top:${top}px;width:${w}px;filter:brightness(.72) contrast(1.05);-webkit-mask-image:linear-gradient(#000 ${m.chin * 100}%,#0000 ${(m.chin + 0.075) * 100}%)}
.dot{position:absolute;left:${DOT.x - 13}px;top:${DOT.y - 13}px;width:26px;height:26px;border-radius:50%;background:#fff;box-shadow:0 0 18px #fff5}
h1{position:absolute;left:196px;top:118px;font:400 62px/1.42 M;letter-spacing:.06em;font-weight:400}
p{position:absolute;left:200px;top:404px;font:25px/2 U;color:#b9b5aa}small{position:absolute;left:200px;top:552px;font:17px U;letter-spacing:.2em;color:#7d7a72}
.v{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,#0000 55%,#000a)}
</style><img class="fig" src="assets/img/front.webp"><div class="v"></div><div class="dot"></div>
<h1>見えたら、<br>押してください。</h1><p>左目を閉じて、白い点だけを見たまま、<br>ゆっくり、画面に近づいてください。</p><small>VISUAL FIELD TEST ／ HORROR</small>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await p.route('**/__og.html', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); await p.goto(BASE + '__og.html'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, 'og.jpg'), type: 'jpeg', quality: 88 });
  const q = await b.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
  const svg = fs.readFileSync(path.join(OUT, 'icon.svg'), 'utf8').replace(' rx="12"', '');
  await q.setContent(`<style>*{margin:0}svg{display:block;width:180px;height:180px}</style>${svg}`); await q.screenshot({ path: path.join(OUT, 'icon-180.png') });
  await b.close(); for (const f of ['og.jpg', 'icon-180.png']) console.log(f, fs.statSync(path.join(OUT, f)).size >> 10, 'KB');
})();
