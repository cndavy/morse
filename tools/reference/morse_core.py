"""摩尔斯电码 编码 / 合成 / 失真 / 解码 的参考实现（纯 numpy，便于移植到 ArkTS）。

设计原则：算法里每一个参数后面都要能落到 HarmonyOS 端的同一份实现上，
所以不用 scipy 的高阶滤波器组，只用 biquad + 一点包络平滑 + 聚类。
"""
from __future__ import annotations

import numpy as np

# ---------------------------------------------------------------- 字符表（ITU-R M.1677-1）
MORSE = {
    "A": ".-", "B": "-...", "C": "-.-.", "D": "-..", "E": ".", "F": "..-.",
    "G": "--.", "H": "....", "I": "..", "J": ".---", "K": "-.-", "L": ".-..",
    "M": "--", "N": "-.", "O": "---", "P": ".--.", "Q": "--.-", "R": ".-.",
    "S": "...", "T": "-", "U": "..-", "V": "...-", "W": ".--", "X": "-..-",
    "Y": "-.--", "Z": "--..",
    "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
    "5": ".....", "6": "-....", "7": "--...", "8": "-...-", "9": "----.",
    ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--",
    "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...", ":": "---...",
    ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", "_": "..--.-",
    '"': ".-..-.", "$": "...-..-", "@": ".--.-.",
}
REV: dict[str, str] = {}
for _ch, _code in MORSE.items():
    REV.setdefault(_code, _ch)   # 字母/数字优先：'8' 与 '=' 同为 -...-，解码取 '8'
PROSIGNS = {"AR": ".--.-.", "SK": "...-.-", "BT": "-...-.-", "KN": "-.--."}

# 时序：以"单位"计（点=1，划=3，码元间隔=1，字母间隔=3，词间隔=7）
DOT, DASH = 1, 3
GAP_ELEM, GAP_CHAR, GAP_WORD = 1, 3, 7


def unit_ms(wpm: float) -> float:
    """PARIS 标准：1 单位 = 1200/WPM 毫秒。"""
    return 1200.0 / max(wpm, 1e-6)


def encode(text: str) -> list[tuple[int, float]]:
    """文本 → [(电平, 时长单位)]，电平 1=发，0=静音。空格为词间隔。"""
    events: list[tuple[int, float]] = []
    for wi, word in enumerate(text.upper().split(" ")):
        if wi:
            events.append((0, GAP_WORD))
        for ci, ch in enumerate(word):
            code = MORSE.get(ch) or PROSIGNS.get(ch)
            if code is None:
                continue  # 不支持的字符直接跳过
            if ci:
                events.append((0, GAP_CHAR))
            for ei, sym in enumerate(code):
                if ei:
                    events.append((0, GAP_ELEM))
                events.append((1, DOT if sym == "." else DASH))
    return events


def decode_pattern(pattern: str) -> str:
    return REV.get(pattern, "¿")


# ---------------------------------------------------------------- 合成
def synthesize(
    events: list[tuple[int, float]],
    wpm: float = 20.0,
    tone_hz: float = 750.0,
    sr: int = 48000,
    rise_ms: float = 5.0,
    jitter: float = 0.0,
    drift: float = 0.0,
    seed: int = 7,
) -> np.ndarray:
    """按事件表生成音频。jitter=每段时长相对抖动比例；drift=全程速度线性漂移（如 0.2 表示末尾慢 20%）。"""
    rng = np.random.default_rng(seed)
    u = unit_ms(wpm) / 1000.0  # 秒
    total = sum(d for _, d in events)
    dur = total * u * (1 + drift / 2)

    # 先排时间轴（含抖动/漂移），再按实际总长分配缓冲，避免越界
    timeline, t0 = [], 0.0
    for lvl, d_units in events:
        scale = 1.0 + drift * (t0 / max(dur, 1e-9))
        d = max(d_units * u * scale, 0.01 * u)
        if jitter > 0:
            d *= 1.0 + rng.uniform(-jitter, jitter)
        timeline.append((lvl, t0, max(d, 0.01 * u)))
        t0 += timeline[-1][2]

    n = int((t0 + 0.05) * sr)
    out = np.zeros(n, dtype=np.float64)
    for lvl, start, d in timeline:
        if lvl != 1:
            continue
        i0 = int(start * sr)
        i1 = min(int((start + d) * sr), n)
        if i1 <= i0:
            continue
        t = np.arange(i1 - i0) / sr
        seg = np.sin(2 * np.pi * tone_hz * t)
        # 5 ms 余弦升降沿，避免咔哒声（也计入时长，不额外拉长）
        nr = min(int(rise_ms / 1000 * sr), (i1 - i0) // 2)
        if nr > 1:
            ramp = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, nr))
            seg[:nr] *= ramp
            seg[-nr:] *= ramp[::-1]
        out[i0:i1] += seg
    return out.astype(np.float32)


