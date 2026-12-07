"""摩尔斯编解码参考实现的可复现基准：速度、信噪比、手键抖动、衰落、频点、电话带限。

跑法：python run_bench.py            （默认全跑，约 1-2 分钟）
输出：控制台表格 + out/bench.md + out/bench.json
"""
from __future__ import annotations

import json
import os

import numpy as np

from morse_core import (
    add_awgn,
    add_fading,
    band_limit,
    clip_agc,
    decode,
    encode,
    synthesize,
    unit_ms,
)

SR = 16000
REF = "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG 0123456789"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")


def norm(s: str) -> str:
    return "".join(c for c in s.upper() if c.isalnum())


def edit_distance(a: str, b: str) -> int:
    if not a:
        return len(b)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def cer(ref: str, hyp: str) -> float:
    r, h = norm(ref), norm(hyp)
    return edit_distance(r, h) / max(len(r), 1)


def run_case(wpm=20.0, snr=None, jitter=0.15, fading=False, tone=750.0, phone_band=False, clip=False):
    events = encode(REF)
    x = synthesize(events, wpm=wpm, tone_hz=tone, sr=SR, jitter=jitter)
    if phone_band:
        x = band_limit(x, SR)
    if fading:
        x = add_fading(x, SR)
    if snr is not None:
        x = add_awgn(x, snr)
    if clip:
        x = clip_agc(x)
    text, info = decode(x, SR, debug=True)
    return cer(REF, text), text, info


