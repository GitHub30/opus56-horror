"""合成した生音声を、ゲームで使う三種類の声に加工して 1 本の MP3 スプライトにまとめる。

  検査機の声   … 声の高さを下げて抑揚を平らにし、小さなスピーカーの帯域に通す
  ささやき     … 声帯の振動を取り除き、息だけで話させる(WORLD の非周期成分を 1 にする)
  歌・数え声   … 音素の時刻合わせを使い、譜面の音価と音高に当てはめる

使い方: voice_build.py <raw_dir> <aligned_dir> <out_dir>
"""
import json
import os
import subprocess
import sys
import warnings
from multiprocessing import Pool

warnings.filterwarnings("ignore")
import numpy as np
import pyworld as pw
import soundfile as sf
from scipy.signal import butter, lfilter, sosfilt

SR = 44100
FP = 5.0  # WORLD のフレーム周期 ms
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voice_lines  # noqa: E402


def world(a, floor=90, ceil=800):
    f0, t = pw.harvest(a, SR, f0_floor=floor, f0_ceil=ceil, frame_period=FP)
    f0 = pw.stonemask(a, f0, t, SR)
    return f0, t, pw.cheaptrick(a, f0, t, SR), pw.d4c(a, f0, t, SR)


def formant(sp, r):
    n = sp.shape[1]
    idx = np.clip(np.arange(n) / r, 0, n - 1)
    lo = np.floor(idx).astype(int)
    hi = np.minimum(lo + 1, n - 1)
    w = idx - lo
    ls = np.log(np.maximum(sp, 1e-16))
    return np.ascontiguousarray(np.exp(ls[:, lo] * (1 - w) + ls[:, hi] * w))


def freqs(sp):
    return np.linspace(0, SR / 2, sp.shape[1])


def sos(a, kind, f, order=2):
    return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output="sos"), a)


