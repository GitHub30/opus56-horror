"""生成した写真を、ゲームで使う素材に加工する。

  python tools/images.py <作業フォルダ> assets/img

作業フォルダには、生成画像と、背景を抜いた RGBA(m/ 以下)が入っている想定。
"""
import json
import os
import sys

import cv2
import numpy as np

RNG = np.random.RandomState(11)


def rd(p, a=False):
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED if a else cv2.IMREAD_COLOR)
    assert im is not None, p
    return im.astype(np.float32)


def wr(p, im, q=84):
    cv2.imwrite(p, im.clip(0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
    print(os.path.basename(p), im.shape[1], im.shape[0], os.path.getsize(p) // 1024, "KB")


def up(im, k, sharp=0.35, noise=5):
    h, w = im.shape[:2]
    o = cv2.resize(im, (int(round(w * k)), int(round(h * k))), interpolation=cv2.INTER_CUBIC)
    c = o[..., :3]
    c = c + (c - cv2.GaussianBlur(c, (0, 0), k * 0.9)) * sharp + cv2.GaussianBlur(RNG.randn(*c.shape[:2], 1).astype(np.float32), (0, 0), 0.9)[..., None] * noise * 1.6
    return np.dstack([c, o[..., 3]]) if o.shape[2] == 4 else c


def ell(shape, c, ax, blur, ang=0):
    m = np.zeros(shape[:2], np.float32)
    cv2.ellipse(m, (int(c[0]), int(c[1])), (int(ax[0]), int(ax[1])), ang, 0, 360, 1, -1, cv2.LINE_AA)
    return cv2.GaussianBlur(m, (0, 0), blur)


def waxy(c, where):
    """肌の赤みを抜いて、蝋のような灰色にする"""
    hsv = cv2.cvtColor(c.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    skin = (((h < 21) | (h > 168)) & (s > 34) & (v > 30)).astype(np.float32) * where
    skin = cv2.GaussianBlur(cv2.dilate(skin, np.ones((5, 5))), (0, 0), 2.2)[..., None]
    g = c.mean(2, keepdims=True)
    t = (c * 0.2 + g * 0.8) * np.array([1.03, 1.0, 0.965], np.float32) * 1.08
    return c * (1 - skin) + t * skin


def calm(c):
    """拡大で出た布の色むらを、明るさはそのままに抑える"""
    lab = cv2.cvtColor((c.clip(0, 255) / 255).astype(np.float32), cv2.COLOR_BGR2LAB)
    small = cv2.resize(lab, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    for i in range(2):
        small = np.dstack([small[..., 0], cv2.bilateralFilter(np.dstack([small[..., 0] * 0.35, small[..., 1:]]), 21, 9, 11)[..., 1:]])
    big = cv2.resize(small, (lab.shape[1], lab.shape[0]), interpolation=cv2.INTER_LINEAR)
    lab[..., 1:] = big[..., 1:]
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255


def stretch(im, segs):
    """指定した帯だけを縦に伸ばす。首と脚が、少しだけ長い"""
    h = im.shape[0]
    src, dst, add = [0.0], [0.0], 0.0
    for y0, y1, k in segs:
        src += [y0, y1]
        dst += [y0 + add, y0 + add + (y1 - y0) * k]
        add += (y1 - y0) * (k - 1)
    src.append(float(h))
    dst.append(h + add)
    H = int(round(h + add))
    my = np.interp(np.arange(H), dst, src).astype(np.float32)
    mx = np.tile(np.arange(im.shape[1], dtype=np.float32), (H, 1))
    a = im[..., 3:] / 255
    pm = np.dstack([im[..., :3] * a, im[..., 3:]]).astype(np.float32)
    o = cv2.remap(pm, mx, np.tile(my[:, None], (1, im.shape[1])), cv2.INTER_CUBIC)
    oa = o[..., 3:].clip(0, 255)
    return np.dstack([(o[..., :3] / np.maximum(oa / 255, 1e-3)).clip(0, 255), oa]), lambda y: np.interp(y, src, dst)


def clean(c, a, px=2.0, dark=0.8):
    """切り抜きの縁に残った明るい背景を削り、輪郭を暗がりへ落とす"""
    n = int(round(px)) * 2 + 1
    a = cv2.GaussianBlur(cv2.erode(a.astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))), (0, 0), px * 0.45)
    i = np.clip((cv2.GaussianBlur(a, (0, 0), px * 2.2) - 0.5) / 0.46, 0, 1)[..., None]
    return c * (1 - dark * (1 - i)), a


def poly(shape, pts, blur):
    m = np.zeros(shape[:2], np.float32)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 1, cv2.LINE_AA)
    return cv2.GaussianBlur(m, (0, 0), blur)[..., None]


def nape(im):
    """うしろ姿の襟元。髪の下に、うなじと、ひと続きの丸襟を描く"""
    h, w = im.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    n = cv2.GaussianBlur(RNG.randn(h, w).astype(np.float32), (0, 0), 1.2)[..., None]
    side = np.clip(1 - ((xx - 405) / 150) ** 2, 0, 1) ** 0.6
    lit = (0.12 + 0.6 * np.clip((yy - 684) / 90, 0, 1)) * (0.35 + 0.65 * side)
    skin = np.array([150, 156, 163], np.float32) * lit[..., None] + n * 9
    m = poly(im.shape, [(150, 670), (640, 670), (640, 734), (612, 756), (510, 744), (405, 740), (300, 744), (196, 756), (150, 734)], 2)
    im = im * (1 - m) + skin * m
    hair = poly(im.shape, [(196, 620), (604, 620), (600, 660), (582, 688), (500, 702), (405, 706), (310, 702), (236, 690), (206, 664)], 2.5)
    im = im * (1 - hair) + np.array([19, 17, 18], np.float32) * hair
    c = poly(im.shape, [(150, 782), (196, 752), (300, 738), (405, 734), (510, 738), (612, 752), (662, 782), (640, 826), (560, 862), (405, 880), (250, 862), (172, 826)], 2)
    cloth = np.array([214, 215, 216], np.float32) * (0.8 + 0.2 * np.clip((yy - 734) / 60, 0, 1))[..., None] + n * 5
    im = im * (1 - c) + cloth * c
    e = np.zeros((h, w), np.float32)
    cv2.polylines(e, [np.array([(150, 782), (196, 752), (300, 738), (405, 734), (510, 738), (612, 752), (662, 782)], np.int32)], False, 1, 4, cv2.LINE_AA)
    cv2.line(e, (405, 736), (405, 878), 0.7, 3, cv2.LINE_AA)
    e = cv2.GaussianBlur(e, (0, 0), 1.6)[..., None]
    return im * (1 - 0.55 * e)


K = 2.6  # 全身像の拡大率
HX, HY, HS = 325, 93, 4.5  # 頭部を切り出した位置と倍率


def figure(src, head, mirror=False):
    """全身像。頭部は高解像度のものに差し替え、腕だけを長くする"""
    b = rd(f"{src}/m/comp_bust_213.png", True)
    b = b[80:960, 240:592]
    ox, oy = 240, 80
    B = up(b, K)
    a = B[..., 3] / 255
    a = np.clip((a - 0.12) / 0.8, 0, 1)
    c = B[..., :3]
    hd = rd(f"{src}/{head}.png")
    if mirror:
        hd = nape(hd)
    k = K / HS
    w, h = int(round(832 * k)), int(round(960 * k))
    hd = cv2.resize(hd, (w, h), interpolation=cv2.INTER_AREA)
    x, y = int(round((HX - ox) * K)), int(round((HY - oy) * K))
    m = np.zeros((h, w), np.float32)
    cv2.rectangle(m, (int(w * 0.05), int(h * 0.02)), (int(w * 0.95), int(h * 0.86)), 1, -1)
    m = cv2.GaussianBlur(m, (0, 0), w * 0.025)[..., None]
    roi = c[y : y + h, x : x + w]
    c[y : y + h, x : x + w] = roi * (1 - m) + hd[: roi.shape[0], : roi.shape[1]] * m[: roi.shape[0], : roi.shape[1]]
    yy = np.arange(c.shape[0], dtype=np.float32)[:, None]
    c = waxy(c, (yy > (246 - oy) * K).astype(np.float32) * np.ones_like(a))
    c = c * np.array([1.02, 1.0, 0.97], np.float32)
    # 腕: 袖口から先だけを 1.42 倍に伸ばす。膝に届くほど長い
    top = (438 - oy) * K
    out_c, out_a = c.copy(), a.copy()
    for x0, x1 in (((283 - ox) * K, (322 - ox) * K), ((508 - ox) * K, (552 - ox) * K)):
        x0, x1 = int(x0), int(x1)
        y1 = (615 - oy) * K
        arm = np.dstack([c, a])[int(top) : int(y1), x0:x1]
        hh = int((y1 - top) * 1.42)
        arm = cv2.resize(arm, (x1 - x0, hh), interpolation=cv2.INTER_CUBIC)
        # 肌の部分だけを重ねる(スモックは伸ばさない)
        blue = (arm[..., 0] - arm[..., 2] > 14).astype(np.float32)
        dark = (arm[..., :3].max(2) < 26).astype(np.float32)
        ma = arm[..., 3].clip(0, 1) * (1 - cv2.GaussianBlur(np.maximum(blue, dark), (0, 0), 1.6)).clip(0, 1)
        ma[: int(6 * K)] *= np.linspace(0, 1, int(6 * K))[:, None]
        r = out_c[int(top) : int(top) + hh, x0:x1]
        ra = out_a[int(top) : int(top) + hh, x0:x1]
        n = min(r.shape[0], hh)
        out_c[int(top) : int(top) + n, x0:x1] = r[:n] * (1 - ma[:n, :, None]) + arm[:n, :, :3] * ma[:n, :, None]
        out_a[int(top) : int(top) + n, x0:x1] = np.maximum(ra[:n], ma[:n])
    out_c, out_a = clean(calm(out_c), out_a, 3.0)
    im = np.dstack([out_c, out_a * 255])
    im, Y = stretch(im, [((247.5 - oy) * K, (260 - oy) * K, 2.1), ((712 - oy) * K, (792 - oy) * K, 1.26)])
    H, W = im.shape[:2]
    at = lambda y: float(Y((y - oy) * K)) / H
    meta = dict(w=W, h=H, top=at(101), foot=at(950), cx=(415 - ox) * K / W, chin=at(246.5), neck=at(255), collar=at(261), neckW=26 * K / W)
    if mirror:
        im = im[:, ::-1]
        meta["cx"] = 1 - meta["cx"]
    return im, meta


def negative(src, head):
    """残像のもと。暗い背景に浮かぶ顔を、明暗も色も反転する"""
    im = rd(f"{src}/{head}.png")
    al = rd(f"{src}/m/{head}.png", True)[..., 3] / 255
    im = waxy(im, np.pad(np.ones((960 - 610, 832), np.float32), ((610, 0), (0, 0))))
    im, al = clean(im, al, 4.0)
    im = im * al[..., None] + np.array([14, 13, 13], np.float32) * (1 - al[..., None])
    im = cv2.GaussianBlur(im, (0, 0), 1.6)
    im = ((im / 255 - 0.42) * 1.28 + 0.45) * 255
    # 目は大きく黒く(残像では、白く抜けずに穴として残る)
    for x, y in ((319, 398), (489, 404)):
        m = ell(im.shape, (x, y), (50, 42), 3.5)[..., None]
        im = im * (1 - m) + 4 * m
    im = 255 - im.clip(0, 255)
    v = np.linspace(0, 1, 960)[:, None, None]
    fade = np.clip((v - 0.9) / 0.1, 0, 1)
    bg = 255 - np.array([14, 13, 13], np.float32) * 1.0
    bgn = 255 - (((np.array([14, 13, 13], np.float32) / 255 - 0.42) * 1.28 + 0.45) * 255).clip(0, 255)
    x = np.arange(832, dtype=np.float32)[None, :, None]
    side = 1 - np.clip(np.minimum(x, 831 - x) / 110, 0, 1)
    fade = np.maximum(fade, side * side * (3 - 2 * side) * np.clip((v - 0.68) / 0.06, 0, 1))
    im = im * (1 - fade) + bgn * fade
    return im, [float(x) / 255 for x in bgn[::-1]], bg


def portraits(src, eyes, front, cols=5, rows=3, cw=400, ch=500):
    """証明写真 14 枚。目の位置と明るさをそろえ、うしろに一人、写り込ませる"""
    sheet = np.zeros((rows * ch, cols * cw, 3), np.float32)
    f, fm = front
    order = list(range(len(eyes)))
    for i in range(cols * rows):
        bgv = 172
        cell = np.full((ch, cw, 3), bgv, np.float32) * (1 - 0.12 * ((np.mgrid[0:ch, 0:cw][1] / cw - 0.5) ** 2 * 4 + (np.mgrid[0:ch, 0:cw][0] / ch - 0.45) ** 2 * 2))[..., None]
        # 付き添い。患者の肩ごしに、少しぼけて立っている
        side = 1 if i % 2 else -1
        solo = i >= len(order)
        fh = ch * (2.95 if solo else 2.75)
        k = fh / f.shape[0]
        fg = cv2.resize(f, (int(f.shape[1] * k), int(fh)), interpolation=cv2.INTER_AREA)
        if side < 0 and not solo:
            fg = fg[:, ::-1]
        gx = int(cw * (0.5 if solo else 0.5 + side * (0.245 + 0.03 * np.sin(i * 1.7))) - (fm["cx"] if side > 0 or solo else 1 - fm["cx"]) * fg.shape[1])
        gy = int(ch * (0.09 if solo else 0.045 + 0.02 * np.cos(i * 2.3)) - fm["top"] * fg.shape[0])
        can = np.zeros((ch, cw, 4), np.float32)
        x0, y0 = max(0, gx), max(0, gy)
        x1, y1 = min(cw, gx + fg.shape[1]), min(ch, gy + fg.shape[0])
        can[y0:y1, x0:x1] = fg[y0 - gy : y1 - gy, x0 - gx : x1 - gx]
        ga = can[..., 3:] / 255
        gc = can[..., :3].mean(2, keepdims=True) * (0.62 if solo else 0.4)
        s = 0.8 if solo else 4.2
        pm = cv2.GaussianBlur(np.dstack([gc * ga, ga]), (0, 0), s)
        ga = pm[..., 1:] * (1.0 if solo else 0.72)
        cell = cell * (1 - ga) + pm[..., :1] * (1.0 if solo else 0.72)
        if not solo:
            (lx, ly), (rx, ry) = eyes[order[i]]
            # 目の大きさをそろえると下や横が足りなくなる写真があるので、端を折り返して足しておく
            p = cv2.copyMakeBorder(rd(f"{src}/m/id{order[i]:02d}.png", True), 0, 90, 40, 40, cv2.BORDER_REFLECT_101)
            lx, rx = lx + 40, rx + 40
            ang = np.degrees(np.arctan2(ry - ly, rx - lx))
            sc = 0.27 * cw / np.hypot(rx - lx, ry - ly)
            M = cv2.getRotationMatrix2D(((lx + rx) / 2, (ly + ry) / 2), ang, sc)
            M[0, 2] += cw / 2 - (lx + rx) / 2
            M[1, 2] += ch * 0.42 - (ly + ry) / 2
            p[..., :3] *= p[..., 3:] / 255
            q = cv2.warpAffine(p, M, (cw, ch), flags=cv2.INTER_AREA if sc < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT)
            pa = q[..., 3:] / 255
            g = q[..., :3] @ np.array([0.11, 0.59, 0.3], np.float32)
            g = g[..., None]
            # 顔の明るさをそろえる(切り替えが点滅にならないように)
            face = ell((ch, cw), (cw / 2, ch * 0.5), (cw * 0.2, ch * 0.2), 4)[..., None] * pa
            mu = (g * face).sum() / max(1, face.sum())
            g = (g - mu * pa) * 1.12 + 150 * pa
            cell = cell * (1 - pa) + g.clip(0, 255)
        g = cell.mean(2)
        # 役所の複写機をくぐらせたような粗さ
        g = (g - 128) * 1.16 + 132 + cv2.GaussianBlur(RNG.randn(ch, cw).astype(np.float32), (0, 0), 0.7) * 11 + (RNG.rand(ch, 1) - 0.5) * 7
        c, r = i % cols, i // cols
        sheet[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw] = g[..., None] * np.array([0.955, 0.985, 1.0], np.float32)
    return sheet, dict(cols=cols, rows=rows, n=len(order), cw=cw, ch=ch, eye=0.42)


def main():
    src, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    cfg = json.load(open(f"{src}/coords.json"))
    mp = f"{out}/meta.json"
    meta = json.load(open(mp)) if os.path.exists(mp) else {}
    fr, meta["front"] = figure(src, cfg["head"])
    wr(f"{out}/front.webp", fr, 86)
    bk, meta["back"] = figure(src, cfg["backhead"], mirror=True)
    wr(f"{out}/back.webp", bk, 82)
    # 顔のアップ
    fc = rd(f"{src}/m/{cfg['face']}.png", True)
    h, w = fc.shape[:2]
    ramp = lambda n, k: np.clip(np.minimum(np.arange(n) / k[0], (n - 1 - np.arange(n)) / k[1]), 0, 1).astype(np.float32)
    ex, ey = ramp(w, (120, 120)), ramp(h, (60, 60))
    e = (ex * ex * (3 - 2 * ex))[None, :] * (ey * ey * (3 - 2 * ey))[:, None]
    fc[..., 3] *= e
    yy = np.arange(h, dtype=np.float32)[:, None]
    fc[..., :3] = waxy(fc[..., :3], np.clip((yy - h * 0.76) / (h * 0.05), 0, 1) * np.ones((h, w), np.float32))
    fc[..., :3] = (fc[..., :3] - 118) * 1.12 + 112
    wr(f"{out}/face.webp", fc, 88)
    L, R = cfg["face_eyes"]
    meta["face"] = dict(w=w, h=h, eyeL=[L[0] / w, L[1] / h], eyeR=[R[0] / w, R[1] / h])
    ng, bg, _ = negative(src, cfg["head"])
    wr(f"{out}/neg.webp", ng, 86)
    meta["neg"] = dict(w=832, h=960, eyeL=[319 / 832, 398 / 960], eyeR=[489 / 832, 404 / 960], bg=[round(x, 3) for x in bg])
    # 廊下
    hl = rd(f"{src}/{cfg['hall']}.png")
    hh, hw = hl.shape[:2]
    g = hl.mean(2, keepdims=True)
    vx, vy = cfg["hall_vp"]
    yy, xx = np.mgrid[0:hh, 0:hw].astype(np.float32)
    d = np.sqrt(((xx / hw - vx) * 1.46) ** 2 + (yy / hh - vy) ** 2)[..., None]
    dark = np.clip((d - 0.05) / 0.62, 0, 1) ** 0.85  # 奥ほど暗い
    hl = (hl * 0.55 + g * 0.45) * (0.1 + 0.95 * dark) * np.array([1.0, 0.99, 0.95], np.float32)
    wr(f"{out}/hall.webp", hl, 80)
    meta["hall"] = dict(w=hw, h=hh, vx=vx, vy=vy)
    for n in ("man", "woman"):
        if n not in cfg:
            continue
        im = rd(f"{src}/m/{cfg[n]['file']}.png", True)
        cx, t, c = cfg[n]["head"]  # 頭の中心 x、頭頂 y、あご y
        c3, al = clean(255 * (im[..., :3].clip(0, 255) / 255) ** 0.8, im[..., 3] / 255, 1.0)  # 暗い服も、暗い部屋で見えるように
        im = np.dstack([c3, al * 255])
        hh, ww = im.shape[:2]
        wr(f"{out}/{n}.webp", im, 82)
        meta[n] = dict(w=ww, h=hh, headX=cx / ww, headY=(t + c) / 2 / hh, headH=(c - t) / hh)
    if cfg.get("ids"):
        sh, meta["ids"] = portraits(src, cfg["ids"], (fr, meta["front"]))
        wr(f"{out}/ids.webp", sh, 80)
    with open(mp, "w") as fp:
        json.dump(meta, fp, separators=(",", ":"))


if __name__ == "__main__":
    main()
