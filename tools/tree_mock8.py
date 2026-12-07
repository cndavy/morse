# 核对新树：5 层、去掉 '----'、数字 0-9 进树
from PIL import Image, ImageDraw, ImageFont

BG = (28, 31, 36); LINE = (58, 63, 70); PATH = (255, 192, 32)
LAMP = (255, 213, 74); LAMP_EDGE = (255, 235, 153); DIM = (110, 85, 24)
NODE = (42, 46, 53); NODE_EDGE = (74, 80, 88); TXT = (255, 192, 32)

MAP = {
    ".": "E", "-": "T", "..": "I", ".-": "A", "-.": "N", "--": "M",
    "...": "S", "..-": "U", ".-.": "R", ".--": "W", "-..": "D", "-.-": "K",
    "--.": "G", "---": "O", "....": "H", "...-": "V", "..-.": "F", "..--": "Ü",
    ".-..": "L", ".-.-": "Ä", ".--.": "P", ".---": "J", "-...": "B", "-..-": "X",
    "-.-.": "C", "-.--": "Y", "--..": "Z", "--.-": "Q", "---.": "Ö",
    # 数字
    "-----": "0", ".----": "1", "..---": "2", "...--": "3", "....-": "4",
    ".....": "5", "-....": "6", "--...": "7", "---..": "8", "----.": "9",
}
W, H, S = 336, 300, 3
GAP, STEP_Y, Y0 = 18, 46, 34


def code_of(L, i):
    return "".join("." if ((i >> b) & 1) == 0 else "-" for b in range(L - 1, -1, -1))


def font(sz):
    for p in (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def pos(code, a1):
    x = y = 0.0
    dot_side = bool(code) and code[0] == "."
    for k, s in enumerate(code):
        step = GAP if k == 0 else a1 * 0.5 ** (k - 1)
        if dot_side:
            if s == ".":
                x -= step
            else:
                y += STEP_Y
        else:
            if s == "-":
                x += step
            else:
                y += STEP_Y
    return x, y


def render(active, a1):
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)
    cx = W / 2

    def sx(v):
        return v * S

    nodes = []
    for L in range(1, 6):
        for i in range(1 << L):
            c = code_of(L, i)
            x, y = pos(c, a1)
            nodes.append((c, MAP.get(c, ""), cx + x, Y0 + y))

    for c, ch, xc, yc in nodes:
        if not ch:
            continue
        px_, py_ = pos(c[:-1], a1) if len(c) > 1 else (0.0, 0.0)
        on = len(active) >= len(c) and active.startswith(c)
        col = PATH if on else LINE
        lw = S if on else max(1, S // 2)
        d.line([(sx(cx + px_), sx(Y0 + py_)), (sx(xc), sx(yc))], fill=col, width=lw)

    d.ellipse([sx(cx - 2.5), sx(Y0 - 2.5), sx(cx + 2.5), sx(Y0 + 2.5)], fill=(90, 96, 104))

    for c, ch, xc, yc in nodes:
        if not ch:
            continue
        L = len(c)
        act = c == active
        onp = len(active) > len(c) and active.startswith(c)
        r = (8 if L == 1 else (7 if L == 2 else (5.5 if L == 3 else (4.5 if L == 4 else 3.5))) ) * S
        box = [sx(xc) - r, sx(yc) - r, sx(xc) + r, sx(yc) + r]
        fill = LAMP if act else (DIM if onp else NODE)
        edge = LAMP_EDGE if act else (PATH if onp else NODE_EDGE)
        if c[-1] == ".":
            d.ellipse(box, fill=fill, outline=edge, width=S // 2 + 1)
        else:
            d.rectangle(box, fill=fill, outline=edge, width=S // 2 + 1)
        if not (10 < xc < W - 14):
            continue
        gap = min([n[2] - xc for n in nodes if n[1] and abs(n[3] - yc) < 1 and n[2] > xc] or [999])
        f = font((10 if L >= 4 else 13) * S)
        col = LAMP_EDGE if act else TXT
        tw = d.textlength(ch, font=f)
        if gap >= 22:
            d.text((sx(xc + r / S + 4), sx(yc + 4)), ch, font=f, fill=col)
        elif L >= 4:
            rank = sum(1 for n in nodes if n[1] and abs(n[3] - yc) <= 1 and n[2] < xc)
            off = 11 if rank % 2 == 0 else 20
            d.text((sx(xc) - tw / 2, sx(yc + r / S + off) - 10 * S), ch, font=f, fill=col)
        else:
            d.text((sx(xc) - tw / 2, sx(yc) - r / S - 12 * S), ch, font=f, fill=col)
    return img


a1 = (W / 2 - 24 - GAP) / 1.875
print("a1 =", round(a1, 1))
out = Image.new("RGB", (W * S, H * S * 2 + 10), (12, 14, 18))
for k, act in enumerate(["", "-----"]):
    out.paste(render(act, a1), (0, k * (H * S + 10)))
out.save(r"D:\git\morse\tools\tree_mock8.png")
print("saved", out.size)

# 打印数字 0-9 坐标，确认都在画布内
for c, ch, xc, yc in [(c, MAP[c], W / 2 + pos(c, a1)[0], Y0 + pos(c, a1)[1]) for c in MAP if MAP[c].isdigit()]:
    print(ch, round(xc, 1), round(yc, 1))
