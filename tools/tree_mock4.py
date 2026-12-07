# 对称版：根居中，右侧 '.'向右/'-'向下，左侧 '−'向左/'.'向下（镜像）
from PIL import Image, ImageDraw, ImageFont

BG = (28, 31, 36)
LINE = (58, 63, 70)
PATH = (255, 192, 32)
LAMP = (255, 213, 74)
LAMP_EDGE = (255, 235, 153)
DIM = (110, 85, 24)
NODE = (42, 46, 53)
NODE_EDGE = (74, 80, 88)
TXT = (255, 192, 32)
TXT_ON = (255, 213, 74)

LETTERS = {
    ".": "E", "-": "T", "..": "I", ".-": "A", "-.": "N", "--": "M",
    "...": "S", "..-": "U", ".-.": "R", ".--": "W", "-..": "D", "-.-": "K",
    "--.": "G", "---": "O",
    "....": "H", "...-": "V", "..-.": "F", "..--": "Ü", ".-..": "L", ".-.-": "Ä",
    ".--.": "P", ".---": "J", "-...": "B", "-..-": "X", "-.-.": "C", "-.--": "Y",
    "--..": "Z", "--.-": "Q", "---.": "Ö", "----": "CH",
}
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


def pos(code, a, stepy):
    x = y = 0.0
    side = code[0] if code else "."
    for k, sym in enumerate(code):
        if side == ".":
            if sym == ".":
                x += a * 0.5 ** k
            else:
                y += stepy
        else:
            if sym == "-":
                x -= a * 0.5 ** k
            else:
                y += stepy
    return x, y


W, H, S = 700, 330, 2
a, stepy, y0 = 176, 46, 34


def render(active):
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)
    cx = W / 2

    nodes = []
    for L in range(0, 5):
        for i in range(1 << L):
            code = "" if L == 0 else code_of(L, i)
            x, y = pos(code, a, stepy)
            nodes.append((code, cx + x, y0 + y))

    def sx(v):
        return v * S

    for code, xc, yc in nodes:
        if not code:
            continue
        px_, py_ = pos(code[:-1], a, stepy)
        on = len(active) >= len(code) and active.startswith(code)
        d.line([(sx(cx + px_), sx(y0 + py_)), (sx(xc), sx(yc))],
               fill=PATH if on else LINE, width=max(1, round((2 if on else 1.2) * S)))

    for code, xc, yc in nodes:
        L = len(code)
        ch = LETTERS.get(code, "")
        isact = bool(code) and code == active
        onpath = bool(code) and len(active) > len(code) and active.startswith(code)
        r = 9 if L == 0 else (8 if L == 1 else (7 if L == 2 else (6 if L == 3 else 5.5)))
        fill = LAMP if isact else (DIM if onpath else NODE)
        edge = LAMP_EDGE if isact else (PATH if onpath else NODE_EDGE)
        last = code[-1:] or "."
        box = [sx(xc - r), sx(yc - r), sx(xc + r), sx(yc + r)]
        if last == "." or L == 0:
            d.ellipse(box, fill=fill, outline=edge, width=S)
        else:
            d.rectangle(box, fill=fill, outline=edge, width=S)
        if L == 0:
            rr = (r + 3)
            d.ellipse([sx(xc - rr), sx(yc - rr), sx(xc + rr), sx(yc + rr)], outline=edge, width=S)
        if ch:
            gap = min([abs(n[1] - xc) for n in nodes if abs(n[2] - yc) < 1 and n[1] > xc] or [999])
            fnt = font((11 if L >= 4 else 13) * S)
            col = LAMP_EDGE if isact else (LAMP if onpath else TXT)
            if gap >= 24:
                d.text((sx(xc + r + 4), sx(yc - 6)), ch, font=fnt, fill=col)
            else:
                tw = d.textlength(ch, font=fnt)
                d.text((sx(xc) - tw / 2, sx(yc - r - 13)), ch, font=fnt, fill=col)

    dTop = y0 + 4 * stepy + 52
    d.text((sx(8), sx(dTop - 14)), "数字（5 码元）", font=font(10 * S), fill=(107, 114, 128))
    for k, (code, ch) in enumerate(DIGITS):
        row, col = (0, k) if k < 5 else (1, k - 5)
        xc = 20 + (col + 0.5) * (W - 60) / 5
        yc = dTop + row * 30
        isact = code == active
        box = [sx(xc - 6), sx(yc - 6), sx(xc + 6), sx(yc + 6)]
        if code[-1] == ".":
            d.ellipse(box, fill=LAMP if isact else NODE, outline=LAMP_EDGE if isact else NODE_EDGE, width=S)
        else:
            d.rectangle(box, fill=LAMP if isact else NODE, outline=LAMP_EDGE if isact else NODE_EDGE, width=S)
        d.text((sx(xc + 10), sx(yc - 6)), ch, font=font(12 * S), fill=LAMP_EDGE if isact else TXT)

    d.text((sx(8), sx(6)), f"已走 {len(active)} 步" if active else "待发报", font=font(10 * S), fill=(107, 114, 128))
    return img


# 只截取一半宽度看细节 + 全图
out = Image.new("RGB", (W * S, H * S * 3 + 20), (12, 14, 18))
for k, act in enumerate(["", "....", "-..."]):
    out.paste(render(act), (0, k * (H * S + 10)))
out.save(r"D:\git\morse\tools\tree_mock4.png")
print("saved", out.size)
