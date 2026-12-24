// WebGL2 の描画。即時モードで、各ステージの draw() から毎フレーム呼ぶ。
// 暗い階調が命なので、浮動小数バッファに描いてから最後に 1 回だけディザをかけて 8bit に落とす。

import { S, clock, onLayout } from './stage.js';

const VS = `#version 300 es
in vec2 p; in vec2 uv; in vec4 c; in vec4 k; uniform vec2 uRes; out vec2 vUv; out vec4 vC; out vec4 vK;
void main(){ vUv=uv; vC=c; vK=k; gl_Position=vec4(p.x/uRes.x*2.-1., 1.-p.y/uRes.y*2., 0., 1.); }`;

const FULL = `#version 300 es
out vec2 v; void main(){ vec2 q=vec2((gl_VertexID<<1)&2, gl_VertexID&2); v=q; gl_Position=vec4(q*2.-1.,0.,1.); }`;

const NOISE = `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }`;

// 光点。k.x = 縁の硬さ(0:ガウス 1:円盤)
const DOT = `#version 300 es
precision highp float; in vec2 vUv; in vec4 vC; in vec4 vK; out vec4 o;
void main(){ float r=length(vUv); float g=exp(-r*r*4.5)*smoothstep(1.,.8,r); float d=smoothstep(.56,.44,r)+.22*exp(-r*r*5.)*smoothstep(1.,.7,r);
float a=mix(g,d,vK.x)*vC.a; o=vec4(vC.rgb*a, a*vK.y); }`;

// 画像。k = (明るさ, ぼかし(mip), モード, 引数)
const SPR = `#version 300 es
precision highp float; in vec2 vUv; in vec4 vC; in vec4 vK; uniform sampler2D uTex; uniform vec4 uA; uniform float uT; out vec4 o; ${NOISE}
void main(){ vec2 uv=vUv; float m=vK.z;
if(m>2.5&&m<3.5){ float w=uA.x; uv.x+=(vn(vec2(uv.y*24.,uT*.0021))-.5)*w; uv.y+=(vn(vec2(uv.x*18.,uT*.0017+9.))-.5)*w*.6; }
if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) discard;
vec4 t=texture(uTex,uv,vK.y); float al=t.a*vC.a; vec3 c=t.rgb/max(t.a,.001);
if(m>.5&&m<1.5){ c=vC.rgb; }
else if(m>1.5&&m<2.5){ float l=dot(c,vec3(.299,.587,.114)); l=clamp((l-.5)*uA.x+.5+uA.y,0.,1.); c=vec3(l)*vC.rgb*vK.x; }
else { c=c*vC.rgb*vK.x; }
o=vec4(c*al,al); }`;

// 視野の地。ドーム状の薄明かり、奥の暗がり、浮遊する塵
const FIELD = `#version 300 es
precision highp float; in vec2 v; uniform vec2 uRes; uniform vec2 uFix; uniform float uPpd; uniform float uT; uniform vec3 uBase; uniform vec3 uGlow; uniform vec4 uP; out vec4 o; ${NOISE}
void main(){ vec2 p=vec2(v.x,1.-v.y)*uRes; vec2 d=(p-uFix)/uPpd; float r=length(d);
vec3 c=uBase+uGlow*exp(-r*r/(uP.x*uP.x));
c*=mix(1.,.86+.28*fbm(d*.55+3.7),uP.y);
if(uP.z>0.){ vec2 g=d*2.6; vec2 i=floor(g); float s=h12(i+7.); vec2 q=fract(g)-.5-(vec2(h12(i+1.3),h12(i+4.9))-.5)*.7; float tw=.75+.25*sin(uT*.0004*(1.+s)+s*40.); c+=uP.z*step(.52,s)*exp(-dot(q,q)*180.)*tw*(s-.3); }
o=vec4(c,1.); }`;

