/**
 * 实时频谱：定点长度（2 的幂）的基 -2 FFT + 汉宁窗，给「实时」页画声音频谱用。
 *
 * 只做两件事：把最近 N 点音频换成一排 dB 值，再在某个频率区间里找峰值。
 * 不做瀑布图、不做重叠平均——摩尔斯的目标是"看载频在哪、有没有邻频干扰"，
 * 单帧 512 点（16 kHz 下 32 ms，分辨率 31.25 Hz）已经够用。
 */
export class Spectrum {
    readonly sr: number;
    readonly n: number;
    private buf: Float32Array;
    private pos: number = 0;
    private re: Float32Array;
    private im: Float32Array;
    private win: Float32Array;
    private db: Float32Array; // 长度 n/2，单位 dB（0 dB = 本帧最强分量）
    private primed: boolean = false;
    constructor(sr: number, n: number) {
        this.sr = sr;
        this.n = n;
        this.buf = new Float32Array(n);
        this.re = new Float32Array(n);
        this.im = new Float32Array(n);
        this.win = new Float32Array(n);
        this.db = new Float32Array(n / 2);
        for (let i = 0; i < n; i++) {
            this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
        }
    }
    /** 把一块音频塞进环形缓冲；没填满一圈之前不标定 */
    push(block: Float32Array): void {
        for (let i = 0; i < block.length; i++) {
            this.buf[this.pos] = block[i];
            this.pos = (this.pos + 1) % this.n;
        }
        this.primed = true;
    }
    isPrimed(): boolean {
        return this.primed;
    }
    /** 每个频点的频率宽度 */
    binHz(): number {
        return this.sr / this.n;
    }
    /** 第 k 个频点的 dB 值 */
    dB(k: number): number {
        return k >= 0 && k < this.n / 2 ? this.db[k] : -60;
    }
    /** 算一帧谱：汉宁窗 → FFT → 取模 → 归一到 dB（-60 dB 封底） */
    compute(): void {
        const n: number = this.n;
        for (let i = 0; i < n; i++) {
            const idx: number = (this.pos + i) % n;
            this.re[i] = this.buf[idx] * this.win[i];
            this.im[i] = 0;
        }
        // 位反转置换
        let j: number = 0;
        for (let i = 1; i < n; i++) {
            let bit: number = n >> 1;
            while ((j & bit) !== 0) {
                j ^= bit;
                bit >>= 1;
            }
            j ^= bit;
            if (i < j) {
                const tr: number = this.re[i];
                this.re[i] = this.re[j];
                this.re[j] = tr;
                const ti: number = this.im[i];
                this.im[i] = this.im[j];
                this.im[j] = ti;
            }
        }
        // 蝶形
        for (let len = 2; len <= n; len <<= 1) {
            const ang: number = -2 * Math.PI / len;
            const wr: number = Math.cos(ang);
            const wi: number = Math.sin(ang);
            const half: number = len >> 1;
            for (let i = 0; i < n; i += len) {
                let cr: number = 1;
                let ci: number = 0;
                for (let k = 0; k < half; k++) {
                    const ar: number = this.re[i + k];
                    const ai: number = this.im[i + k];
                    const br: number = this.re[i + k + half];
                    const bi: number = this.im[i + k + half];
                    const tr: number = br * cr - bi * ci;
                    const ti: number = br * ci + bi * cr;
                    this.re[i + k] = ar + tr;
                    this.im[i + k] = ai + ti;
                    this.re[i + k + half] = ar - tr;
                    this.im[i + k + half] = ai - ti;
                    const ncr: number = cr * wr - ci * wi;
                    ci = cr * wi + ci * wr;
                    cr = ncr;
                }
            }
        }
        // 幅度 → dB
        let max: number = 1e-12;
        const half2: number = n / 2;
        for (let k = 1; k < half2; k++) {
            const m: number = Math.sqrt(this.re[k] * this.re[k] + this.im[k] * this.im[k]);
            this.db[k] = m;
            if (m > max) {
                max = m;
            }
        }
        for (let k = 1; k < half2; k++) {
            let d: number = 20 * Math.log10(this.db[k] / max);
            if (!(d > -60)) {
                d = -60;
            }
            if (d > 0) {
                d = 0;
            }
            this.db[k] = d;
        }
        this.db[0] = -60;
    }
    /** 在 [minHz, maxHz] 内找最强频点（抛物线插值只做一次，够准到 ±10 Hz） */
    peakHz(minHz: number, maxHz: number): number {
        const bh: number = this.binHz();
        const k0: number = Math.max(1, Math.floor(minHz / bh));
        const k1: number = Math.min(this.n / 2 - 2, Math.ceil(maxHz / bh));
        let best: number = k0;
        let bestV: number = -200;
        for (let k = k0; k <= k1; k++) {
            if (this.db[k] > bestV) {
                bestV = this.db[k];
                best = k;
            }
        }
        const a: number = this.db[best - 1];
        const b: number = this.db[best];
        const c: number = this.db[best + 1];
        const den: number = a - 2 * b + c;
        let off: number = 0;
        if (Math.abs(den) > 1e-6) {
            off = 0.5 * (a - c) / den;
            if (off > 0.5) {
                off = 0.5;
            }
            if (off < -0.5) {
                off = -0.5;
            }
        }
        return (best + off) * bh;
    }
    /** 峰值频点的 dB，用来判断"到底是真有个载频，还是只有底噪" */
    peakDb(minHz: number, maxHz: number): number {
        const bh: number = this.binHz();
        const k0: number = Math.max(1, Math.floor(minHz / bh));
        const k1: number = Math.min(this.n / 2 - 2, Math.ceil(maxHz / bh));
        let bestV: number = -200;
        for (let k = k0; k <= k1; k++) {
            if (this.db[k] > bestV) {
                bestV = this.db[k];
            }
        }
        return bestV;
    }
}
