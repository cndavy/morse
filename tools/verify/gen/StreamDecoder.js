"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StreamDecoder = exports.StreamStats = void 0;
/**
 * 实时（流式）摩尔斯解码内核。
 *
 * 与批量 Decoder.ets 的区别：滤波器、包络、门限全部带状态，逐块喂 16 kHz 音频，
 * "边听边出字"。批量版要把整段重算两趟，做实时时既浪费 CPU，也给不出稳定的中间结果。
 *
 * 结构是"先测时序、后回溯判字"：
 *   1. 每 2 ms 一帧：6 路带通滤波器组（400–1100 Hz，覆盖常见载频）并联，
 *      每路各自维护一条慢速噪声底，用"包络 / 噪声底"这个无量纲比值做检测
 *      （>3 判为按键、<1.7 判为松开；比值与绝对电平无关，也就与增益、AGC 无关）
 *   2. 记录所有标记的 "时长 + 前导间隔"（不逐段立刻定性）
 *   3. 每次有新标记就整段重算文本：用当前单位时长把标记聚成点/划，按 2u/5u 断字断词
 *
 * 两个设计取舍：
 *   - 用滤波器组而不是只测一个载频：测载频要等听见一段音才准，头一两个字母会带着
 *     错的滤波器系数出来；并联之后不需要预先知道载频。
 *   - 用"比值"而不是绝对门限：麦克风增益、AGC、录音电平各不相同，绝对阈值无法通用。
 */
