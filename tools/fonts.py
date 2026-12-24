"""画面に出る文字だけを抜き出して、書体を軽い woff2 にする。
使い方: fonts.py <TTF のあるフォルダ> <出力先>   (f1: Shippori Mincho, f2/f3: BIZ UDPGothic, f4: DotGothic16, f5: Klee One)
"""
import glob
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def used():
    s = set()
    for p in [ROOT + "/index.html", *glob.glob(ROOT + "/js/**/*.js", recursive=True), ROOT + "/assets/voice/voice.json"]:
        s |= set(open(p, encoding="utf-8").read())
    return {c for c in s if ord(c) >= 0x20}


ASCII = {chr(c) for c in range(0x20, 0x7F)}
KANA = {chr(c) for c in range(0x3041, 0x3097)} | {chr(c) for c in range(0x30A1, 0x30FF)} | set("、。・「」『』…―ー〜()!?:/%&々〆ヶ　−×→←↑↓■□●○◎▲△")
FULL = {chr(c) for c in range(0xFF01, 0xFF5F)}


def jis1():
    out = set()
    for hi in range(0xB0, 0xD0):
        for lo in range(0xA1, 0xFF):
            try:
                out.add(bytes([hi, lo]).decode("euc_jp"))
            except UnicodeDecodeError:
                pass
    return out


def main():
    src, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    u = used() | ASCII | KANA
    # 氏名は利用者が入力するので、印字用の書体だけは第一水準漢字まで持たせる
    for f, name, chars in [("f1", "mincho", u), ("f2", "ui", u | FULL), ("f3", "ui-bold", u), ("f4", "dot", u | FULL | jis1() | set("髙﨑彅渚凛翔颯瑛瑠琉璃莉蓮萌葵聖惺絢綺澪栞杏桜櫻")), ("f5", "kid", u)]:
        o = subset.Options()
        o.flavor = "woff2"
        o.layout_features = ["palt", "kern", "vert"] if name.startswith("ui") else ["kern"]
        o.name_IDs = [0, 1, 2, 4, 13, 14]
        o.hinting = False
        o.notdef_outline = True
        font = TTFont(f"{src}/{f}.ttf")
        s = subset.Subsetter(o)
        s.populate(unicodes=[ord(c) for c in chars])
        s.subset(font)
        font.flavor = "woff2"
        p = f"{out}/{name}.woff2"
        font.save(p)
        print(name, len(font.getGlyphOrder()), os.path.getsize(p) // 1024, "KB")


if __name__ == "__main__":
    main()
