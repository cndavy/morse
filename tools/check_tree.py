from tree_mock3 import code_of, place, LETTERS

a1, b1, ratio = 130, 46, 0.55
pts = []
for L in range(0, 5):
    for i in range(1 << L):
        c = "" if L == 0 else code_of(L, i)
        x, y = place(L, i, a1, b1, ratio)
        pts.append((c, x, y, LETTERS.get(c, "")))

best = (1e9, None, None)
for m in range(len(pts)):
    for n in range(m + 1, len(pts)):
        c1, x1, y1, l1 = pts[m]
        c2, x2, y2, l2 = pts[n]
        if len(c1) == len(c2):
            continue
        d = ((x1 - x2) ** 2 + (y1 - y2) ** 2) ** 0.5
        if d < best[0]:
            best = (d, pts[m], pts[n])
print("最近非同层节点:", best)
