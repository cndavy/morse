import { codeToChar, codeToPrefixChar, isCompleteCode } from "@bundle:com.han.morse/entry/ets/core/Morse";
class Mark {
    dur: number = 0; // 标记时长（毫秒）
    gap: number = 0; // 与上一标记之间的静音（毫秒）
    constructor(dur: number, gap: number) {
        this.dur = dur;
        this.gap = gap;
    }
}
export class StreamStats {
    wpm: number = 0;
    unitMs: number = 60;
    toneHz: number = 750;
    level: number = 0; // 0..1，给电平条用
    marks: number = 0;
    pattern: string = '';
    char: string = '?';
    ratio: number = 0; // 当前"包络/噪声底"，诊断用
    floor: number = 0; // 当前噪声底
    peak: number = 0; // 当前峰值包络
    rej: number = 0; // 被去误判门槛丢掉的标记数（诊断用）
}
export class StreamDecoder {
    readonly sr: number;
    private frameLen: number;
    private frameMs: number = 2;
    // 滤波器组
    private fc: number[] = [400, 500, 650, 800, 950, 1100];
    private lockedHz: number = 0; // >0 表示锁定了载频，滤波组只留这一路（窄带）
    private lockBw: number = 90; // 锁定后的 -3 dB 通带宽度（60/90/150/240）
    private fb0: number[] = [];
    private fb2: number[] = [];
    private fa1: number[] = [];
    private fa2: number[] = [];
    private fx1: number[] = [];
    private fx2: number[] = [];
    private fy1: number[] = [];
    private fy2: number[] = [];
    private fenv: number[] = [];
    private ffloor: number[] = [];
    private envA: number = 0;
    private fastA: number = 0; // 噪声底下降（快速跟进）
    private slowA: number = 0; // 噪声底上升（慢，避免被信号带跑）
    private bestBand: number = 2;
    // 帧内统计
    private inFrame: number = 0;
    private framePeak: number = 0;
    private framePeakEnv: number = 0;
    private framePeakBand: number = 2;
    private frameIdx: number = 0;
    private readonly warmupFrames: number = 75; // 150 ms 只标定噪声底
    // 起落沿
    private on: boolean = false;
    private markStartFrame: number = 0;
    private lastMarkEndFrame: number = -1;
    private pendingGap: number = 0;
    // 单个标记的"频带一致性"统计：真载频整段落在同一路带通里，
    // 噪声/说话/键盘是宽带的，最强那一路会来回跳——这是去误判的主门槛
    private markBand: number = 0;
    private markBandTotal: number = 0;
    private markBandGood: number = 0;
    private rejectShort: number = 0; // 诊断：被时长门挡掉的
    private rejectJump: number = 0; // 诊断：被频带一致性门挡掉的
    private rejectSpeed: number = 0; // 诊断：被码速一致性门挡掉的
    // 时序记录与结果
    private marks: Mark[] = [];
    private recentDurs: number[] = [];
    private unit: number = 60;
    private text: string = '';
    private frozenText: string = ''; // 已过词间隔、不再重算的前缀
    private frozenMarks: number = 0; // 已冻结的标记数（诊断用）
    private tailStage: number = 0; // 0 未断字、1 已断字、2 已断词
    private curPattern: string = '';
    private toneHz: number = 750;
    private lastRatio: number = 0;
    constructor(sr: number) {
        this.sr = sr;
        this.frameLen = Math.max(1, Math.floor(sr * this.frameMs / 1000));
        this.envA = 1 - Math.exp(-1 / (sr * 0.004));
        this.fastA = 1 - Math.exp(-1 / (sr * 0.05));
        this.slowA = 1 - Math.exp(-1 / (sr * 2.0));
        this.buildBank();
    }
    private buildBank(): void {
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
        for (let k = 0; k < this.fc.length; k++) {
            const f0: number = this.fc[k];
            // 锁定后用 lockBw 定通带（60 Hz 最窄、抗邻频最好；240 Hz 等于回到宽带的容差），
            // 未锁定时沿用 f0/240 的宽通带，让 400–1100 Hz 之间都能听见
            const bw: number = this.lockedHz > 0 ? this.lockBw : 240;
            const q: number = Math.max(f0 / bw, 0.5);
            const w0: number = 2 * Math.PI * f0 / this.sr;
            const alpha: number = Math.sin(w0) / (2 * q);
            const cw: number = Math.cos(w0);
            const a0: number = 1 + alpha;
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
    /**
     * 锁定/解锁载频。锁定后滤波组只剩一路，通带宽度由 setLockBw 决定（默认 90 Hz），
     * 邻频的键盘声、背景乐基本进不来，假码元会明显减少；解锁恢复 400–1100 Hz
     * 六路并联（不需要预先知道载频）。
     */
    setLockHz(hz: number): void {
        const next: number = hz > 200 && hz < 2000 ? Math.round(hz) : 0;
        if (next === this.lockedHz) {
            return;
        }
        this.lockedHz = next;
        this.fc = next > 0 ? [next] : [400, 500, 650, 800, 950, 1100];
        this.buildBank();
        this.bestBand = 0;
        this.framePeakBand = 0;
        const keepText: string = this.text;
        const keepFrozen: string = this.frozenText;
        this.reset();
        this.text = keepText; // 换滤波器不该把已经解出来的字清掉
        this.frozenText = keepFrozen; // 已经定版的词更不能退回去
        this.toneHz = next > 0 ? next : 750;
    }
    /**
     * 设定锁定后的通带宽度（-3 dB）。窄 = 抗邻频/抗宽带噪声，但对音调漂移更敏感；
     * 宽 = 容差大，代价是噪声功率进来得多。工程上 90 Hz 是常用折中，60 Hz 只在
     * 音调很稳时用，150/240 Hz 留给手键漂移或对方音调偏很多的场合。
     */
    setLockBw(hz: number): void {
        const next: number = hz >= 40 && hz <= 400 ? Math.round(hz) : 90;
        if (next === this.lockBw) {
            return;
        }
        this.lockBw = next;
        this.buildBank();
        this.bestBand = 0;
        this.framePeakBand = 0;
        const keepText: string = this.text;
        const keepFrozen: string = this.frozenText;
        this.reset();
        this.text = keepText;
        this.frozenText = keepFrozen;
    }
    lockBandwidth(): number {
        return this.lockBw;
    }
    lockHz(): number {
        return this.lockedHz;
    }
    reset(): void {
        for (let k: number = 0; k < this.fc.length; k++) {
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
        this.markBand = 0;
        this.markBandTotal = 0;
        this.markBandGood = 0;
        this.rejectShort = 0;
        this.rejectJump = 0;
        this.rejectSpeed = 0;
        this.marks = [];
        this.recentDurs = [];
        this.unit = 60;
        this.text = '';
        this.frozenText = '';
        this.frozenMarks = 0;
        this.tailStage = 0;
        this.curPattern = '';
        this.toneHz = 750;
    }
    /** 喂一块 16 kHz 单声道音频，返回当前完整文本（可能包含对前面字母的纠正） */
    push(samples: Float32Array): string {
        for (let i = 0; i < samples.length; i++) {
            this.pushSample(samples[i]);
        }
        return this.text;
    }
    /** 停止时把没断开的最后一节交出来 */
    flush(): string {
        if (this.marks.length > 0) {
            this.rebuild(1e7);
        }
        return this.text;
    }
    getText(): string {
        return this.text;
    }
    stats(): StreamStats {
        const s: StreamStats = new StreamStats();
        s.wpm = 1200 / this.unit;
        s.unitMs = this.unit;
        s.toneHz = this.toneHz;
        let lvl: number = 0;
        for (let k = 0; k < this.fenv.length; k++) {
            if (this.fenv[k] > lvl) {
                lvl = this.fenv[k];
            }
        }
        s.level = Math.min(1, lvl / 0.8);
        s.marks = this.recentDurs.length;
        s.pattern = this.curPattern;
        s.char = codeToPrefixChar(this.curPattern);
        s.ratio = this.lastRatio;
        s.floor = this.ffloor[this.framePeakBand];
        s.peak = this.framePeakEnv;
        s.rej = this.rejectShort + this.rejectJump + this.rejectSpeed;
        return s;
    }
    /** 调试用：每个标记的 "时长|前导间隔" */
    trace(): string[] {
        const out: string[] = [];
        for (let i = 0; i < this.marks.length && i < 60; i++) {
            out.push(`${this.marks[i].dur.toFixed(0)}|${this.marks[i].gap.toFixed(0)}`);
        }
        return out;
    }
    // ---------------------------------------------------------------- 采样与帧
    private pushSample(v: number): void {
        let peakEnv: number = 0;
        let bestEnv: number = this.bestBand;
        for (let k = 0; k < this.fc.length; k++) {
            const y: number = this.fb0[k] * v + this.fb2[k] * this.fx2[k]
                - this.fa1[k] * this.fy1[k] - this.fa2[k] * this.fy2[k];
            this.fx2[k] = this.fx1[k];
            this.fx1[k] = v;
            this.fy2[k] = this.fy1[k];
            this.fy1[k] = y;
            let a: number = y;
            if (a < 0) {
                a = -a;
            }
            this.fenv[k] += this.envA * (a - this.fenv[k]);
            // 噪声底：遇到更低的电平快速跟下去，遇到更高的电平慢慢抬（信号不该把底抬走）
            const e: number = this.fenv[k];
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
    private closeFrame(): void {
        // 只用"绝对电平最强的那一路"算比值：对所有频带取最大比值的话，
        // 某个安静频带里的微小噪声也会被放大成假信号，开头就会冒出一段超长假码元
        const val: number = this.framePeakEnv / Math.max(this.ffloor[this.framePeakBand], 1e-6);
        this.lastRatio = val;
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
                this.markBand = this.framePeakBand;
                this.markBandTotal = 1;
                this.markBandGood = 1;
            }
            else {
                this.checkTail();
            }
            return;
        }
        this.markBandTotal++;
        if (this.framePeakBand === this.markBand) {
            this.markBandGood++;
        }
        if (val < 2.0) {
            this.on = false;
            this.endMark();
        }
    }
    /**
     * 判定一个起落沿能不能算"码元"。这里堆了四道门槛，专治"把环境噪声当成摩尔斯"：
     *   1. 时长上下限：< 14 ms 是噪声短刺，> 1200 ms 是持续噪声
     *   2. 频带一致性：整段最强的那一路必须始终是同一路带通（真载频；说话/键盘/风扇会跳）
     *   3. 码速一致性：u 估出来之后，只接受 0.45u–3.8u 的标记，中间那些杂七杂八的时长全丢
     *   4. 起音强度：起音那一帧的比值要明显高过门限（防慢起音的噪声慢慢蹭进来）
     */
    private endMark(): void {
        const durMs: number = (this.frameIdx - this.markStartFrame) * this.frameMs;
        this.lastMarkEndFrame = this.frameIdx;
        if (durMs < 14 || durMs > 1200) {
            this.rejectShort++;
            return;
        }
        const hitRatio: number = this.markBandTotal > 0 ? this.markBandGood / this.markBandTotal : 0;
        if (this.markBandTotal >= 6 && hitRatio < 0.7) {
            this.rejectJump++;
            return;
        }
        if (this.recentDurs.length >= 8) {
            const uNow: number = this.unit;
            if (durMs < 0.45 * uNow || durMs > 3.8 * uNow) {
                this.rejectSpeed++;
                return;
            }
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
    private recomputeUnit(): void {
        const d: number[] = this.recentDurs;
        if (d.length === 0) {
            return;
        }
        if (d.length < 4) {
            // 一两个标记估不出"短/长两簇"，宁可用上一次的单位，也不要用单个噪声标记
            // 把 unit 一把拉到 20 ms（那会让后面所有静音都越过 5u，凭空断出词来）
            return;
        }
        let dMin: number = d[0];
        let dMax: number = d[0];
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
        let c1: number = Math.log(dMin);
        let c2: number = Math.log(dMax);
        for (let it = 0; it < 10; it++) {
            let n1: number = 0, sm1: number = 0, n2: number = 0, sm2: number = 0;
            for (let i = 0; i < d.length; i++) {
                const l: number = Math.log(d[i]);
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
        const small: number = Math.exp(Math.min(c1, c2));
        const large: number = Math.exp(Math.max(c1, c2));
        const ratio: number = large / small;
        this.unit = ratio >= 1.8 && ratio <= 5
            ? Math.max(25, Math.min(240, (large - small) / 2))
            : Math.max(25, Math.min(240, small));
    }
    /** 静音增长到 2u 断字、5u 断词时重算一次（只在跨门限时算，不逐帧算） */
    private checkTail(): void {
        if (this.lastMarkEndFrame < 0 || this.marks.length === 0) {
            return;
        }
        const silenceMs: number = (this.frameIdx - this.lastMarkEndFrame) * this.frameMs;
        // 长静音兜底：超过 4 s 没动静，把这些碎片整段定版并从队列里清掉。
        // 否则零散的噪声标记会一直攒着，等下一个真信号来了再一起被"解释"成怪字符。
        if (silenceMs > 4000) {
            this.forceCommit();
            this.marks = [];
            this.recentDurs = [];
            this.tailStage = 0;
            this.curPattern = '';
            return;
        }
        const stage: number = silenceMs >= 5 * this.unit ? 2
            : (silenceMs >= 2 * this.unit ? 1 : 0);
        if (stage !== this.tailStage) {
            this.tailStage = stage;
            this.rebuild(silenceMs);
        }
    }
    /** 把队列里剩下的标记整段定版（超长静音时用），文本不再回退 */
    private forceCommit(): void {
        if (this.marks.length === 0) {
            return;
        }
        const frozen: string = this.marks.length >= 3 ? this.decodeMarks(this.marks, this.unit) : '';
        if (frozen.length > 0) {
            this.frozenText += frozen + ' ';
        }
        this.frozenMarks += this.marks.length;
        this.marks = [];
        this.text = this.frozenText;
    }
    /**
     * 半成品/非法码元一律不输出。噪声最容易凑出 "?" 这种怪字符，
     * 界面上出现 "? E EE ME" 就是误判在裸奔——这里直接吞掉。
     */
    private chOf(pat: string): string {
        if (pat.length === 0 || !isCompleteCode(pat)) {
            return '';
        }
        return codeToChar(pat);
    }
    /**
     * 把一个标记序列解成字符串（不含末尾未完成的码元）。
     * 合并规则与 rebuild 一致：间隔 < 0.55u 视为同一码元被衰落打断。
     */
    private decodeMarks(list: Mark[], u: number): string {
        let out: string = '';
        let pat: string = '';
        let elem: number = -1;
        for (let i = 0; i < list.length; i++) {
            if (elem < 0) {
                elem = list[i].dur;
                continue;
            }
            const gap: number = list[i].gap;
            if (gap < 0.55 * u) {
                elem += gap + list[i].dur;
                continue;
            }
            // 只有跨过 2u / 5u 才断字、断词；1u 的码元间隔只是同一字符内的下一段
            pat += elem < 2 * u ? '.' : '-';
            if (gap > 5 * u) {
                const cw: string = this.chOf(pat);
                if (cw.length > 0) {
                    out += cw + ' ';
                }
                pat = '';
            }
            else if (gap > 2 * u) {
                out += this.chOf(pat);
                pat = '';
            }
            elem = list[i].dur;
        }
        if (elem >= 0) {
            pat += elem < 2 * u ? '.' : '-';
            out += this.chOf(pat);
        }
        return out;
    }
    /**
     * 词间隔冻结：最后一个"前导静音 > 5u"的标记，它之前的内容已经不可能再改，
     * 就地解码、写进 frozenText 并从标记队列摘掉。
     * 这样后续码速（unit）再波动，也不会反过头改写已经出过的那几个词。
     * 界限就是"词间隔"：标记流里出现超过 5u 的静音，等于对方已经把这个词发完，
     * 此前的判读一律定版，后续不再有任何机会修改。
     */
    private commitWords(u: number): void {
        if (this.marks.length < 8) {
            return; // 头几个标记还不够估单位，先别定版
        }
        let cut: number = -1;
        for (let i = this.marks.length - 1; i >= 1; i--) {
            if (this.marks[i].gap > 5 * u) {
                cut = i;
                break;
            }
        }
        if (cut < 1) {
            return;
        }
        const seg: Mark[] = this.marks.slice(0, cut);
        // 定版策略：不再要求"u±15% 完全一致"才放行（那样噪声下 u 一直在抖，
        // 永远定不了版，已出的词照样被改写）。改成三票表决：u、0.85u、1.15u
        // 各解一次，取出现次数最多的结果；两票以上一致就用它，三票全不同时
        // 退回当前 u 的读法。只要跨过词间隔就定版——这是"不再改口"的硬界限。
        const a: string = this.decodeMarks(seg, u * 0.85);
        const b: string = this.decodeMarks(seg, u);
        const c: string = this.decodeMarks(seg, u * 1.15);
        let frozen: string = b;
        if (a === b) {
            frozen = a;
        }
        else if (b === c) {
            frozen = b;
        }
        else if (a === c) {
            frozen = a;
        }
        if (frozen.trim().length > 0) {
            this.frozenText += frozen + ' ';
        }
        this.marks.splice(0, cut);
        this.frozenMarks += cut;
    }
    /** 已经定版的前缀（不含当前这个词） */
    frozen(): string {
        return this.frozenText;
    }
    /** 用当前单位时长，把全部标记重新聚成文本 */
    private rebuild(trailingSilence: number): void {
        const u: number = this.unit;
        this.commitWords(u);
        let out: string = this.frozenText;
        let pat: string = '';
        let elem: number = -1;
        for (let i = 0; i < this.marks.length; i++) {
            const m: Mark = this.marks[i];
            if (elem < 0) {
                elem = m.dur;
                continue;
            }
            const gap: number = m.gap;
            if (gap < 0.55 * u) {
                // 断点：强噪声/衰落把一个划打断了，合并回同一码元
                elem += gap + m.dur;
                continue;
            }
            pat += elem < 2 * u ? '.' : '-';
            if (gap > 5 * u) {
                const cw: string = this.chOf(pat);
                if (cw.length > 0) {
                    out += cw + ' ';
                }
                pat = '';
            }
            else if (gap > 2 * u) {
                out += this.chOf(pat);
                pat = '';
            }
            elem = m.dur;
        }
        if (elem >= 0) {
            pat += elem < 2 * u ? '.' : '-';
        }
        this.curPattern = pat;
        if (trailingSilence >= 2 * u && pat.length > 0) {
            // 只有孤零零一个标记时不出字：真实的单点/单划（E/T）会等下一个标记来了
            // 一起显示，而噪声里最容易出现的恰好就是"单独一个短刺"
            if (this.marks.length >= 3) {
                const cw: string = this.chOf(pat);
                if (cw.length > 0) {
                    out += cw;
                    if (trailingSilence >= 5 * u) {
                        out += ' ';
                    }
                }
            }
            pat = '';
            this.curPattern = '';
        }
        this.text = out;
    }
}
