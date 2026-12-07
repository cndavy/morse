# 去掉根灯：只留一个接线点，两棵子树向中间靠拢（首步很短，其后按层减半）
from PIL import Image, ImageDraw, ImageFont

BG = (28, 31, 36); LINE = (58, 63, 70); PATH = (255, 192, 32)
LAMP = (255, 213, 74); LAMP_EDGE = (255, 235, 153); DIM = (110, 85, 24)
NODE = (42, 46, 53); NODE_EDGE = (74, 80, 88); TXT = (255, 192, 32)

LETTERS = {
    ".": "E", "-": "T", "..": "I", ".-": "A", "-.": "N", "--": "M",
    "...": "S", "..-": "U", ".-.": "R", ".--": "W", "-..": "D", "-.-": "K",
    "--.": "G", "---": "O", "....": "H", "...-": "V", "..-.": "F", "..--": "Ü",
    ".-..": "L", ".-.-": "Ä", ".--.": "P", ".---": "J", "-...": "B", "-..-": "X",
    "-.-.": "C", "-.--": "Y", "--..": "Z", "--.-": "Q", "---.": "Ö", "----": "CH",
}
DIGITS = [("-----", "0"), (".----", "1"), ("..---", "2"), ("...--", "3"), ("....-", "4"),
          (".....", "5"), ("-....", "6"), ("--...", "7"), ("---..", "8"), ("----.", "9")]
W, H, S = 328, 340, 3
GAP = 18          # 中心接线点到 E / T 的距离（两棵子树靠拢）
STEP_Y = 46
Y0 = 34


def code_of(level, idx):
    return "".join("." if ((idx >> b) & 1) == 0 else "-" for b in range(level - 1, -1, -1))


def font(sz):
    for p in (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def pos(code, a1):
    x = y = 0.0
    left = bool(code) and code[0] == "-"
    for k, s in enumerate(code):
        step = GAP if k == 0 else a1 * 0.5 ** (k - 1)
        if left:
            if s == "-":
                x -= step
            else:
                y += STEP_Y
        else:
            if s == ".":
                x += step
            else:
                y += STEP_Y
    return x, y


def render(active):
    a1 = (W / 2 - 22 - GAP) / 1.75
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)
    cx = W / 2

    def sx(v):
        return v * S

    nodes = []
    for L in range(1, 5):
        for i in range(1 << L):
            c = code_of(L, i)
            x, y = pos(c, a1)
            nodes.append((c, cx + x, Y0 + y))

    for c, xc, yc in nodes:
        px_, py_ = pos(c[:-1], a1) if len(c) > 1 else (0.0, 0.0)
        on = len(active) >= len(c) and active.startswith(c)
        col = PATH if on else LINE
        lw = S if on else max(1, S // 2)
        if len(c) == 1:
            d.line([(sx(cx), sx(Y0)), (sx(xc), sx(yc))], fill=col, width=lw)   # 中心接线点到 T / E
        else:
            d.line([(sx(cx + px_), sx(Y0 + py_)), (sx(xc), sx(yc))], fill=col, width=lw)

    # 中心接线点（不是灯）
    d.ellipse([sx(cx - 2.5), sx(Y0 - 2.5), sx(cx + 2.5), sx(Y0 + 2.5)], fill=(90, 96, 104))

    for c, xc, yc in nodes:
        L = len(c)
        ch = LETTERS.get(c, "")
        act = c == active
        onp = len(active) > len(c) and active.startswith(c)
        r = (8 if L == 1 else (7 if L == 2 else (6 if L == 3 else 5))) * S
        box = [sx(xc) - r, sx(yc) - r, sx(xc) + r, sx(yc) + r]
        fill = LAMP if act else (DIM if onp else NODE)
        edge = LAMP_EDGE if act else (PATH if onp else NODE_EDGE)
        if c[-1] == ".":
            d.ellipse(box, fill=fill, outline=edge, width=S // 2 + 1)
        else:
            d.rectangle(box, fill=fill, outline=edge, width=S // 2 + 1)
        if ch:
            gap = min([n[1] - xc for n in nodes if abs(n[2] - yc) < 1 and n[1] > xc] or [999])
            f = font((10 if L >= 4 else 12) * S)
            col = LAMP_EDGE if act else (LAMP if onp else TXT)
            if gap >= 22:
                d.text((sx(xc + r / S + 4), sx(yc - 5)), ch, font=f, fill=col)
            else:
                tw = d.textlength(ch, font=f)
                d.text((sx(xc) - tw / 2, sx(yc) - r - 13 * S), ch, font=f, fill=col)

    dTop = Y0 + 4 * STEP_Y + 56
    d.text((sx(8), sx(dTop - 16)), "数字（5 码元）", font=font(9 * S), fill=(107, 114, 128))
    for k, (c, ch) in enumerate(DIGITS):
        row, col_ = (0, k) if k < 5 else (1, k - 5)
        xc = sx(18 + (col_ + 0.5) * (W - 56) / 5)
        yc = sx(dTop + row * 30)
        act = c == active
        box = [xc - 6 * S, yc - 6 * S, xc + 6 * S, yc + 6 * S]
        fill = LAMP if act else NODE
        edge = LAMP_EDGE if act else NODE_EDGE
        if c[-1] == ".":
            d.ellipse(box, fill=fill, outline=edge, width=S // 2 + 1)
        else:
            d.rectangle(box, fill=fill, outline=edge, width=S // 2 + 1)
        d.text((xc + 9 * S, yc - 6 * S), ch, font=font(11 * S), fill=LAMP_EDGE if act else TXT)
    return img


out = Image.new("RGB", (W * S, H * S * 3 + 20), (12, 14, 18))
for k, act in enumerate(["", "....", "-..."]):
    out.paste(render(act), (0, k * (H * S + 10)))
out.save(r"D:\git\morse\tools\tree_mock7.png")
print("saved", out.size, "a1=", (W / 2 - 22 - GAP) / 1.75)