// 運動残効のための輪。中心へ吸い込まれ続ける
const RINGS = `#version 300 es
precision highp float; in vec2 v; uniform vec2 uRes; uniform vec2 uFix; uniform float uPpd; uniform float uT; uniform vec4 uP; out vec4 o;
void main(){ vec2 p=vec2(v.x,1.-v.y)*uRes; vec2 d=(p-uFix)/uPpd; float r=length(d); float a=atan(d.y,d.x);
float ph=log(max(r,.05))*uP.y+uP.x+ .0*a; float w=.5+.5*sin(ph*6.2831853); w=smoothstep(.18,.82,w);
float m=smoothstep(.35,1.1,r); float l=mix(.055,uP.z,w)*m; o=vec4(vec3(l)*vec3(1.,.97,.92),1.); }`;

const POST = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D uTex; uniform vec2 uRes; uniform float uT; uniform vec4 uP; uniform vec4 uQ; uniform vec3 uFlash; uniform vec4 uLid; out vec4 o; ${NOISE}
void main(){ vec2 uv=v;
float gl=uQ.x; if(gl>0.){ float b=floor(uv.y*46.); float n=h12(vec2(b,floor(uT*.018))); uv.x+=step(1.-gl*.55,n)*(h12(vec2(b,floor(uT*.018)+3.))-.5)*.16*gl; }
vec2 c=uv-.5; float ca=uP.z*(1.+gl*6.);
vec3 col; if(ca>0.){ col=vec3(texture(uTex,uv+c*ca).r,texture(uTex,uv).g,texture(uTex,uv-c*ca).b); } else col=texture(uTex,uv).rgb;
float l=dot(col,vec3(.3,.59,.11));
float g=(h12(gl_FragCoord.xy*.71+fract(uT*.0137)*vec2(311.7,173.3))-.5);
col+=g*uP.x*(.35+.65*sqrt(max(l,0.)));
col*=1.-uP.y*dot(c,c)*1.9;
col=mix(col,uFlash,uQ.z); col*=uQ.y;
if(uLid.x>0.){ vec2 q=(vec2(v.x,1.-v.y)*uRes-uLid.yz)/uRes.y; float open=(1.-uLid.x)*.95; float e=abs(q.y+q.x*q.x*.16)-open; col*=smoothstep(.05,-.05,e); }
col+=(h12(gl_FragCoord.xy+fract(uT*.007)*97.)+h12(gl_FragCoord.yx*1.3+fract(uT*.009)*53.)-1.)/255.;
o=vec4(col,1.); }`;

class Gfx {
  constructor() {
    this.cv = document.getElementById('gl');
    this.ok = false; this.tex = {}; this.sizes = {}; this.draw = null;
    this.post = { grain: 0.05, vig: 0.5, ca: 0, glitch: 0, bright: 1, flash: 0, flashCol: [1, 1, 1], lid: 0 };
    this.max = 512; this.batch = null;
    this.lost = false;
  }

  init() {
    const gl = this.cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) return false;
    this.gl = gl;
    this.cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    this.cv.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); for (const [k, im] of Object.entries(this.images)) this.upload(k, im); this.resize(); });
    this.images = {};
    this.build();
    onLayout(() => this.resize());
    clock.frame = (t, dt) => this.render(t, dt);
    this.ok = true;
    return true;
  }

  build() {
    const gl = this.gl;
    const mk = (vs, fs) => {
      const p = gl.createProgram();
      for (const [ty, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      ['p', 'uv', 'c', 'k'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('link: ' + gl.getProgramInfoLog(p));
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    };
    this.P = { dot: mk(VS, DOT), spr: mk(VS, SPR), field: mk(FULL, FIELD), rings: mk(FULL, RINGS), post: mk(FULL, POST) };
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    this.data = new Float32Array(this.max * 6 * 12);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const st = 48;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, st, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, st, 32);
    this.empty = gl.createVertexArray();
    this.half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.fb = null; this.n = 0; this.batch = null;
  }

  resize() {
    if (!this.gl || this.lost) return;
    const gl = this.gl, k = Math.min(S.dpr, 2200 / Math.max(S.W, S.H));
    const w = Math.max(2, Math.round(S.W * k)), h = Math.max(2, Math.round(S.H * k));
    if (this.cv.width === w && this.cv.height === h && this.fb) return;
    this.cv.width = w; this.cv.height = h;
    if (this.fb) { gl.deleteFramebuffer(this.fb); gl.deleteTexture(this.fbt); }
    this.fbt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.fbt);
    const alloc = (half) => gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    alloc(this.half);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fbt, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.half = false; alloc(false); }
  }

  upload(name, img) {
    const gl = this.gl, t = this.tex[name] = gl.createTexture();
    this.images[name] = img;
    this.sizes[name] = { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // ---- バッチ ---------------------------------------------------------------

  begin(kind, key, add) {
    if (this.batch && this.batch.kind === kind && this.batch.key === key && this.batch.add === add && this.n < this.max - 1) return;
    this.flush(); this.batch = { kind, key, add };
  }
  quad(x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, c, k, e = c) {
    const d = this.data; let o = this.n * 72;
    const V = (x, y, u, v, c) => { d[o++] = x; d[o++] = y; d[o++] = u; d[o++] = v; d[o++] = c[0]; d[o++] = c[1]; d[o++] = c[2]; d[o++] = c[3]; d[o++] = k[0]; d[o++] = k[1]; d[o++] = k[2]; d[o++] = k[3]; };
    V(x0, y0, u0, v0, c); V(x1, y1, u1, v0, c); V(x2, y2, u1, v1, e); V(x0, y0, u0, v0, c); V(x2, y2, u1, v1, e); V(x3, y3, u0, v1, e);
    this.n++;
  }
  flush() {
    if (!this.n || !this.batch) { this.n = 0; return; }
    const gl = this.gl, b = this.batch, P = this.P[b.kind];
    gl.useProgram(P.p); gl.bindVertexArray(this.vao);
    gl.uniform2f(P.u.uRes, S.W, S.H);
    if (b.kind === 'spr') {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[b.key.split('|')[0]]);
      gl.uniform1i(P.u.uTex, 0); gl.uniform1f(P.u.uT, this.time);
      gl.uniform4fv(P.u.uA, this.args || [1, 0, 0, 0]);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, b.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.n * 72));
    gl.drawArrays(gl.TRIANGLES, 0, this.n * 6);
    this.n = 0;
  }

  // ---- 図形 -----------------------------------------------------------------

  // r は見た目の半径。hard=1 で縁のはっきりした円。add=false で地を隠す
  dot(x, y, r, col = [1, 1, 1], a = 1, { hard = 1, add = true } = {}) {
    if (a <= 0 || r <= 0) return;
    this.begin('dot', '', add);
    const R = hard > 0.5 ? r * 2 : r * 2.1;
    this.quad(x - R, y - R, x + R, y - R, x + R, y + R, x - R, y + R, -1, -1, 1, 1, [col[0], col[1], col[2], a], [hard, add ? 0 : 1, 0, 0]);
  }

  // 中心指定の画像。mode: 0 通常 / 1 影(tint 一色) / 2 白黒コントラスト(args) / 3 ゆらぎ(args[0])
  // fadeT は上端、fadeB・darkB は下端での不透明度と明るさ(足元を暗がりに溶かす)
  sprite(name, x, y, w, h, o = {}) {
    if (!this.tex[name] || (o.a ?? 1) <= 0) return;
    const { a = 1, rot = 0, tint = [1, 1, 1], bright = 1, blur = 0, mode = 0, args = null, uv = [0, 0, 1, 1], flip = false, add = false, skew = 0, fadeT = 1, fadeB = 1, darkB = 1 } = o;
    this.begin('spr', name + '|' + (args ? args.join(',') : ''), add); this.args = args;
    const c = Math.cos(rot), s = Math.sin(rot), hw = w / 2, hh = h / 2;
    const P = (dx, dy) => { const X = dx + skew * (hh - dy); return [x + X * c - dy * s, y + X * s + dy * c]; };
    const A = P(-hw, -hh), B = P(hw, -hh), C = P(hw, hh), D = P(-hw, hh);
    const [u0, v0, u1, v1] = flip ? [uv[2], uv[1], uv[0], uv[3]] : uv;
    this.quad(A[0], A[1], B[0], B[1], C[0], C[1], D[0], D[1], u0, v0, u1, v1, [tint[0], tint[1], tint[2], a * fadeT], [bright, blur, mode, 0], [tint[0] * darkB, tint[1] * darkB, tint[2] * darkB, a * fadeB]);
  }

  // 四隅を直接指定する帯(伸びる首など)
  strip(name, pts, o = {}) {
    const { a = 1, tint = [1, 1, 1], bright = 1, blur = 0, uv = [0, 0, 1, 1] } = o;
    this.begin('spr', name + '|', false); this.args = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const [l0, r0] = pts[i], [l1, r1] = pts[i + 1];
      const v0 = uv[1] + (uv[3] - uv[1]) * (i / (pts.length - 1)), v1 = uv[1] + (uv[3] - uv[1]) * ((i + 1) / (pts.length - 1));
      this.quad(l0[0], l0[1], r0[0], r0[1], r1[0], r1[1], l1[0], l1[1], uv[0], v0, uv[2], v1, [tint[0], tint[1], tint[2], a], [bright, blur, 0, 0]);
    }
  }

  full(kind, set) {
    this.flush(); const gl = this.gl, P = this.P[kind];
    gl.useProgram(P.p); gl.bindVertexArray(this.empty); gl.disable(gl.BLEND);
    if (P.u.uRes) gl.uniform2f(P.u.uRes, S.W, S.H);
    if (P.u.uT) gl.uniform1f(P.u.uT, this.time);
    set(gl, P.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  clear(r = 0, g = 0, b = 0) { this.flush(); const gl = this.gl; gl.clearColor(r, g, b, 1); gl.clear(gl.COLOR_BUFFER_BIT); }

  field({ base = [0.012, 0.012, 0.014], glow = [0.012, 0.012, 0.013], rad = 9, tex = 1, dust = 0 } = {}) {
    this.full('field', (gl, u) => {
      gl.uniform2f(u.uFix, S.fix.x, S.fix.y); gl.uniform1f(u.uPpd, S.ppd);
      gl.uniform3fv(u.uBase, base); gl.uniform3fv(u.uGlow, glow); gl.uniform4f(u.uP, rad, tex, dust, 0);
    });
  }

  rings(phase, { freq = 1.9, level = 0.42 } = {}) {
    this.full('rings', (gl, u) => { gl.uniform2f(u.uFix, S.fix.x, S.fix.y); gl.uniform1f(u.uPpd, S.ppd); gl.uniform4f(u.uP, phase, freq, level, 0); });
  }

  fixation(a = 1, r = 0.13, col = [1, 1, 1]) { this.dot(S.fix.x, S.fix.y, Math.max(2.2, r * S.ppd), col, a); }

  // ---- フレーム ---------------------------------------------------------------

  render(t, dt) {
    if (!this.ok || this.lost || !this.fb) return;
    const gl = this.gl; this.time = t;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, this.cv.width, this.cv.height);
    if (this.draw) this.draw(this, t, dt); else this.clear();
    this.flush();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const p = this.post;
    this.full('post', (g, u) => {
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.fbt); g.uniform1i(u.uTex, 0);
      g.uniform4f(u.uP, p.grain, p.vig, p.ca, 0); g.uniform4f(u.uQ, p.glitch, p.bright, p.flash, 0);
      g.uniform3fv(u.uFlash, p.flashCol); g.uniform4f(u.uLid, p.lid, S.fix.x, S.fix.y, 0);
    });
  }

  resetPost(o = {}) { Object.assign(this.post, { grain: 0.05, vig: 0.5, ca: 0, glitch: 0, bright: 1, flash: 0, flashCol: [1, 1, 1], lid: 0 }, o); }
}

export const gfx = new Gfx();

export function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image(); im.decoding = 'async';
    im.onload = () => res(im); im.onerror = () => rej(new Error('image ' + src)); im.src = src;
  });
}
