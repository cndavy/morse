# 方案 C：点=向右(同行)、划=向下(同列)；步长按层递减，避免 .- 与 -. 撞点
from PIL import Image, ImageDraw, ImageFont

BG = (28, 31, 36)
LINE = (58, 63, 70)
PATH = (255, 192, 32)
LAMP = (255, 213, 74)
LAMP_EDGE = (255, 235, 153)
DIM = (110, 85, 24)
NODE = (42, 46, 53)
NODE_EDGE = (74, 80, 88)
TXT = (156, 163, 175)
TXT_ON = (214, 180, 90)

LETTERS = {
    ".": "E", "-": "T", "..": "I", ".-": "A", "-.": "N", "--": "M",
    "...": "S", "..-": "U", ".-.": "R", ".--": "W", "-..": "D", "-.-": "K",
    "--.": "G", "---": "O",
    "....": "H", "...-": "V", "..-.": "F", "..--": "Ü", ".-..": "L", ".-.-": "Ä",
    ".--.": "P", ".---": "J", "-...": "B", "-..-": "X", "-.-.": "C", "-.--": "Y",
    "--..": "Z", "--.-": "Q", "---.": "Ö", "----": "CH",
}


def code_of(level, idx):
    return "".join("." if ((idx >> b) & 1) == 0 else "-" for b in range(level - 1, -1, -1))


def font(sz):
    for p in (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def place(level, idx, a1, b1, ratio):
    """返回节点坐标：水平步长按层递减(0.55)，竖直步长恒定 b1"""
    code = code_of(level, idx)
    x = y = 0.0
    for k, sym in enumerate(code):
        L = k + 1
        if sym == ".":
            x += a1 * ratio ** (L - 1)
        else:
            y += b1 * 1.0
    return x, y


def check(a1, b1, ratio):
    pts = {}
    for L in range(0, 5):
        for i in range(1 << L):
            c = "" if L == 0 else code_of(L, i)
            pts[(L, i)] = place(L, i, a1, b1, ratio)
    worst = 1e9
    keys = list(pts.keys())
    for m in range(len(keys)):
        for n in range(m + 1, len(keys)):
            (L1, i1), (L2, i2) = keys[m], keys[n]
            x1, y1 = pts[(L1, i1)]
            x2, y2 = pts[(L2, i2)]
            # 父子相邻不算重叠
            if (L1 + 1 == L2 and i2 == i1 * 2) or (L2 + 1 == L1 and i1 == i2 * 2):
                continue
            if abs(L1 - L2) > 0 and abs(L1 - L2) != 1:
                pass
            d = ((x1 - x2) ** 2 + (y1 - y2) ** 2) ** 0.5
            worst = min(worst, d)
    mx = max(p[0] for p in pts.values())
    my = max(p[1] for p in pts.values())
    return worst, mx, my


def render(active, a1, b1, ratio, W, H, S=3):
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)
    x0, y0 = 14, 34

    def sx(v):
        return v * S

    nodes = []
    for L in range(0, 5):
        for i in range(1 << L):
            code = "" if L == 0 else code_of(L, i)
            x, y = place(L, i, a1, b1, ratio)
            nodes.append((L, code, x, y, LETTERS.get(code, "")))

    # 同一排里按 x 排序，算出到下一个灯的距离，决定字母放上方还是右侧
    byrow = {}
    for n in nodes:
        byrow.setdefault(round(n[3], 1), []).append(n)
    roomy = {}
    for yv, lst in byrow.items():
        lst.sort(key=lambda t: t[2])
        for k, n in enumerate(lst):
            gap = (lst[k + 1][2] - n[2]) if k + 1 < len(lst) else 999
            roomy[(n[0], n[1])] = gap >= 26

    # 布线：点=纯横线，划=纯竖线
    for L in range(1, 5):
        for i in range(1 << L):
            code = code_of(L, i)
            xp, yp = place(L - 1, i >> 1, a1, b1, ratio)
            xc, yc = place(L, i, a1, b1, ratio)
            on = len(active) >= len(code) and active.startswith(code)
            col = PATH if on else LINE
            lw = max(1, round((2 if on else 1.2) * S))
            d.line([(sx(x0 + xp), sx(y0 + yp)), (sx(x0 + xc), sx(y0 + yc))], fill=col, width=lw)

    for L in range(0, 5):
        for i in range(1 << L):
            code = "" if L == 0 else code_of(L, i)
            ch = LETTERS.get(code, "")
            x, y = place(L, i, a1, b1, ratio)
            cx, cy = sx(x0 + x), sx(y0 + y)
            isact = len(code) > 0 and code == active
            onpath = len(code) > 0 and len(active) > len(code) and active.startswith(code)
            r = 9 if L == 0 else (8 if L == 1 else (7 if L == 2 else (6 if L == 3 else 5)))
            fill = LAMP if isact else (DIM if onpath else NODE)
            edge = LAMP_EDGE if isact else (PATH if onpath else NODE_EDGE)
            last = code[-1:] or "."
            box = [cx - r * S, cy - r * S, cx + r * S, cy + r * S]
            if last == "." or L == 0:
                d.ellipse(box, fill=fill, outline=edge, width=max(1, S))
            else:
                d.rectangle(box, fill=fill, outline=edge, width=max(1, S))
            if L == 0:
                rr = (r + 3) * S
                d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=edge, width=max(1, S))
            if ch:
                if roomy.get((L, code), True):
                    d.text((cx + (r + 3) * S, cy - 5 * S), ch, font=font((8 if L >= 4 else 11) * S),
                           fill=LAMP if isact else (TXT_ON if onpath else TXT))
                else:
                    fnt = font((9 if L < 4 else 8) * S)
                    tw = d.textlength(ch, font=fnt)
                    d.text((cx - tw / 2, cy - (r + 11) * S), ch, font=fnt,
                           fill=LAMP if isact else (TXT_ON if onpath else TXT))

    d.text((sx(8), sx(6)), f"已走 {len(active)} 步" if active else "待发报",
           font=font(10 * S), fill=(107, 114, 128))
    return img


for (a1, b1, ratio) in ((150, 46, 0.5), (140, 44.5, 0.5)):
    worst, mx, my = check(a1, b1, ratio)
    print(f"a1={a1} b1={b1} ratio={ratio}: 最近节点间距={worst:.1f} 最大x={mx:.1f} 最大y={my:.1f}")

a1, b1, ratio = 150, 46, 0.5
W, H = 328, 216
out = Image.new("RGB", (W * 3 * 3 + 40, H * 3), (12, 14, 18))
for k, act in enumerate(["", "....", ".---"]):
    out.paste(render(act, a1, b1, ratio, W, H), (k * (W * 3 + 20), 0))
out.save(r"D:\git\morse\tools\tree_mock3.png")
print("saved", out.size)


