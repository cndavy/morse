import { codeToChar } from "@bundle:com.han.morse/entry/ets/core/Morse";
import { resample } from "@bundle:com.han.morse/entry/ets/core/Wav";
export class DecodeResult {
    text: string = '';
    wpm: number = 0;
    toneHz: number = 0;
    segments: number = 0;
    unitMs: number = 0;
    ok: boolean = false;
}
class Seg {
    s: number = 0;
    e: number = 0;
    constructor(s: number, e: number) {
        this.s = s;
        this.e = e;
    }
}
const SR_WORK: number = 16000;
/** 二阶带通 biquad（RBJ 公式），返回浮点数组 */
function biquadBandpass(x: Float32Array, sr: number, f0: number, q: number): Float32Array {
    const w0: number = 2 * Math.PI * f0 / sr;
    const alpha: number = Math.sin(w0) / (2 * q);
    const cw: number = Math.cos(w0);
    let b0: number = alpha, b1: number = 0, b2: number = -alpha;
    let a0: number = 1 + alpha, a1: number = -2 * cw, a2: number = 1 - alpha;
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 /= a0;
    a2 /= a0;
    const y: Float32Array = new Float32Array(x.length);
    let x1: number = 0, x2: number = 0, y1: number = 0, y2: number = 0;
    for (let i = 0; i < x.length; i++) {
        const xi: number = x[i];
        const yi: number = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        y[i] = yi;
        x2 = x1;
        x1 = xi;
        y2 = y1;
        y1 = yi;
    }
    return y;
}
/** 整流 + 一阶平滑得到包络 */
function envelope(x: Float32Array, sr: number, tauMs: number): Float32Array {
    const a: number = 1 - Math.exp(-1 / (sr * tauMs / 1000));
    const y: Float32Array = new Float32Array(x.length);
    let acc: number = 0;
    for (let i = 0; i < x.length; i++) {
        let v: number = x[i];
        if (v < 0) {
            v = -v;
        }
        acc += a * (v - acc);
        y[i] = acc;
    }
    return y;
}
/** 分块百分位 + 线性插值，得到随时间变化的噪声底（窗口随码速放大） */
function rollingFloor(env: Float32Array, sr: number, winMs: number, pct: number): Float32Array {
    const w: number = Math.max(Math.floor(sr * winMs / 1000), 64);
    const hop: number = Math.max(Math.floor(w / 4), 1);
    const n: number = env.length;
    const bx: number[] = [];
    const by: number[] = [];
    for (let s = 0; s + w <= n; s += hop) {
        const tmp: number[] = [];
        for (let k = s; k < s + w; k += 8) { // 抽样加速
            tmp.push(env[k]);
        }
        tmp.sort((a: number, b: number): number => a - b);
        const idx: number = Math.min(Math.floor(tmp.length * pct / 100), tmp.length - 1);
        bx.push(s + w / 2);
        by.push(tmp[idx]);
    }
    const out: Float32Array = new Float32Array(n);
    if (bx.length === 0) {
        return out;
    }
    let k: number = 0;
    for (let i = 0; i < n; i++) {
        while (k + 1 < bx.length && bx[k + 1] < i) {
            k++;
        }
        if (k + 1 >= bx.length) {
            out[i] = by[bx.length - 1];
        }
        else {
            const x0: number = bx[k], x1: number = bx[k + 1];
            const y0: number = by[k], y1: number = by[k + 1];
            const t: number = x1 > x0 ? (i - x0) / (x1 - x0) : 1;
            out[i] = y0 + (y1 - y0) * t;
        }
    }
    return out;
}
function percentileOf(arr: number[], pct: number): number {
    if (arr.length === 0) {
        return 0;
    }
    const copy: number[] = arr.slice();
    copy.sort((a: number, b: number): number => a - b);
    const idx: number = Math.min(Math.floor(copy.length * pct / 100), copy.length - 1);
    return copy[idx];
}
/** 双阈值（施密特）分割：门限 = max(噪声底×3, 相对峰值×0.22) */
function splitSegments(env: Float32Array, floor: Float32Array, sr: number, minMs: number): Seg[] {
    const minLen: number = Math.floor(minMs / 1000 * sr);
    const segs: Seg[] = [];
    let state: boolean = false;
    let start: number = 0;
    for (let i = 0; i < env.length; i++) {
        const hi: number = Math.max(floor[i] * 3, 0);
        const lo: number = hi * 0.56; // 约 5 dB 迟滞
        const v: number = env[i];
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
    u: number = 0;
    delta: number = 0;
    valid: boolean = false;
}
/** 用"点/划两簇时长之差"估单位：划=3u+δ、点=1u+δ，差值/2 = u，δ 自动消掉 */
function estimateUnit(segs: Seg[]): UnitInfo {
    const info: UnitInfo = new UnitInfo();
    if (segs.length < 6) {
        return info;
    }
    const durs: number[] = [];
    let dMin: number = Number.MAX_VALUE;
    let dMax: number = 0;
    for (let i = 0; i < segs.length; i++) {
        const d: number = segs[i].e - segs[i].s;
        durs.push(d);
        if (d < dMin) {
            dMin = d;
        }
        if (d > dMax) {
            dMax = d;
        }
    }
    let c1: number = dMin;
    let c2: number = dMax;
    if (c1 <= 0 || c2 <= 0) {
        return info;
    }
    c1 = Math.log(c1);
    c2 = Math.log(c2);
    for (let it = 0; it < 12; it++) {
        const a: number[] = [];
        const b: number[] = [];
        for (let i = 0; i < durs.length; i++) {
            const l: number = Math.log(durs[i]);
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
    const small: number = Math.exp(c1);
    const large: number = Math.exp(c2);
    const ratio: number = large / small;
    if (ratio < 1.8 || ratio > 5) {
        return info;
    }
    info.u = (large - small) / 2;
    info.delta = small - info.u;
    info.valid = info.u > 0.004;
    return info;
}
function mean(a: number[]): number {
    let s: number = 0;
    for (let i = 0; i < a.length; i++) {
        s += a[i];
    }
    return s / a.length;
}
/** 强噪声/衰落会把一个划打断，短于 0.55u 的"间隔"一定是断点 */
function mergeDropouts(segs: Seg[], u: number): Seg[] {
    const out: Seg[] = [];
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
function estimateToneHz(x: Float32Array, sr: number): number {
    const n: number = Math.min(x.length, sr * 4);
    let best: number = 750;
    let bestPow: number = -1;
    for (let f = 350; f <= 1100; f += 10) {
        const w: number = 2 * Math.PI * f / sr;
        const coeff: number = 2 * Math.cos(w);
        let s0: number = 0, s1: number = 0, s2: number = 0;
        for (let i = 0; i < n; i++) {
            s0 = x[i] + coeff * s1 - s2;
            s2 = s1;
            s1 = s0;
        }
        const p: number = s1 * s1 + s2 * s2 - coeff * s1 * s2;
        if (p > bestPow) {
            bestPow = p;
            best = f;
        }
    }
    return best;
}
class Measure {
    segs: Seg[];
    unit: UnitInfo;
    constructor(segs: Seg[], unit: UnitInfo) {
        this.segs = segs;
        this.unit = unit;
    }
}
function measure(bp: Float32Array, sr: number, tauMs: number, minMs: number, winMs: number, pct: number): Measure {
    const env: Float32Array = envelope(bp, sr, tauMs);
    const floor: Float32Array = rollingFloor(env, sr, winMs, pct);
    const samples: number[] = [];
    for (let i = 0; i < env.length; i += 8) { // 抽样取 90 分位，避免整段拷贝
        samples.push(env[i]);
    }
    const peak: number = percentileOf(samples, 90);
    // 相对峰值门限并入噪声底：floor 用 max(floor, peak*0.22/3)
    const boosted: Float32Array = new Float32Array(floor.length);
    const rel: number = peak * 0.22 / 3;
    for (let i = 0; i < floor.length; i++) {
        boosted[i] = Math.max(floor[i], rel);
    }
    const segs: Seg[] = splitSegments(env, boosted, sr, minMs);
    return new Measure(segs, estimateUnit(segs));
}
/** 主入口：音频（任意采样率）→ 解码结果 */
export function decodeAudio(samplesIn: Float32Array, srIn: number): DecodeResult {
    const res: DecodeResult = new DecodeResult();
    if (samplesIn.length === 0) {
        return res;
    }
    const x: Float32Array = resample(samplesIn, srIn, SR_WORK);
    if (x.length < SR_WORK / 20) {
        return res;
    }
    const tone: number = estimateToneHz(x, SR_WORK);
    const q: number = Math.max(tone / 240, 0.5);
    const bp: Float32Array = biquadBandpass(x, SR_WORK, tone, q);
    // 第一趟：粗估速度
    const m1: Measure = measure(bp, SR_WORK, 4, 8, 1000, 12);
    if (m1.segs.length === 0) {
        return res;
    }
    let u: number = m1.unit.valid ? m1.unit.u : 0.06;
    // 第二趟：按速度收窄平滑与最小段长，噪声底窗口随码速放大
    const tau2: number = Math.min(Math.max(u * 1000 * 0.12, 1), 4);
    const min2: number = Math.min(Math.max(u * 1000 * 0.25, 3), 15);
    const win2: number = Math.max(1000, 8 * u * 1000);
    const m2: Measure = measure(bp, SR_WORK, tau2, min2, win2, 10);
    const segsUse: Seg[] = m2.segs.length > 0 ? m2.segs : m1.segs;
    if (m2.unit.valid) {
        u = m2.unit.u;
    }
    // 用间隔比例再校准一次单位
    if (segsUse.length > 2) {
        const gaps: number[] = [];
        for (let i = 1; i < segsUse.length; i++) {
            gaps.push(segsUse[i].s - segsUse[i - 1].e + m2.unit.delta);
        }
        const ratios: number[] = [];
        for (let i = 0; i < gaps.length; i++) {
            let r: number = Math.round(gaps[i] / u);
            r = r < 1 ? 1 : (r > 7 ? 7 : r);
            ratios.push(gaps[i] / r);
        }
        const uGap: number = percentileOf(ratios, 50);
        if (uGap > 0.004) {
            u = (u + uGap) / 2;
        }
    }
    const merged: Seg[] = mergeDropouts(segsUse, u);
    // 查表
    const parts: string[] = [];
    let pattern: string = '';
    let prevEnd: number = -1;
    for (let i = 0; i < merged.length; i++) {
        const seg: Seg = merged[i];
        if (prevEnd >= 0) {
            const gap: number = seg.s - prevEnd;
            if (gap > 5 * u) {
                if (pattern.length > 0) {
                    parts.push(codeToChar(pattern));
                    pattern = '';
                }
                parts.push(' ');
            }
            else if (gap > 2 * u) {
                if (pattern.length > 0) {
                    parts.push(codeToChar(pattern));
                    pattern = '';
                }
            }
        }
        pattern += (seg.e - seg.s) < 2 * u ? '.' : '-';
        prevEnd = seg.e;
    }
    if (pattern.length > 0) {
        parts.push(codeToChar(pattern));
    }
    res.text = parts.join('').trim();
    res.unitMs = u * 1000;
    res.wpm = 1200 / (u * 1000);
    res.toneHz = tone;
    res.segments = merged.length;
    res.ok = res.text.length > 0;
    return res;
}