# ---------------------------------------------------------------- 失真
def add_awgn(x: np.ndarray, snr_db: float, seed: int = 3) -> np.ndarray:
    rng = np.random.default_rng(seed)
    p = np.mean(x ** 2) + 1e-12
    return (x + rng.normal(0, np.sqrt(p / 10 ** (snr_db / 10)), x.shape)).astype(np.float32)


def add_fading(x: np.ndarray, sr: int, depth_db: float = 12.0, rate_hz: float = 0.8, seed: int = 5) -> np.ndarray:
    """慢衰落（QSB）：增益按正弦起伏，depth_db 表示最深处衰减多少 dB。"""
    t = np.arange(len(x)) / sr
    gain_db = -depth_db * 0.5 * (1 - np.cos(2 * np.pi * rate_hz * t + 0.3))
    return (x * 10 ** (gain_db / 20)).astype(np.float32)


def band_limit(x: np.ndarray, sr: int, lo: float = 300.0, hi: float = 3400.0) -> np.ndarray:
    """电话通道带限（300–3400 Hz），串两级 biquad 近似。"""
    y = _biquad(_biquad(x, sr, lo, 0.7, "high"), sr, hi, 0.7, "low")
    return y.astype(np.float32)


def clip_agc(x: np.ndarray, gain: float = 6.0, level: float = 0.5) -> np.ndarray:
    return np.clip(x * gain, -level, level).astype(np.float32)


# ---------------------------------------------------------------- biquad
def _biquad(x: np.ndarray, sr: int, f0: float, q: float, kind: str = "bp") -> np.ndarray:
    w0 = 2 * np.pi * f0 / sr
    alpha = np.sin(w0) / (2 * q)
    cw = np.cos(w0)
    if kind == "bp":
        b0, b1, b2 = alpha, 0.0, -alpha
    elif kind == "low":
        b0, b1, b2 = (1 - cw) / 2, 1 - cw, (1 - cw) / 2
    else:
        b0, b1, b2 = (1 + cw) / 2, -(1 + cw), (1 + cw) / 2
    a0, a1, a2 = 1 + alpha, -2 * cw, 1 - alpha
    b0, b1, b2 = b0 / a0, b1 / a0, b2 / a0
    a1, a2 = a1 / a0, a2 / a0
    y = np.empty_like(x, dtype=np.float64)
    x1 = x2 = y1 = y2 = 0.0
    for i, xi in enumerate(x):
        yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        y[i] = yi
        x2, x1 = x1, xi
        y2, y1 = y1, yi
    return y


def _envelope(x: np.ndarray, sr: int, tau_ms: float = 4.0) -> np.ndarray:
    a = 1 - np.exp(-1.0 / (sr * tau_ms / 1000.0))
    env = np.abs(x)
    y = np.empty_like(env)
    acc = 0.0
    for i, v in enumerate(env):
        acc += a * (v - acc)
        y[i] = acc
    return y


