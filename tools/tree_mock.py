# 与 Index.ets 的 drawTree() 同一套坐标，先在电脑上把形状画出来给你确认
from PIL import Image, ImageDraw, ImageFont

W, H = 328, 268          # 与真机 Canvas 同尺寸(vp)
S = 3                    # 放大倍数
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
    ".": "E", "-": "T", "..": "I", ".-": "A", "..": "I", "-.": "N", "--": "M",
    "...": "S", "..-": "U", ".-.": "R", ".--": "W", "-..": "D", "-.-": "K",
    "-..": "D", "--.": "G", "---": "O",
    "....": "H", "...-": "V", "..-.": "F", "..--": "Ü", ".-..": "L", ".-.-": "Ä",
    ".--.": "P", ".---": "J", "-...": "B", "-..-": "X", "-.-.": "C", "-.--": "Y",
    "--..": "Z", "--.-": "Q", "---.": "Ö", "----": "CH",
}
DIGITS = [("-----", "0"), (".----", "1"), ("..---", "2"), ("...--", "3"), ("....-", "4"),
          (".....", "5"), ("-....", "6"), ("-....", "6"), ("--...", "7"), ("---..", "8"), ("----.", "9")]
DIGITS = [("-----", "0"), (".----", "1"), ("..---", "2"), ("...--", "3"), ("....-", "4"),
          (".....", "5"), ("-....", "6"), ("--...", "7"), ("---..", "8"), ("----.", "9")]


def code_of(level, idx):
    return "".join("." if ((idx >> b) & 1) == 0 else "-" for b in range(level - 1, -1, -1))


def font(sz):
    for p in (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def render(active):
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)

    LV, rowH, y0, x0 = 4, 26, 30, 10
    x1 = W - 24

    def ny(L, i):
        # 第 4 层折成两排：左子树一排、右子树一排，给字母腾出横向空间
        if L <= 3:
            return y0 + L * rowH
        return y0 + 4 * rowH + (0 if i < 8 else rowH)

    def sx(v):
        return v * S

    # 布线：竖—横—竖
    for L in range(1, LV + 1):
        n, np_ = 1 << L, 1 << (L - 1)
        yp_base = y0 + (L - 1) * rowH
        for i in range(n):
            code = code_of(L, i)
            xc = x0 + (i + 0.5) * (x1 - x0) / n
            xp = x0 + ((i >> 1) + 0.5) * (x1 - x0) / np_
            yc = ny(L, i)
            yp = ny(L - 1, i >> 1)
            ym = (yp + yc) / 2
            on = len(active) >= len(code) and active.startswith(code)
            col = PATH if on else LINE
            lw = max(1, round((2 if on else 1.2) * S))
            d.line([(sx(xp), sx(yp)), (sx(xp), sx(ym))], fill=col, width=lw)
            d.line([(sx(xp), sx(ym)), (sx(xc), sx(ym))], fill=col, width=lw)
            d.line([(sx(xc), sx(ym)), (sx(xc), sx(yc))], fill=col, width=lw)

    # 节点
    for L in range(0, LV + 1):
        n = 1 << L
        for i in range(n):
            code = "" if L == 0 else code_of(L, i)
            ch = LETTERS.get(code, "")
            xc = x0 + (i + 0.5) * (x1 - x0) / n
            yc = ny(L, i)
            isact = len(code) > 0 and code == active
            onpath = len(code) > 0 and len(active) > len(code) and active.startswith(code)
            r = 9 if L == 0 else (8 if L == 1 else (7 if L == 2 else (6 if L == 3 else 5.5)))
            fill = LAMP if isact else (DIM if onpath else NODE)
            edge = LAMP_EDGE if isact else (PATH if onpath else NODE_EDGE)
            last = code[-1:] or "."
            box = [sx(xc - r), sx(yc - r), sx(xc + r), sx(yc + r)]
            if last == "." or L == 0:
                d.ellipse(box, fill=fill, outline=edge, width=max(1, 2 * S // 2))
            else:
                d.rectangle(box, fill=fill, outline=edge, width=max(1, 2 * S // 2))
            if L == 0:
                rr = r + 3
                d.ellipse([sx(xc - rr), sx(yc - rr), sx(xc + rr), sx(yc + rr)], outline=edge, width=max(1, 2 * S // 2))
            if ch:
                d.text((sx(xc + r + 3), sx(yc - 5)), ch, font=font((10 if L >= 4 else 11) * S),
                       fill=LAMP if isact else (TXT_ON if onpath else TXT))

    # 数字块
    dTop = y0 + LV * rowH + rowH + 54
    d.text((sx(8), sx(dTop - 22)), "数字（5 码元）", font=font(10 * S), fill=(107, 114, 128))
    for k, (code, ch) in enumerate(DIGITS):
        row, col = (0, k) if k < 5 else (1, k - 5)
        xc = x0 + (col + 0.5) * (x1 - x0) / 5 + 10
        yc = dTop + row * 30
        isact = code == active
        last = code[-1]
        r = 6
        box = [sx(xc - r), sx(yc - r), sx(xc + r), sx(yc + r)]
        fill = LAMP if isact else NODE
        edge = LAMP_EDGE if isact else NODE_EDGE
        if last == ".":
            d.ellipse(box, fill=fill, outline=edge, width=max(1, 2 * S // 2))
        else:
            d.rectangle(box, fill=fill, outline=edge, width=max(1, 2 * S // 2))
        d.text((sx(xc + 9), sx(yc - 6)), ch, font=font(11 * S), fill=LAMP if isact else TXT)

    d.text((sx(8), sx(6)), f"已走 {len(active)} 步" if active else "待发报", font=font(10 * S), fill=(107, 114, 128))
    return img


idle = render("")
fourdot = render("....")     # H：一路向右
b = render("-...")           # B：先左后右
out = Image.new("RGB", (W * S * 3 + 40, H * S), (12, 14, 18))
out.paste(idle, (0, 0))
out.paste(fourdot, (W * S + 20, 0))
out.paste(b, (W * S * 2 + 40, 0))
out.save(r"D:\git\morse\tools\tree_mock.png")
print("ok", out.size)