def peak_eq(a, f, q, db):
    A = 10 ** (db / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / (2 * q)
    b = np.array([1 + al * A, -2 * np.cos(w), 1 - al * A])
    c = np.array([1 + al / A, -2 * np.cos(w), 1 - al / A])
    return lfilter(b / c[0], c / c[0], a)


def trim(a, pad=0.03, thr=0.004):
    e = np.convolve(np.abs(a), np.ones(441) / 441, "same")
    i = np.where(e > thr * max(1e-9, np.abs(a).max()) * 4)[0]
    if len(i) == 0:
        return a
    p = int(pad * SR)
    s, z = max(0, i[0] - p), min(len(a), i[-1] + p * 3)
    a = a[s:z].copy()
    k = int(0.008 * SR)
    a[:k] *= np.linspace(0, 1, k)
    a[-k * 3:] *= np.linspace(1, 0, k * 3)
    return a


def level(a, db):
    e = np.sqrt(np.convolve(a * a, np.ones(2205) / 2205, "same"))
    act = e[e > e.max() * 0.12]
    g = 10 ** (db / 20) / max(1e-9, np.sqrt((act ** 2).mean()))
    a = a * g
    m = np.abs(a).max()
    return a * min(1, 0.89 / m) if m > 0 else a


def machine(a):
    f0, t, sp, ap = world(a)
    v = f0 > 0
    med = np.exp(np.median(np.log(f0[v])))
    f = np.where(v, np.exp(np.log(216) + 0.6 * (np.log(np.maximum(f0, 1)) - np.log(med))), 0)
    y = pw.synthesize(f, formant(sp, 0.985), ap, SR, FP)
    # 子音は分析合成でにじむので、無声の区間だけ元の波形を使う(「つ」が「す」に聞こえるのを防ぐ)
    n = min(len(y), len(a))
    uv = np.interp(np.arange(n) / SR, t, np.convolve(np.where(v, 0.0, 1.0), [0.25, 0.5, 0.25], "same"))
    y = y[:n] * np.sqrt(1 - uv) + a[:n] * np.sqrt(uv) * 1.15
    y = sos(y, "highpass", 150)
    y = sos(y, "lowpass", 8600)
    y = peak_eq(y, 1900, 0.9, 2.5)
    y = peak_eq(y, 4200, 0.8, 2.5)
    y = peak_eq(y, 320, 1.1, -2.0)
    y = y / np.abs(y).max()
    y = np.tanh(y * 1.5) / np.tanh(1.5)
    return level(trim(y), -20)


def whisper(a, voiced=0.0, shift=1.13):
    f0, t, sp, ap = world(a)
    fr = freqs(sp)
    s = formant(sp, shift)
    # 声帯音が無いぶん低域が痩せ、息の成分が前に出る
    db = np.interp(fr, [0, 250, 700, 1800, 3500, 7000, 12000, 22050], [-22, -15, -5, 2, 7, 6, 0, -8])
    s2 = np.ascontiguousarray(s * 10 ** (db / 10))
    y = pw.synthesize(np.zeros_like(f0), s2, np.ascontiguousarray(np.ones_like(ap)), SR, FP)
    y = sos(y, "highpass", 180)
    y = y / (np.abs(y).max() + 1e-9)
    if voiced:
        z = pw.synthesize(f0 * 1.04, s, np.ascontiguousarray(np.clip(ap * 1.6 + 0.12, 0, 1)), SR, FP)
        z = z / (np.abs(z).max() + 1e-9)
        n = min(len(y), len(z))
        y = y[:n] + z[:n] * voiced
    return level(trim(y), -21)


# ---- 譜面に当てはめる ------------------------------------------------------

VOWEL = set("aiueoAIUEO") | {"N", "q"}


def morae(seq):
    """[(phone,start,end)] を [子音区間, 母音区間, 音素] の並びにまとめる。無音トークンは直前の音の余韻として扱う。"""
    ph = []
    for p, s, e in seq:
        if p == "_":
            if ph:
                ph[-1][3] = e
            continue
        if p in ".,!?…":
            continue
        ph.append([p, s, e, e])
    out, cons = [], None
    for p, s, e, x in ph:
        if p in VOWEL:
            out.append((cons, (s, e, x), p))
            cons = None
        else:
            cons = (s, x) if cons is None else (cons[0], x)
    return out


def sing(a, seq, notes, detune=0.0, shift=1.15, jitter=0.0, octave=0, seed=0, breathy=0.0, lead=0.25, vib=9.0):
    """notes: [(midi, start秒, end秒)] を mora と 1:1 に対応させる。
    音を伸ばすときは、母音の中でいちばん安定した瞬間(パワー最大の付近)に留まり、わずかに揺らす。"""
    ms = morae(seq)
    assert len(ms) == len(notes), (len(ms), len(notes), [m[2] for m in ms])
    f0, t, sp, ap = world(a, 90, 900)
    pw_fr = np.convolve(np.log(sp[:, 5:200].sum(1) + 1e-12), np.ones(5) / 5, "same")
    r = np.random.RandomState(seed)
    total = notes[-1][2] + lead + 0.6
    nf = int(total * 1000 / FP)
    src = np.full(nf, -1.0)
    tgt_f = np.zeros(nf)
    amp = np.zeros(nf)
    hold = np.zeros(nf)
    on = [n[1] + lead + jitter * r.uniform(0.3, 1.0) for n in notes]
    for i, ((c, v, p), (m, s, e)) in enumerate(zip(ms, notes)):
        T0 = on[i]
        T1 = e + lead + (on[i] - notes[i][1] - lead)
        if i + 1 < len(notes) and notes[i + 1][1] <= e + 1e-6:
            nc = ms[i + 1][0]
            T1 = on[i + 1] - (min(0.11, nc[1] - nc[0]) if nc else 0)
        cd = min(0.11, c[1] - c[0]) if c else 0
        k0, k1 = int((v[0] + 0.012) * 1000 / FP), max(int((v[0] + 0.012) * 1000 / FP) + 2, int((v[1] + 0.012) * 1000 / FP))
        mid = (k0 + int(np.argmax(pw_fr[k0:k1]))) * FP / 1000
        head, tail = mid - v[0], min(0.075, v[2] - mid)
        L = max(T1 - T0, 1e-3)
        for k in range(int((T0 - cd) * 1000 / FP), int(T1 * 1000 / FP)):
            if not 0 <= k < nf:
                continue
            tt = k * FP / 1000
            if tt < T0 and c:
                src[k] = c[1] - (T0 - tt) / max(cd, 1e-3) * (c[1] - c[0])
                amp[k] = 1
            else:
                u = tt - T0
                if L < head + tail:
                    src[k] = v[0] + u / L * (v[2] - v[0]) * 0.92
                elif u < head:
                    src[k] = v[0] + u
                elif T1 - tt < tail:
                    src[k] = mid + tail - (T1 - tt)
                else:
                    src[k] = mid + 0.005 * np.sin(2 * np.pi * 0.8 * u + i)
                    hold[k] = min(1, (u - head) / 0.15)
                amp[k] = min(1, u / 0.02 + 0.5) * min(1, (T1 - tt) / 0.05 + 0.3) * (1 - 0.16 * min(1, u / L))
            tgt_f[k] = 440 * 2 ** ((m - 69) / 12 + octave)
    # 音の移りをなめらかに
    lf = np.log(np.where(tgt_f > 0, tgt_f, np.nan))
    idx = np.arange(nf)
    ok = ~np.isnan(lf)
    lf = np.interp(idx, idx[ok], lf[ok])
    ker = np.hanning(13)
    lf = np.convolve(np.pad(lf, 6, "edge"), ker / ker.sum(), "valid")
    knots = np.arange(0, nf + 60, 60)
    drift = np.interp(idx, knots, r.randn(len(knots)) * 9) + vib * np.sin(2 * np.pi * (5.0 + 0.5 * r.rand()) * idx * FP / 1000 + r.rand() * 6) * hold
    drift = drift + np.convolve(r.randn(nf), np.ones(4) / 4, "same") * 5
    f = np.exp(lf) * 2 ** ((detune + drift) / 1200)
    sf_i = np.clip(src * 1000 / FP, 0, len(f0) - 1.001)
    lo = np.floor(sf_i).astype(int)
    w = (sf_i - lo)[:, None]
    lsp = np.log(np.maximum(sp, 1e-16))
    S = np.exp(lsp[lo] * (1 - w) + lsp[lo + 1] * w)
    A = ap[lo] * (1 - w) + ap[lo + 1] * w
    vo = np.array([f0[l] > 0 or f0[min(l + 1, len(f0) - 1)] > 0 for l in lo])
    voiced = vo & (src >= 0)
    S = formant(S, shift)
    S[src < 0] = 1e-14
    S = S * ((amp ** 2)[:, None] + 1e-9)
    A = np.clip(A + breathy, 0, 1)
    return pw.synthesize(np.where(voiced, f, 0), np.ascontiguousarray(S), np.ascontiguousarray(A), SR, FP)


KAGOME = [  # (音高, 拍) A4=69 B4=71 G4=67 E4=64 休符=None
    [(69, 1), (69, .5), (71, .5), (69, .5), (69, .5), (69, .5), (None, .5)],
    [(69, .5), (69, .25), (69, .25), (69, .5), (67, .25), (67, .25), (69, .5), (69, .25), (67, .25), (64, .5), (None, .5)],
    [(69, .5), (67, .5), (69, .5), (67, .5), (69, .5), (69, .25), (67, .25), (64, .5), (None, .5)],
    [(69, .5), (69, .5), (69, .5), (71, .5), (69, .5), (69, .5), (69, .5), (None, .5)],
    [(69, .5), (67, .25), (67, .25), (69, .5), (67, .25), (67, .25), (69, .5), (69, .25), (67, .25), (64, .5), (None, .5)],
    [(69, .25), (69, .25), (69, .25), (69, .25), (69, .25), (69, .25), (71, .25), (71, .25), (69, .75), (67, .25), (69, .5), (None, .5)],
]
KAGOME_TEXT = ["かごめかごめ", "かごのなかのとりいは", "いついつでやある", "よあけのばんに", "つるとかめとすべった", "うしろのしょうめんだあれ"]


def kagome_notes(bpm=58):
    beat = 60 / bpm
    t, out = 0.0, []
    for i, phr in enumerate(KAGOME):
        k = 1.0 if i < 5 else 1.35  # 最後の一節だけ、遅くなる
        row = []
        for m, b in phr:
            d = b * beat * k
            if m is not None:
                row.append((m, t, t + d))
            t += d
        out.append(row)
    return out, t


DARUMA = {
    "daru_a": [0.27] * 10,
    "daru_b": [0.44] * 10,
    "daru_c": [0.15] * 10,
    "daru_d": [0.38] * 5 + [0.95] + [0.12] * 4,
    "daru_e": [0.2] * 6 + [0.34, 0.42, 0.55, 0.3],
    "daru_f": [0.33, 0.31, 0.3, 0.28, 0.26, 0.62, 0.17, 0.16, 0.15, 0.2],
}
DARUMA_P = [0, 2, 2, 2, 2, 0, 2, 0, 0, -1]


def load_aligned(d, name):
    a, sr = sf.read(f"{d}/{name}.wav")
    assert sr == SR
    return a.astype(np.float64), json.load(open(f"{d}/{name}.json"))


def mp3(path, a, kbps, channels):
    sf.write(path + ".wav", a, SR, subtype="PCM_16")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path + ".wav", "-ac", str(channels), "-ar", str(SR), "-c:a", "libmp3lame", "-b:a", f"{kbps}k", path], check=True)
    os.remove(path + ".wav")