def _rolling_percentile(env: np.ndarray, sr: int, win_ms: int = 500, pct: float = 20.0) -> np.ndarray:
    """分块百分位 + 线性插值，得到随时间变化的噪声底。"""
    w = max(int(sr * win_ms / 1000), 32)
    hop = w // 4
    xs, ys = [], []
    for s in range(0, max(len(env) - w, 1) + 1, hop):
        xs.append(s + w // 2)
        ys.append(np.percentile(env[s:s + w], pct))
    xs = np.array(xs, dtype=np.float64)
    ys = np.array(ys, dtype=np.float64)
    if len(xs) < 2:
        return np.full_like(env, ys[0] if len(ys) else 0.0)
    return np.interp(np.arange(len(env)), xs, ys).astype(np.float32)


# ---------------------------------------------------------------- 解码
def _segments(env: np.ndarray, floor: np.ndarray, sr: int, on_k: float = 3.0, hyst_db: float = 5.0,
              min_ms: float = 8.0, peak_ref: float = 0.0, gate_rel: float = 0.22) -> list[tuple[float, float]]:
    """双阈值（施密特）分割出"发"段。

    门限 = max(噪声底×on_k, 相对峰值门限)，二者取大：
    前者防"底噪被低估"，后者防强噪声段把整段抬起来后仍误判。
    """
    thr_hi = np.maximum(floor * on_k, peak_ref * gate_rel if peak_ref > 0 else 0.0)
    thr_hi = np.maximum(thr_hi, 1e-4)
    thr_lo = thr_hi * 10 ** (-hyst_db / 20)
    segs, state, start = [], False, 0
    min_len = int(min_ms / 1000 * sr)
    for i, v in enumerate(env):
        if not state and v > thr_hi[i]:
            state, start = True, i
        elif state and v < thr_lo[i]:
            state = False
            if i - start >= min_len:
                segs.append((start / sr, i / sr))
    if state and len(env) - start >= min_len:
        segs.append((start / sr, len(env) / sr))
    return segs


def _two_means(vals: np.ndarray) -> tuple[float, float, float]:
    """一维 2-means（对数域），返回 (小簇均值, 大簇均值, 分离度)。"""
    if len(vals) < 4:
        return float(np.min(vals)), float(np.max(vals)), 1.0
    logs = np.log(vals)
    c1, c2 = np.min(logs), np.max(logs)
    for _ in range(12):
        d1, d2 = np.abs(logs - c1), np.abs(logs - c2)
        a, b = logs[d1 <= d2], logs[d1 > d2]
        if len(a) == 0 or len(b) == 0:
            break
        c1, c2 = a.mean(), b.mean()
    return float(np.exp(c1)), float(np.exp(c2)), float(np.exp(c2 - c1))


def _measure(bp: np.ndarray, sr: int, tau_ms: float, min_ms: float,
             win_ms: float = 1000.0, pct: float = 12.0) -> list[tuple[float, float]]:
    """给定平滑时间常数与最小段长，重新做一次包络 + 自适应门限分割。

    噪声底窗口要足够长：取窗口内含"无声段"较多的分位。慢码时窗口按码速放大，
    否则长划会占满窗口，把门限顶到信号上，低占空比的点就被吃掉。
    """
    env = _envelope(bp, sr, tau_ms)
    floor = _rolling_percentile(env, sr, win_ms=win_ms, pct=pct)
    peak = float(np.percentile(env, 90)) if len(env) else 0.0
    return _segments(env, floor, sr, min_ms=min_ms, peak_ref=peak)


def _unit_and_delta(segs: list[tuple[float, float]]):
    """由分割结果估计 (单位时长, 边缘展宽δ)；样本不足时返回 (None, 0)。"""
    if len(segs) < 6:
        return None, 0.0
    on_dur = np.array([e - s for s, e in segs])
    small, large, _ = _two_means(on_dur)
    if 1.8 <= (large / max(small, 1e-6)) <= 5.0:
        u = (large - small) / 2.0   # 划=3u+δ、点=1u+δ ⇒ 差值/2 = u，δ 被消掉
        return u, small - u
    return None, 0.0


def _merge_dropouts(segs: list[tuple[float, float]], u: float, tol: float = 0.55):
    """修复强噪声导致的"划中间断点"：真实码元间隔是 1u，短于 0.55u 的断裂一定是衰落/噪声造成的。"""
    if not segs:
        return segs
    out = [segs[0]]
    for s, e in segs[1:]:
        if s - out[-1][1] < tol * u:
            out[-1] = (out[-1][0], e)
        else:
            out.append((s, e))
    return out


def decode(x: np.ndarray, sr: int, tone_hz: float | None = None, wpm_hint: float | None = None,
           debug: bool = False):
    """音频 → (文本, 诊断信息)。两趟处理：先用 4 ms 平滑粗估速度，再按速度收窄平滑常数与最小段长。

    tone_hz 未知时用 FFT 峰值估计；wpm_hint 只作粗估失败时的兜底先验。
    """
    x = np.asarray(x, dtype=np.float32)
    if len(x) == 0:
        return "", {}

    # 1) 估载频：全段做 FFT 取 300–1200 Hz 内的峰
    if tone_hz is None:
        n = min(len(x), sr * 4)
        spec = np.abs(np.fft.rfft(x[:n] * np.hanning(n)))
        freqs = np.fft.rfftfreq(n, 1 / sr)
        band = (freqs >= 300) & (freqs <= 1200)
        tone_hz = float(freqs[band][np.argmax(spec[band])]) if band.any() else 750.0

    # 2) 带通只做一次（±120 Hz，Q≈3）
    bp = _biquad(x, sr, tone_hz, max(tone_hz / 240.0, 0.5), "bp")

    # 3) 第一趟：4 ms 平滑、8 ms 最小段，粗估单位时长
    segs = _measure(bp, sr, tau_ms=4.0, min_ms=8.0)
    if not segs:
        return "", {"tone_hz": round(float(tone_hz), 1), "segments": 0}
    u_rough, delta = _unit_and_delta(segs)

    if u_rough is None and wpm_hint:
        u_rough = 1200.0 / wpm_hint / 1000.0
    if u_rough is None:                       # 兜底：用最短间隔的 20 分位当点长
        gaps0 = np.array([segs[i + 1][0] - segs[i][1] for i in range(len(segs) - 1)])
        u_rough = float(min(np.percentile(gaps0, 20), 0.08)) if len(gaps0) else 0.06

    # 4) 第二趟：按速度收窄参数（45 WPM 时点只有 27 ms，4 ms 平滑会把点划糊在一起）
    tau2 = float(np.clip(u_rough * 1000 * 0.12, 1.0, 4.0))
    min2 = float(np.clip(u_rough * 1000 * 0.25, 3.0, 15.0))
    win2 = max(1000.0, 8 * u_rough * 1000)     # 噪声底窗口随码速放大
    segs2 = _measure(bp, sr, tau_ms=tau2, min_ms=min2, win_ms=win2, pct=10.0) or segs
    u_fine, delta = _unit_and_delta(segs2)
    if u_fine:
        u_rough = u_fine

    on_dur = np.array([e - s for s, e in segs2])
    gaps = np.array([segs2[i + 1][0] - segs2[i][1] for i in range(len(segs2) - 1)]) if len(segs2) > 1 else np.array([])

    # 5) 用间隔比例反推一次单位（补足点样本不足的情况），与点划估计取平均
    u_gap = None
    if len(gaps) >= 3:
        true_gaps = gaps + delta
        ratios = np.clip(np.round(true_gaps / max(u_rough, 1e-6)), 1, 7)
        u_gap = float(np.median(true_gaps / ratios))
    u = float(np.mean([v for v in (u_rough, u_gap) if v])) if u_gap else float(u_rough)
    u = max(u, 0.005)

    # 5.5) 修断点后再分类：强噪声/衰落会在划中间造成假间隔
    segs_final = _merge_dropouts(segs2, u)
    gaps = np.array([segs_final[i + 1][0] - segs_final[i][1] for i in range(len(segs_final) - 1)]) if len(segs_final) > 1 else np.array([])

    # 6) 点划分类 + 间隔分类
    out_chars, pattern, prev_end = [], "", None
    for s, e in segs2:
        if prev_end is not None:
            gap = s - prev_end
            if gap > 5 * u:      # 词间隔 7u
                if pattern:
                    out_chars.append(decode_pattern(pattern))
                    pattern = ""
                out_chars.append(" ")
            elif gap > 2 * u:    # 字母间隔 3u
                if pattern:
                    out_chars.append(decode_pattern(pattern))
                    pattern = ""
        pattern += "." if (e - s) < 2 * u else "-"
        prev_end = e
    if pattern:
        out_chars.append(decode_pattern(pattern))

    text = "".join(out_chars)
    info = {
        "tone_hz": round(float(tone_hz), 1),
        "unit_ms": round(u * 1000, 2),
        "wpm_est": round(1200.0 / (u * 1000), 1),
        "segments": len(segs2),
        "tau_ms": tau2,
    }
    return (text, info if debug else {})