def main() -> int:
    os.makedirs(OUT, exist_ok=True)
    rows: list[dict] = []

    # 0) 干净基线：确认算法本身正确
    err, text, info = run_case(wpm=20.0, snr=None, jitter=0.0)
    print(f"[基线] 20 WPM 干净: CER {err*100:.2f}%  估速 {info['wpm_est']} WPM  载频 {info['tone_hz']} Hz")
    print(f"       {text}")
    rows.append({"case": "clean_baseline", "wpm": 20, "snr": None, "cer": round(err, 4), **info})

    # 1) 速度 × 信噪比（手键抖动 15%）
    print("\n== 1. 速度 × 信噪比（抖动 15%）")
    header = "  WPM |" + "".join(f"{s:>8}" for s in [40, 20, 10, 5, 0, -5]) + "  (dB)"
    print(header)
    for wpm in (12, 20, 30, 45):
        line = f"  {wpm:>3} |"
        for snr in (40, 20, 10, 5, 0, -5):
            err, text, info = run_case(wpm=float(wpm), snr=snr, jitter=0.15)
            rows.append({"case": "speed_snr", "wpm": wpm, "snr": snr, "jitter": 0.15,
                         "cer": round(err, 4), **info})
            line += f"{err*100:>7.1f}%"
        print(line)

    # 2) 手键抖动 × 信噪比（20 WPM）
    print("\n== 2. 手键抖动 × 信噪比（20 WPM）")
    print("  抖动 |" + "".join(f"{s:>8}" for s in [40, 10, 0]) + "  (dB)")
    for jitter in (0.0, 0.2, 0.35, 0.5):
        line = f"  {int(jitter*100):>3}% |"
        for snr in (40, 10, 0):
            err, text, info = run_case(wpm=20.0, snr=snr, jitter=jitter)
            rows.append({"case": "jitter_snr", "wpm": 20, "snr": snr, "jitter": jitter,
                         "cer": round(err, 4), **info})
            line += f"{err*100:>7.1f}%"
        print(line)

    # 3) 衰落（QSB）
    print("\n== 3. 慢衰落（QSB 12 dB 起伏，20 WPM）")
    for snr in (20, 5, -5):
        for fading in (False, True):
            err, text, info = run_case(wpm=20.0, snr=snr, jitter=0.15, fading=fading)
            rows.append({"case": "fading", "wpm": 20, "snr": snr, "fading": fading,
                         "cer": round(err, 4), **info})
            print(f"  衰落={str(fading):<5} SNR={snr:>3} dB → CER {err*100:5.1f}%")

    # 4) 载频无关性 + 电话带限
    print("\n== 4. 载频 / 电话带限（SNR 10 dB）")
    for tone in (500.0, 750.0, 1000.0):
        err, text, info = run_case(wpm=20.0, snr=10, jitter=0.15, tone=tone)
        rows.append({"case": "tone", "wpm": 20, "snr": 10, "tone": tone, "cer": round(err, 4), **info})
        print(f"  载频 {tone:>6.0f} Hz → CER {err*100:5.1f}%（估 {info['tone_hz']} Hz）")
    for phone in (True,):
        err, text, info = run_case(wpm=20.0, snr=10, jitter=0.15, phone_band=phone)
        rows.append({"case": "phone_band", "wpm": 20, "snr": 10, "cer": round(err, 4), **info})
        print(f"  300–3400 Hz 带限 → CER {err*100:5.1f}%")
    err, text, info = run_case(wpm=20.0, snr=5, jitter=0.2, phone_band=True, clip=True)
    rows.append({"case": "phone_band_clip", "wpm": 20, "snr": 5, "cer": round(err, 4), **info})
    print(f"  带限 + AGC 削波（SNR 5 dB，抖动 20%）→ CER {err*100:5.1f}%")

    # 落盘
    payload = {"sample_text": REF, "sr": SR, "unit_ms_at_20wpm": round(unit_ms(20), 2), "rows": rows}
    with open(os.path.join(OUT, "bench.json"), "w", encoding="utf-8") as fp:
        json.dump(payload, fp, ensure_ascii=False, indent=2)

    md = ["# 摩尔斯解码参考实现 · 基准报告", "",
          f"- 测试串：`{REF}`（{len(norm(REF))} 个有效字符）",
          f"- 采样率 {SR} Hz，20 WPM 时 1 单位 = {unit_ms(20):.0f} ms", ""]
    md += ["## 1. 速度 × 信噪比（手键抖动 15%）", "", "| WPM \\ SNR | 40 | 20 | 10 | 5 | 0 | -5 |", "|---|---|---|---|---|---|---|"]
    for wpm in (12, 20, 30, 45):
        cells = [f"{r['cer']*100:.1f}%" for r in rows if r["case"] == "speed_snr" and r["wpm"] == wpm]
        md.append(f"| {wpm} | " + " | ".join(cells) + " |")
    md += ["", "## 2. 手键抖动 × 信噪比（20 WPM）", "", "| 抖动 \\ SNR | 40 | 10 | 0 |", "|---|---|---|---|"]
    for jit in (0.0, 0.2, 0.35, 0.5):
        cells = [f"{r['cer']*100:.1f}%" for r in rows if r["case"] == "jitter_snr" and abs(r["jitter"] - jit) < 1e-9]
        md.append(f"| {int(jit*100)}% | " + " | ".join(cells) + " |")
    md += ["", "## 3. 慢衰落（QSB）", "", "| SNR | 无衰落 | 有衰落 |", "|---|---|---|"]
    for snr in (20, 5, -5):
        a = next(r["cer"] for r in rows if r["case"] == "fading" and r["snr"] == snr and not r["fading"])
        b = next(r["cer"] for r in rows if r["case"] == "fading" and r["snr"] == snr and r["fading"])
        md.append(f"| {snr} dB | {a*100:.1f}% | {b*100:.1f}% |")
    md += ["", "## 4. 载频与电话带限（SNR 10 dB）", ""]
    md += [f"- 载频 {r['tone']:.0f} Hz：CER {r['cer']*100:.1f}%（估计 {r.get('tone_hz')} Hz）"
           for r in rows if r["case"] == "tone"]
    pb = next(r for r in rows if r["case"] == "phone_band")
    pc = next(r for r in rows if r["case"] == "phone_band_clip")
    md += [f"- 300–3400 Hz 带限：CER {pb['cer']*100:.1f}%",
           f"- 带限 + AGC 削波（SNR 5 dB、抖动 20%）：CER {pc['cer']*100:.1f}%"]
    with open(os.path.join(OUT, "bench.md"), "w", encoding="utf-8") as fp:
        fp.write("\n".join(md) + "\n")

    print(f"\n报告 -> {OUT}\\bench.md / bench.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