def one(raw, l):
    a, _ = sf.read(f"{raw}/{l['id']}.wav")
    a = a.astype(np.float64)
    if l["role"] == "w":
        loud = l["id"] in ("w_saw3", "w_seen", "w_caught", "w_finally", "w_again")
        return whisper(a, voiced=0.32 if loud else 0.1)
    return machine(a)


def sing_job(ali, i, rel, kw):
    a, seq = load_aligned(ali, f"kagome{i}")
    return sing(a, seq, rel, **kw)


def main():
    raw, ali, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    lines = [l for l in voice_lines.all_lines() if l["id"] != "w_daru" and os.path.exists(f"{raw}/{l['id']}.wav")]
    with Pool(os.cpu_count()) as pool:
        done = pool.starmap(one, [(raw, l) for l in lines], chunksize=4)
    clips = [(l["id"], l["text"], y, {}) for l, y in zip(lines, done)]
    if os.path.exists(f"{ali}/daruma.wav"):
        a, seq = load_aligned(ali, "daruma")
        for name, ds in DARUMA.items():
            t, notes = 0.0, []
            for d, p in zip(ds, DARUMA_P):
                notes.append((63 + p, t, t + d))
                t += d
            v = sing(a, seq, notes, shift=1.13, seed=3, breathy=0.12, lead=0.12)
            b = sing(a, seq, notes, detune=-14, shift=1.2, jitter=0.02, seed=5, breathy=1.0, lead=0.12)
            n = min(len(v), len(b))
            y = v[:n] / np.abs(v).max() * 0.62 + sos(b[:n], "highpass", 300) / np.abs(b).max() * 0.5
            y = level(y, -20)
            clips.append((name, "だるまさんが　ころんだ", y, dict(turn=round(notes[-1][1] + 0.12 + 0.05, 3), ons=[round(n[1] + 0.12, 3) for n in notes])))
    gap = np.zeros(int(0.3 * SR))
    pos, parts, meta = 0.0, [gap], {}
    pos = len(gap)
    for name, text, y, ex in clips:
        meta[name] = dict(t=round(pos / SR, 4), d=round(len(y) / SR, 4), s=text, **ex)
        parts += [y, gap]
        pos += len(y) + len(gap)
    mp3(f"{out}/voice.mp3", np.concatenate(parts), 56, 1)
    if os.path.exists(f"{ali}/kagome0.wav"):
        rows, total = kagome_notes()
        n = int((total + 1.6) * SR)
        L, R, low = np.zeros(n), np.zeros(n), np.zeros(n)
        kids = [(0, 1.14, 0.0, 0.0, 1), (9, 1.2, 0.03, -0.6, .75), (-12, 1.1, 0.04, 0.6, .75), (15, 1.25, 0.055, -0.9, .5), (-6, 1.17, 0.05, 0.9, .55)]
        jobs = []
        for i, notes in enumerate(rows):
            t0 = notes[0][1]
            rel = [(m, s - t0, e - t0) for m, s, e in notes]
            for j, (det, sh, ji, pan, g) in enumerate(kids):
                jobs.append((ali, i, rel, dict(detune=det, shift=sh, jitter=ji, seed=10 * i + j, breathy=0.06, lead=0.25)))
            jobs.append((ali, i, rel, dict(detune=-8, shift=0.84, jitter=0.02, octave=-1, seed=99 + i, breathy=0.1, lead=0.25)))
        with Pool(os.cpu_count()) as pool:
            sung = pool.starmap(sing_job, jobs, chunksize=1)
        for (_, i, rel, kw), y in zip(jobs, sung):
            o = int((rows[i][0][1] + 0.05) * SR)
            m = min(len(y), n - o)
            if kw.get("octave"):
                low[o:o + m] += y[:m] * (0.35 + 0.13 * i)
                continue
            _, _, _, pan, g = kids[kw["seed"] - 10 * i]
            gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
            L[o:o + m] += y[:m] * g * gl
            R[o:o + m] += y[:m] * g * gr
        st = np.stack([L, R], 1)
        st = np.stack([sos(sos(st[:, c], "highpass", 220), "lowpass", 5200) for c in (0, 1)], 1)
        st *= 0.6 / np.abs(st).max()
        low = sos(low, "lowpass", 3800)
        low *= 0.7 / np.abs(low).max()
        mp3(f"{out}/kagome.mp3", st, 96, 2)
        mp3(f"{out}/kagome_low.mp3", low, 56, 1)
        beat = 60 / 58
        meta["_kagome"] = dict(d=round(n / SR, 3), start=0.3, beat=round(beat, 4), phrases=[round(r[0][1] + 0.3, 3) for r in rows], end=round(total + 0.3, 3), last=[round(rows[5][-3][1] + 0.3, 3), round(rows[5][-1][2] + 0.3, 3)])
    json.dump(meta, open(f"{out}/voice.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print("clips", len(clips), "sec %.1f" % (pos / SR))


if __name__ == "__main__":
    main()