const Morse_1 = require("./Morse");
class Mark {
    constructor(dur, gap) {
        this.dur = 0; // 标记时长（毫秒）
        this.gap = 0; // 与上一标记之间的静音（毫秒）
        this.dur = dur;
        this.gap = gap;
    }
}
class StreamStats {
    constructor() {
        this.wpm = 0;
        this.unitMs = 60;
        this.toneHz = 750;
        this.level = 0; // 0..1，给电平条用
        this.marks = 0;
        this.pattern = '';
        this.char = '?';
    }
}
exports.StreamStats = StreamStats;
class StreamDecoder {
    constructor(sr) {
        this.frameMs = 2;
        // 滤波器组
        this.fc = [400, 500, 650, 800, 950, 1100];
        this.fb0 = [];
        this.fb2 = [];
        this.fa1 = [];
        this.fa2 = [];
        this.fx1 = [];
        this.fx2 = [];
        this.fy1 = [];
        this.fy2 = [];
        this.fenv = [];
        this.ffloor = [];
        this.envA = 0;
        this.fastA = 0; // 噪声底下降（快速跟进）
        this.slowA = 0; // 噪声底上升（慢，避免被信号带跑）
        this.bestBand = 2;
        // 帧内统计
        this.inFrame = 0;
        this.framePeak = 0;
        this.framePeakEnv = 0;
        this.framePeakBand = 2;
        this.frameIdx = 0;
        this.warmupFrames = 75; // 150 ms 只标定噪声底
        // 起落沿
        this.on = false;
        this.markStartFrame = 0;
        this.lastMarkEndFrame = -1;
        this.pendingGap = 0;
        // 时序记录与结果
        this.marks = [];
        this.recentDurs = [];
        this.unit = 60;
        this.text = '';
        this.tailStage = 0; // 0 未断字、1 已断字、2 已断词
        this.curPattern = '';
        this.toneHz = 750;
        this.sr = sr;
        this.frameLen = Math.max(1, Math.floor(sr * this.frameMs / 1000));
        this.envA = 1 - Math.exp(-1 / (sr * 0.004));
        this.fastA = 1 - Math.exp(-1 / (sr * 0.05));
        this.slowA = 1 - Math.exp(-1 / (sr * 2.0));
        this.buildBank();
    }
    buildBank() {
        for (let k = 0; k < this.fc.length; k++) {
            const f0 = this.fc[k];
            const q = Math.max(f0 / 240, 0.5);
            const w0 = 2 * Math.PI * f0 / this.sr;
            const alpha = Math.sin(w0) / (2 * q);
            const cw = Math.cos(w0);
            const a0 = 1 + alpha;
            this.fb0.push(alpha / a0);
            this.fb2.push(-alpha / a0);
            this.fa1.push(-2 * cw / a0);
            this.fa2.push((1 - alpha) / a0);
            this.fx1.push(0);
            this.fx2.push(0);
            this.fy1.push(0);
            this.fy2.push(0);
            this.fenv.push(0);
            this.ffloor.push(1e-6);
        }
    }
    // ---------------------------------------------------------------- 对外接口
    reset() {
        for (let k = 0; k < this.fc.length; k++) {
            this.fx1[k] = 0;
            this.fx2[k] = 0;
            this.fy1[k] = 0;
            this.fy2[k] = 0;
            this.fenv[k] = 0;
            this.ffloor[k] = 1e-6;
        }
        this.inFrame = 0;
        this.framePeakEnv = 0;
        this.frameIdx = 0;
        this.on = false;
        this.markStartFrame = 0;
        this.lastMarkEndFrame = -1;
        this.pendingGap = 0;
        this.marks = [];
        this.recentDurs = [];
        this.unit = 60;
        this.text = '';
        this.tailStage = 0;
        this.curPattern = '';
        this.toneHz = 750;
    }
    /** 喂一块 16 kHz 单声道音频，返回当前完整文本（可能包含对前面字母的纠正） */
    push(samples) {
        for (let i = 0; i < samples.length; i++) {
            this.pushSample(samples[i]);
        }
        return this.text;
    }
    /** 停止时把没断开的最后一节交出来 */
    flush() {
        if (this.marks.length > 0) {
            this.rebuild(1e7);
        }
        return this.text;
    }
    getText() {
        return this.text;
    }
    stats() {
        const s = new StreamStats();
        s.wpm = 1200 / this.unit;
        s.unitMs = this.unit;
        s.toneHz = this.toneHz;
        let lvl = 0;
        for (let k = 0; k < this.fenv.length; k++) {
            if (this.fenv[k] > lvl) {
                lvl = this.fenv[k];
            }
        }
        s.level = Math.min(1, lvl / 0.8);
        s.marks = this.recentDurs.length;
        s.pattern = this.curPattern;
        s.char = (0, Morse_1.codeToPrefixChar)(this.curPattern);
        return s;
    }
    /** 调试用：每个标记的 "时长|前导间隔" */
    trace() {
        const out = [];
        for (let i = 0; i < this.marks.length && i < 60; i++) {
            out.push(`${this.marks[i].dur.toFixed(0)}|${this.marks[i].gap.toFixed(0)}`);
        }
        return out;
    }
    // ---------------------------------------------------------------- 采样与帧
    pushSample(v) {
        let peakEnv = 0;
        let bestEnv = this.bestBand;
        for (let k = 0; k < this.fc.length; k++) {
            const y = this.fb0[k] * v + this.fb2[k] * this.fx2[k]
                - this.fa1[k] * this.fy1[k] - this.fa2[k] * this.fy2[k];
            this.fx2[k] = this.fx1[k];
            this.fx1[k] = v;
            this.fy2[k] = this.fy1[k];
            this.fy1[k] = y;
            let a = y;
            if (a < 0) {
                a = -a;
            }
            this.fenv[k] += this.envA * (a - this.fenv[k]);
            // 噪声底：遇到更低的电平快速跟下去，遇到更高的电平慢慢抬（信号不该把底抬走）
            const e = this.fenv[k];
            if (this.frameIdx < this.warmupFrames) {
                // 标定期直接跟随，否则初值 1e-6 会让"包络/噪声底"一直是天文数字，开头全是假码元
                this.ffloor[k] = e;
            }
            else {
                this.ffloor[k] += (e < this.ffloor[k] ? this.fastA : this.slowA) * (e - this.ffloor[k]);
            }
            if (e > peakEnv) {
                peakEnv = e;
                bestEnv = k;
            }
        }
        if (peakEnv > this.framePeakEnv) {
            this.framePeakEnv = peakEnv;
            this.framePeakBand = bestEnv;
            this.toneHz = this.fc[bestEnv]; // 载频取绝对电平最强的那一路
        }
        this.inFrame++;
        if (this.inFrame >= this.frameLen) {
            this.closeFrame();
            this.inFrame = 0;
            this.framePeakEnv = 0;
        }
    }
    closeFrame() {
        // 只用"绝对电平最强的那一路"算比值：对所有频带取最大比值的话，
        // 某个安静频带里的微小噪声也会被放大成假信号，开头就会冒出一段超长假码元
        const val = this.framePeakEnv / Math.max(this.ffloor[this.framePeakBand], 1e-6);
        this.frameIdx++;
        if (this.frameIdx < this.warmupFrames) {
            return; // 开头 150 ms 只标定噪声底，不判码元
        }
        if (!this.on) {
            if (val > 5.0) {
                this.on = true;
                this.markStartFrame = this.frameIdx;
                this.pendingGap = this.lastMarkEndFrame >= 0
                    ? (this.markStartFrame - this.lastMarkEndFrame) * this.frameMs : 0;
                this.tailStage = 0;
            }
            else {
                this.checkTail();
            }
            return;
        }
        if (val < 2.0) {
            this.on = false;
            this.endMark();
        }
    }
    endMark() {
        const durMs = (this.frameIdx - this.markStartFrame) * this.frameMs;
        this.lastMarkEndFrame = this.frameIdx;
        if (durMs < 12 || durMs > 1200) {
            return; // 噪声短刺或持续噪声，丢掉
        }
        this.marks.push(new Mark(durMs, this.pendingGap));
        if (this.marks.length > 3000) {
            this.marks.shift();
        }
        this.recentDurs.push(durMs);
        if (this.recentDurs.length > 32) {
            this.recentDurs.shift();
        }
        this.recomputeUnit();
        this.rebuild(0);
    }
    /** 用最近标记的"短/长两簇"估单位：u = (长簇 - 短簇) / 2，δ 自动消掉 */
    recomputeUnit() {
        const d = this.recentDurs;
        if (d.length === 0) {
            return;
        }
        if (d.length < 4) {
            let mn = d[0];
            for (let i = 1; i < d.length; i++) {
                if (d[i] < mn) {
                    mn = d[i];
                }
            }
            this.unit = Math.max(12, Math.min(300, mn));
            return;
        }
        let dMin = d[0];
        let dMax = d[0];
        for (let i = 1; i < d.length; i++) {
            if (d[i] < dMin) {
                dMin = d[i];
            }
            if (d[i] > dMax) {
                dMax = d[i];
            }
        }
        if (dMin <= 0 || dMax <= 0) {
            return;
        }
        let c1 = Math.log(dMin);
        let c2 = Math.log(dMax);
        for (let it = 0; it < 10; it++) {
            let n1 = 0, sm1 = 0, n2 = 0, sm2 = 0;
            for (let i = 0; i < d.length; i++) {
                const l = Math.log(d[i]);
                if (Math.abs(l - c1) <= Math.abs(l - c2)) {
                    sm1 += l;
                    n1++;
                }
                else {
                    sm2 += l;
                    n2++;
                }
            }
            if (n1 === 0 || n2 === 0) {
                break;
            }
            c1 = sm1 / n1;
            c2 = sm2 / n2;
        }
        const small = Math.exp(Math.min(c1, c2));
        const large = Math.exp(Math.max(c1, c2));
        const ratio = large / small;
        this.unit = ratio >= 1.8 && ratio <= 5
            ? Math.max(12, Math.min(300, (large - small) / 2))
            : Math.max(12, Math.min(300, small));
    }
    /** 静音增长到 2u 断字、5u 断词时重算一次（只在跨门限时算，不逐帧算） */
    checkTail() {
        if (this.lastMarkEndFrame < 0 || this.marks.length === 0) {
            return;
        }
        const silenceMs = (this.frameIdx - this.lastMarkEndFrame) * this.frameMs;
        const stage = silenceMs >= 5 * this.unit ? 2
            : (silenceMs >= 2 * this.unit ? 1 : 0);
        if (stage !== this.tailStage) {
            this.tailStage = stage;
            this.rebuild(silenceMs);
        }
    }
    /** 用当前单位时长，把全部标记重新聚成文本 */
    rebuild(trailingSilence) {
        const u = this.unit;
        let out = '';
        let pat = '';
        let elem = -1;
        for (let i = 0; i < this.marks.length; i++) {
            const m = this.marks[i];
            if (elem < 0) {
                elem = m.dur;
                continue;
            }
            const gap = m.gap;
            if (gap < 0.55 * u) {
                // 断点：强噪声/衰落把一个划打断了，合并回同一码元
                elem += gap + m.dur;
                continue;
            }
            pat += elem < 2 * u ? '.' : '-';
            if (gap > 5 * u) {
                out += (0, Morse_1.codeToChar)(pat);
                out += ' ';
                pat = '';
            }
            else if (gap > 2 * u) {
                out += (0, Morse_1.codeToChar)(pat);
                pat = '';
            }
            elem = m.dur;
        }
        if (elem >= 0) {
            pat += elem < 2 * u ? '.' : '-';
        }
        this.curPattern = pat;
        if (trailingSilence >= 2 * u && pat.length > 0) {
            out += (0, Morse_1.codeToChar)(pat);
            pat = '';
            this.curPattern = '';
            if (trailingSilence >= 5 * u) {
                out += ' ';
            }
        }
        this.text = out;
    }
}
exports.StreamDecoder = StreamDecoder;
