# 与当前代码同一套参数（宽度自适应 328vp，r4=4，L4 字母居上），核对是否挤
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
W, H, S = 328, 330, 3
STEP_Y = 46
y0 = 34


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
    a = (W / 2 - 30) / 1.875
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)
    cx = W / 2

    def pos(code):
        x = y = 0
        left = bool(code) and code[0] == "-"
        for k, s in enumerate(code):
            step = a * 0.5 ** k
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

    def sx(v):
        return v * S

    nodes = []
    for L in range(5):
        for i in range(1 << L):
            c = "" if L == 0 else code_of(L, i)
            x, y = pos(c)
            nodes.append((c, cx + x, y0 + y))

    for c, xc, yc in nodes:
        if not c:
            continue
        px_, py_ = pos(c[:-1])
        on = len(active) >= len(c) and active.startswith(c)
        d.line([(sx(cx + px_), sx(y0 + py_)), (sx(xc), sx(yc))],
               fill=PATH if on else LINE, width=S if on else max(1, S // 2))

    for c, xc, yc in nodes:
        L = len(c)
        ch = LETTERS.get(c, "")
        act = bool(c) and c == active
        onp = bool(c) and len(active) > len(c) and active.startswith(c)
        r = 9 if L == 0 else (8 if L == 1 else (7 if L == 2 else (5.5 if L == 3 else 4)))
        fill = LAMP if act else (DIM if onp else NODE)
        edge = LAMP_EDGE if act else (PATH if onp else NODE_EDGE)
        box = [sx(xc - r), sx(yc - r), sx(xc + r), sx(yc + r)]
        if (c[-1:] or ".") == "." or L == 0:
            d.ellipse(box, fill=fill, outline=edge, width=S // 2 + 1)
        else:
            d.rectangle(box, fill=fill, outline=edge, width=S // 2 + 1)
        if ch:
            gap = min([n[1] - xc for n in nodes if abs(n[2] - yc) < 1 and n[1] > xc] or [999])
            if L >= 4:
                f = font(8 * S)
                tw = d.textlength(ch, font=f)
                d.text((sx(xc) - tw / 2, sx(yc - r - 3) - 8 * S + 4 * S), ch, font=f,
                       fill=LAMP_EDGE if act else TXT)
            else:
                f = font(12 * S)
                col = LAMP_EDGE if act else TXT
                if gap >= 22:
                    d.text((sx(xc + r + 4), sx(yc - 5)), ch, font=f, fill=col)
                else:
                    tw = d.textlength(ch, font=f)
                    d.text((sx(xc) - tw / 2, sx(yc) - 12 * S - 8), ch, font=f, fill=col)

    d.text((sx(8), sx(6)), "已走 %d 步" % len(active) if active else "待发报",
           font=font(10 * S), fill=(107, 114, 128))
    return img


out = Image.new("RGB", (W * S, H * S * 3 + 20), (12, 14, 18))
for k, act in enumerate(["", "....", "-..."]):
    out.paste(render(act), (0, k * (H * S + 10)))
out.save(r"D:\git\morse\tools\tree_mock5.png")
print("saved", out.size, "a=", (W / 2 - 30) / 1.875)
