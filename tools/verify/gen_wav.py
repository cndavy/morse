"""用 Python 参考实现生成一批 WAV 用例，供 ArkTS 解码内核离线对照测试。

这些 WAV 与 Python 基准同源（同一 encode/synthesize/add_awgn/band_limit），
所以 ArkTS 的解码结果可以和 Python 的基准结果逐条对齐。
"""
import os
import sys
import wave

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "reference"))
import morse_core as mc  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "wav")
TEXT = "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG 0123456789"


def write_wav(path: str, x: np.ndarray, sr: int) -> None:
    data = (np.clip(x, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(data)


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    cases = [
        ("clean_12wpm_48k", 12, 48000, 750, None, 0.0, 0.0, False),
        ("clean_20wpm_48k", 20, 48000, 750, None, 0.0, 0.0, False),
        ("clean_30wpm_48k", 30, 48000, 450, None, 0.0, 0.0, False),
        ("clean_20wpm_8k", 20, 8000, 800, None, 0.0, 0.0, False),
        ("snr10_20wpm_48k", 20, 48000, 750, 10.0, 0.0, 0.0, False),
        ("snr5_20wpm_48k", 20, 48000, 750, 5.0, 0.0, 0.0, False),
        ("snr0_20wpm_16k", 20, 16000, 750, 0.0, 0.0, 0.0, False),
        ("jitter20_20wpm_48k", 20, 48000, 700, 8.0, 0.2, 0.0, False),
        ("drift15_25wpm_48k", 25, 48000, 750, None, 0.0, 0.15, False),
        ("bandlimit_snr5_20wpm", 20, 48000, 750, 5.0, 0.0, 0.0, True),
        ("agc_snr5_20wpm", 20, 48000, 600, 5.0, 0.0, 0.0, True),
    ]
    meta = []
    for name, wpm, sr, tone, snr, jit, drift, harsh in cases:
        x = mc.synthesize(mc.encode(TEXT), wpm=wpm, tone_hz=tone, sr=sr, jitter=jit, drift=drift)
        x = x + 1e-2 * np.random.default_rng(11).standard_normal(len(x))
        if snr is not None:
            x = mc.add_awgn(x, snr, seed=3)
        if harsh:
            x = mc.band_limit(x, sr, 300.0, 3400.0)
            x = mc.clip_agc(x, gain=6.0, level=0.5)
        path = os.path.join(OUT, name + ".wav")
        write_wav(path, x, sr)
        meta.append({"file": name, "wpm": wpm, "sr": sr, "tone": tone,
                     "snr": snr, "jitter": jit, "drift": drift, "harsh": harsh})
        print(f"wrote {name}.wav  sr={sr} wpm={wpm} snr={snr}")
    np.save(os.path.join(OUT, "meta.npy"), np.array(meta, dtype=object), allow_pickle=True)
    with open(os.path.join(OUT, "expected.txt"), "w", encoding="utf-8") as f:
        f.write(TEXT + "\n")
    print(f"\n{len(cases)} cases -> {OUT}")


if __name__ == "__main__":
    main()
