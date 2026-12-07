"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decodeAudio = exports.DecodeResult = void 0;
/**
 * 摩尔斯音频解码（DSP + 自适应统计），移植自 tools/reference/morse_core.py
 *
 * 流程：估载频 → 窄带带通 → 包络 → 自适应噪声底 + 双阈值分割 → 两趟调参
 *       → 点划/间隔聚类定单位时长 → 修断点 → 查表 → 文本
 */
const Morse_1 = require("./Morse");
const Wav_1 = require("./Wav");
class DecodeResult {
    constructor() {
        this.text = '';
        this.wpm = 0;
        this.toneHz = 0;
        this.segments = 0;
        this.unitMs = 0;
        this.ok = false;
    }
}
exports.DecodeResult = DecodeResult;
class Seg {
    constructor(s, e) {
        this.s = 0;
        this.e = 0;
        this.s = s;
        this.e = e;
    }
}
const SR_WORK = 16000;
/** 二阶带通 biquad（RBJ 公式），返回浮点数组 */
function biquadBandpass(x, sr, f0, q) {
    const w0 = 2 * Math.PI * f0 / sr;
    const alpha = Math.sin(w0) / (2 * q);
    const cw = Math.cos(w0);
    let b0 = alpha, b1 = 0, b2 = -alpha;
    let a0 = 1 + alpha, a1 = -2 * cw, a2 = 1 - alpha;
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 /= a0;
    a2 /= a0;
    const y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
        const xi = x[i];
        const yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        y[i] = yi;
        x2 = x1;
        x1 = xi;
        y2 = y1;
        y1 = yi;
    }
    return y;
}
/** 整流 + 一阶平滑得到包络 */
function envelope(x, sr, tauMs) {
    const a = 1 - Math.exp(-1 / (sr * tauMs / 1000));
    const y = new Float32Array(x.length);
    let acc = 0;
    for (let i = 0; i < x.length; i++) {
        let v = x[i];
        if (v < 0) {
            v = -v;
        }
        acc += a * (v - acc);
        y[i] = acc;
    }
    return y;
}
/** 分块百分位 + 线性插值，得到随时间变化的噪声底（窗口随码速放大） */
function rollingFloor(env, sr, winMs, pct) {
    const w = Math.max(Math.floor(sr * winMs / 1000), 64);
    const hop = Math.max(Math.floor(w / 4), 1);
    const n = env.length;
    const bx = [];
    const by = [];
    for (let s = 0; s + w <= n; s += hop) {
        const tmp = [];
        for (let k = s; k < s + w; k += 8) { // 抽样加速
            tmp.push(env[k]);
        }
        tmp.sort((a, b) => a - b);
        const idx = Math.min(Math.floor(tmp.length * pct / 100), tmp.length - 1);
        bx.push(s + w / 2);
        by.push(tmp[idx]);
    }
    const out = new Float32Array(n);
    if (bx.length === 0) {
        return out;
    }
    let k = 0;
    for (let i = 0; i < n; i++) {
        while (k + 1 < bx.length && bx[k + 1] < i) {
            k++;
        }
        if (k + 1 >= bx.length) {
            out[i] = by[bx.length - 1];
        }
        else {
            const x0 = bx[k], x1 = bx[k + 1];
            const y0 = by[k], y1 = by[k + 1];
            const t = x1 > x0 ? (i - x0) / (x1 - x0) : 1;
            out[i] = y0 + (y1 - y0) * t;
        }
    }
    return out;
}
function percentileOf(arr, pct) {
    if (arr.length === 0) {
        return 0;
    }
    const copy = arr.slice();
    copy.sort((a, b) => a - b);
    const idx = Math.min(Math.floor(copy.length * pct / 100), copy.length - 1);
    return copy[idx];
}
/** 双阈值（施密特）分割：门限 = max(噪声底×3, 相对峰值×0.22) */
function splitSegments(env, floor, sr, minMs) {
    const minLen = Math.floor(minMs / 1000 * sr);
    const segs = [];
    let state = false;
    let start = 0;
    for (let i = 0; i < env.length; i++) {
        const hi = Math.max(floor[i] * 3, 0);
        const lo = hi * 0.56; // 约 5 dB 迟滞
        const v = env[i];
        if (!state && v > hi && hi > 1e-4) {
            state = true;
            start = i;
        }
        else if (state && v < lo) {
            state = false;
            if (i - start >= minLen) {
                segs.push(new Seg(start / sr, i / sr));
            }
        }
    }
    if (state && env.length - start >= minLen) {
        segs.push(new Seg(start / sr, env.length / sr));
    }
    return segs;
}
class UnitInfo {
    constructor() {
        this.u = 0;
        this.delta = 0;
        this.valid = false;
    }
}
/** 用"点/划两簇时长之差"估单位：划=3u+δ、点=1u+δ，差值/2 = u，δ 自动消掉 */
function estimateUnit(segs) {
    const info = new UnitInfo();
    if (segs.length < 6) {
        return info;
    }
    const durs = [];
    let dMin = Number.MAX_VALUE;
    let dMax = 0;
    for (let i = 0; i < segs.length; i++) {
        const d = segs[i].e - segs[i].s;
        durs.push(d);
        if (d < dMin) {
            dMin = d;
        }
        if (d > dMax) {
            dMax = d;
        }
    }
    let c1 = dMin;
    let c2 = dMax;
    if (c1 <= 0 || c2 <= 0) {
        return info;
    }
    c1 = Math.log(c1);
    c2 = Math.log(c2);
    for (let it = 0; it < 12; it++) {
        const a = [];
        const b = [];
        for (let i = 0; i < durs.length; i++) {
            const l = Math.log(durs[i]);
            if (Math.abs(l - c1) <= Math.abs(l - c2)) {
                a.push(l);
            }
            else {
                b.push(l);
            }
        }
        if (a.length === 0 || b.length === 0) {
            break;
        }
        c1 = mean(a);
        c2 = mean(b);
    }
    const small = Math.exp(c1);
    const large = Math.exp(c2);
    const ratio = large / small;
    if (ratio < 1.8 || ratio > 5) {
        return info;
    }
    info.u = (large - small) / 2;
    info.delta = small - info.u;
    info.valid = info.u > 0.004;
    return info;
}
function mean(a) {
    let s = 0;
    for (let i = 0; i < a.length; i++) {
        s += a[i];
    }
    return s / a.length;
}
/** 强噪声/衰落会把一个划打断，短于 0.55u 的"间隔"一定是断点 */
function mergeDropouts(segs, u) {
    const out = [];
    for (let i = 0; i < segs.length; i++) {
        if (out.length > 0 && segs[i].s - out[out.length - 1].e < 0.55 * u) {
            out[out.length - 1].e = segs[i].e;
        }
        else {
            out.push(new Seg(segs[i].s, segs[i].e));
        }
    }
    return out;
}
/** Goertzel 扫频估载频：350–1100 Hz，步长 10 Hz */
function estimateToneHz(x, sr) {
    const n = Math.min(x.length, sr * 4);
    let best = 750;
    let bestPow = -1;
    for (let f = 350; f <= 1100; f += 10) {
        const w = 2 * Math.PI * f / sr;
        const coeff = 2 * Math.cos(w);
        let s0 = 0, s1 = 0, s2 = 0;
        for (let i = 0; i < n; i++) {
            s0 = x[i] + coeff * s1 - s2;
            s2 = s1;
            s1 = s0;
        }
        const p = s1 * s1 + s2 * s2 - coeff * s1 * s2;
        if (p > bestPow) {
            bestPow = p;
            best = f;
        }
    }
    return best;
}
class Measure {
    constructor(segs, unit) {
        this.segs = segs;
        this.unit = unit;
    }
}
function measure(bp, sr, tauMs, minMs, winMs, pct) {
    const env = envelope(bp, sr, tauMs);
    const floor = rollingFloor(env, sr, winMs, pct);
    const samples = [];
    for (let i = 0; i < env.length; i += 8) { // 抽样取 90 分位，避免整段拷贝
        samples.push(env[i]);
    }
    const peak = percentileOf(samples, 90);
    // 相对峰值门限并入噪声底：floor 用 max(floor, peak*0.22/3)
    const boosted = new Float32Array(floor.length);
    const rel = peak * 0.22 / 3;
    for (let i = 0; i < floor.length; i++) {
        boosted[i] = Math.max(floor[i], rel);
    }
    const segs = splitSegments(env, boosted, sr, minMs);
    return new Measure(segs, estimateUnit(segs));
}
/** 主入口：音频（任意采样率）→ 解码结果 */
function decodeAudio(samplesIn, srIn) {
    const res = new DecodeResult();
    if (samplesIn.length === 0) {
        return res;
    }
    const x = (0, Wav_1.resample)(samplesIn, srIn, SR_WORK);
    if (x.length < SR_WORK / 20) {
        return res;
    }
    const tone = estimateToneHz(x, SR_WORK);
    const q = Math.max(tone / 240, 0.5);
    const bp = biquadBandpass(x, SR_WORK, tone, q);
    // 第一趟：粗估速度
    const m1 = measure(bp, SR_WORK, 4, 8, 1000, 12);
    if (m1.segs.length === 0) {
        return res;
    }
    let u = m1.unit.valid ? m1.unit.u : 0.06;
    // 第二趟：按速度收窄平滑与最小段长，噪声底窗口随码速放大
    const tau2 = Math.min(Math.max(u * 1000 * 0.12, 1), 4);
    const min2 = Math.min(Math.max(u * 1000 * 0.25, 3), 15);
    const win2 = Math.max(1000, 8 * u * 1000);
    const m2 = measure(bp, SR_WORK, tau2, min2, win2, 10);
    const segsUse = m2.segs.length > 0 ? m2.segs : m1.segs;
    if (m2.unit.valid) {
        u = m2.unit.u;
    }
    // 用间隔比例再校准一次单位
    if (segsUse.length > 2) {
        const gaps = [];
        for (let i = 1; i < segsUse.length; i++) {
            gaps.push(segsUse[i].s - segsUse[i - 1].e + m2.unit.delta);
        }
        const ratios = [];
        for (let i = 0; i < gaps.length; i++) {
            let r = Math.round(gaps[i] / u);
            r = r < 1 ? 1 : (r > 7 ? 7 : r);
            ratios.push(gaps[i] / r);
        }
        const uGap = percentileOf(ratios, 50);
        if (uGap > 0.004) {
            u = (u + uGap) / 2;
        }
    }
    const merged = mergeDropouts(segsUse, u);
    // 查表
    const parts = [];
    let pattern = '';
    let prevEnd = -1;
    for (let i = 0; i < merged.length; i++) {
        const seg = merged[i];
        if (prevEnd >= 0) {
            const gap = seg.s - prevEnd;
            if (gap > 5 * u) {
                if (pattern.length > 0) {
                    parts.push((0, Morse_1.codeToChar)(pattern));
                    pattern = '';
                }
                parts.push(' ');
            }
            else if (gap > 2 * u) {
                if (pattern.length > 0) {
                    parts.push((0, Morse_1.codeToChar)(pattern));
                    pattern = '';
                }
            }
        }
        pattern += (seg.e - seg.s) < 2 * u ? '.' : '-';
        prevEnd = seg.e;
    }
    if (pattern.length > 0) {
        parts.push((0, Morse_1.codeToChar)(pattern));
    }
    res.text = parts.join('').trim();
    res.unitMs = u * 1000;
    res.wpm = 1200 / (u * 1000);
    res.toneHz = tone;
    res.segments = merged.length;
    res.ok = res.text.length > 0;
    return res;
}
exports.decodeAudio = decodeAudio;
