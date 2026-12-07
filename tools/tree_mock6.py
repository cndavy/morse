# 去根 + 均衡分布：每层一排、灯在屏宽内等距，暗色接线，'.' 一侧在右、'-' 一侧在左保持对称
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
W, H, S = 328, 300, 3
ROW = 52
Y0 = 26


def code_of(level, idx):
    return "".join("." if ((idx >> b) & 1) == 0 else "-" for b in range(level - 1, -1, -1))


def font(sz):
    for p in (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def xpos(L, i):
    n = 1 << L
    return W - (i + 0.5) * W / n      # 镜像：'-' 在左、'.' 在右，左右对称


def render(active):
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)

    def sx(v):
        return v * S

    # 连线：竖短—横长—竖短，L 型
    for L in range(2, 5):
        for i in range(1 << L):
            c = code_of(L, i)
            xc, yc = xpos(L, i), Y0 + (L - 1) * ROW
            xp, yp = xpos(L - 1, i >> 1), Y0 + (L - 2) * ROW
            ym = (yp + yc) / 2
            on = len(active) >= len(c) and active.startswith(c)
            col = PATH if on else LINE
            lw = S if on else max(1, S // 2)
            d.line([(sx(xp), sx(yp)), (sx(xp), sx(ym))], fill=col, width=lw)
            d.line([(sx(xp), sx(ym)), (sx(xc), sx(ym))], fill=col, width=lw)
            d.line([(sx(xc), sx(ym)), (sx(xc), sx(yc))], fill=col, width=lw)

    for L in range(1, 5):
        for i in range(1 << L):
            c = code_of(L, i)
            ch = LETTERS.get(c, "")
            xc, yc = sx(xpos(L, i)), sx(Y0 + (L - 1) * ROW)
            act = c == active
            onp = len(active) > len(c) and active.startswith(c)
            r = 8 if L == 1 else (7 if L == 2 else (6 if L == 3 else 5))
            r *= S
            box = [xc - r, yc - r, xc + r, yc + r]
            fill = LAMP if act else (DIM if onp else NODE)
            edge = LAMP_EDGE if act else (PATH if onp else NODE_EDGE)
            if c[-1] == ".":
                d.ellipse(box, fill=fill, outline=edge, width=S // 2 + 1)
            else:
                d.rectangle(box, fill=fill, outline=edge, width=S // 2 + 1)
            if ch:
                f = font((9 if L == 4 else 12) * S)
                col = LAMP_EDGE if act else (LAMP if onp else TXT)
                tw = d.textlength(ch, font=f)
                d.text((xc - tw / 2, yc - r - 11 * S), ch, font=f, fill=col)

    dTop = Y0 + 4 * ROW + 34
    d.text((sx(8), sx(dTop - 16)), "数字（5 码元）", font=font(9 * S), fill=(107, 114, 128))
    for k, (c, ch) in enumerate(DIGITS):
        row, col_ = (0, k) if k < 5 else (1, k - 5)
        xc = sx(20 + (col_ + 0.5) * (W - 60) / 5)
        yc = sx(dTop + row * 28)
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
out.save(r"D:\git\morse\tools\tree_mock6.png")
print("saved", out.size)
