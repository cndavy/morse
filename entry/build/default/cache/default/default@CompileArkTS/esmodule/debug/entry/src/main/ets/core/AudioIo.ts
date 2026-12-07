import audio from "@ohos:multimedia.audio";
import fs from "@ohos:file.fs";
import picker from "@ohos:file.picker";
import type { BusinessError } from "@ohos:base";
/**
 * 全局音频会话（并发模式）引用计数：
 * 用 AudioSession 把整体并发策略声明为 CONCURRENCY_MIX_WITH_OTHERS（与其他应用混音），
 * 配合每个 AudioRenderer 的 SHARE_MODE，保证本应用出声时不打断后台音乐/播客。
 * 这是"静音播放/提示音"场景推荐的共享焦点做法。
 */
let mixRefs: number = 0;
let mixMgr: audio.AudioSessionManager | null = null;
async function acquireMixSession(): Promise<void> {
    if (mixRefs === 0) {
        const mgr: audio.AudioSessionManager = audio.getAudioManager().getSessionManager();
        const strategy: audio.AudioSessionStrategy = {
            concurrencyMode: audio.AudioConcurrencyMode.CONCURRENCY_MIX_WITH_OTHERS
        };
        await mgr.activateAudioSession(strategy);
        mixMgr = mgr;
    }
    mixRefs++;
}
async function releaseMixSession(): Promise<void> {
    mixRefs = mixRefs > 0 ? mixRefs - 1 : 0;
    if (mixRefs === 0 && mixMgr !== null) {
        const mgr: audio.AudioSessionManager = mixMgr;
        mixMgr = null;
        try {
            await mgr.deactivateAudioSession();
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`deactivateAudioSession failed: ${err.code}`);
        }
    }
}
export class Player {
    private renderer: audio.AudioRenderer | null = null;
    private stopped: boolean = true;
    private sessionHeld: boolean = false;
    isPlaying(): boolean {
        return !this.stopped;
    }
    /** 播放 Float32 PCM；时序已内嵌在采样点里，不靠定时器 */
    async play(pcm: Float32Array, sr: number): Promise<void> {
        await this.stop();
        this.stopped = false;
        try {
            await acquireMixSession();
            this.sessionHeld = true;
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`activateAudioSession(mix) failed: ${err.code}`);
        }
        const opts: audio.AudioRendererOptions = {
            streamInfo: {
                samplingRate: sr === 44100 ? audio.AudioSamplingRate.SAMPLE_RATE_44100 :
                    audio.AudioSamplingRate.SAMPLE_RATE_48000,
                channels: audio.AudioChannel.CHANNEL_1,
                sampleFormat: audio.AudioSampleFormat.SAMPLE_FORMAT_S16LE,
                encodingType: audio.AudioEncodingType.ENCODING_TYPE_RAW
            },
            rendererInfo: {
                usage: audio.StreamUsage.STREAM_USAGE_MUSIC,
                rendererFlags: 0
            }
        };
        const r: audio.AudioRenderer = await audio.createAudioRenderer(opts);
        this.renderer = r;
        // 共享焦点：和后台正在放的音乐混音，不中断别人的播放（静音/短提示音场景的强制要求）
        try {
            await r.setInterruptMode(audio.InterruptMode.SHARE_MODE);
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`setInterruptMode(share) failed: ${err.code}`);
        }
        await r.start();
        const pcm16: Int16Array = new Int16Array(pcm.length);
        for (let i = 0; i < pcm.length; i++) {
            let v: number = pcm[i];
            v = v > 1 ? 1 : (v < -1 ? -1 : v);
            pcm16[i] = Math.round(v * 32767);
        }
        const bufSize: number = await r.getBufferSize();
        const chunkFrames: number = Math.max(Math.floor(bufSize / 2), 128);
        let offset: number = 0;
        while (offset < pcm16.length && !this.stopped) {
            const len: number = Math.min(chunkFrames, pcm16.length - offset);
            const chunk: Int16Array = pcm16.slice(offset, offset + len);
            await r.write(chunk.buffer as ArrayBuffer);
            offset += len;
        }
        // 留一点尾部时间让缓冲区播完
        await this.stop();
    }
    async stop(): Promise<void> {
        this.stopped = true;
        const r: audio.AudioRenderer | null = this.renderer;
        this.renderer = null;
        if (r !== null) {
            try {
                await r.stop();
                await r.release();
            }
            catch (e) {
                const err: BusinessError = e as BusinessError;
                console.warn(`stop renderer failed: ${err.code}`);
            }
        }
        if (this.sessionHeld) {
            this.sessionHeld = false;
            await releaseMixSession();
        }
    }
}
/**
 * 发报音（sidetone）：常驻一路 48 kHz 单声道输出流，按下只翻一个标志位，
 * 所以没有"每次按下都新建 AudioRenderer"那种几十毫秒的起流延迟。
 * 未按下时写静音，按下时写正弦；两端各做 2 ms 余弦斜坡，避免爆音。
 */
export class Sidetone {
    private r: audio.AudioRenderer | null = null;
    private alive: boolean = false;
    private sessionHeld: boolean = false;
    private gate: boolean = false;
    private gain: number = 0;
    private phase: number = 0;
    private freq: number = 700;
    private readonly sr: number = 48000;
    private readonly chunk: number = 480; // 一块 10 ms
    private readonly ramp: number = 96; // 2 ms 斜坡
    isRunning(): boolean {
        return this.alive;
    }
    setFreq(hz: number): void {
        if (hz >= 300 && hz <= 1500) {
            this.freq = hz;
        }
    }
    /**
     * 按下/松开：只翻标志，不新建流。
     * 同时切换"静音并发"标志：未按键时本流写的是 0 样本，按官方静音并发接口标记为静音，
     * 系统会把这段视为静音播放、不参与焦点抢占；按键出声时才解除静音按正常策略申请。
     */
    key(down: boolean): void {
        this.gate = down;
        const r: audio.AudioRenderer | null = this.r;
        if (r !== null) {
            try {
                r.setSilentModeAndMixWithOthers(!down);
            }
            catch (e) {
                const err: BusinessError = e as BusinessError;
                console.warn(`setSilentModeAndMixWithOthers failed: ${err.code}`);
            }
        }
    }
    async start(): Promise<void> {
        if (this.alive || this.r !== null) {
            return;
        }
        try {
            await acquireMixSession();
            this.sessionHeld = true;
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`activateAudioSession(mix) failed: ${err.code}`);
        }
        const opts: audio.AudioRendererOptions = {
            streamInfo: {
                samplingRate: audio.AudioSamplingRate.SAMPLE_RATE_48000,
                channels: audio.AudioChannel.CHANNEL_1,
                sampleFormat: audio.AudioSampleFormat.SAMPLE_FORMAT_S16LE,
                encodingType: audio.AudioEncodingType.ENCODING_TYPE_RAW
            },
            rendererInfo: {
                usage: audio.StreamUsage.STREAM_USAGE_MUSIC,
                rendererFlags: 0
            }
        };
        const r: audio.AudioRenderer = await audio.createAudioRenderer(opts);
        // 常驻的发报音流在未按下时只写 0，同样走共享焦点，避免打断用户正在听的音乐/播客
        try {
            await r.setInterruptMode(audio.InterruptMode.SHARE_MODE);
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`setInterruptMode(share) failed: ${err.code}`);
        }
        // 未按键期间的静默阶段标记为“静音 + 与他人混音”，这是官方推荐处理静音播放的接口
        try {
            r.setSilentModeAndMixWithOthers(true);
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`setSilentModeAndMixWithOthers(true) failed: ${err.code}`);
        }
        await r.start();
        this.r = r;
        this.alive = true;
        this.pump();
    }
    async stop(): Promise<void> {
        this.alive = false;
        this.gate = false;
        this.gain = 0;
        const r: audio.AudioRenderer | null = this.r;
        this.r = null;
        if (r !== null) {
            try {
                await r.stop();
                await r.release();
            }
            catch (e) {
                const err: BusinessError = e as BusinessError;
                console.warn(`stop sidetone failed: ${err.code}`);
            }
        }
        if (this.sessionHeld) {
            this.sessionHeld = false;
            await releaseMixSession();
        }
    }
    /** 持续喂流：写得太快就等一会儿，保证和真实播放速度对齐 */
    private async pump(): Promise<void> {
        let writtenMs: number = 0;
        const t0: number = Date.now();
        while (this.alive) {
            const r: audio.AudioRenderer | null = this.r;
            if (r === null) {
                break;
            }
            const buf: Int16Array = new Int16Array(this.chunk);
            const dp: number = 2 * Math.PI * this.freq / this.sr;
            const dg: number = 1 / this.ramp;
            const target: number = this.gate ? 1 : 0;
            for (let i = 0; i < this.chunk; i++) {
                if (this.gain < target) {
                    this.gain = Math.min(target, this.gain + dg);
                }
                else if (this.gain > target) {
                    this.gain = Math.max(target, this.gain - dg);
                }
                buf[i] = Math.round(Math.sin(this.phase) * 0.30 * this.gain * 32767);
                this.phase += dp;
                if (this.phase >= 2 * Math.PI) {
                    this.phase -= 2 * Math.PI;
                }
            }
            try {
                await r.write(buf.buffer as ArrayBuffer);
            }
            catch (e) {
                break;
            }
            writtenMs += 10;
            if (writtenMs - (Date.now() - t0) > 40) {
                await this.sleep(10);
            }
        }
    }
    private sleep(ms: number): Promise<void> {
        return new Promise<void>((resolve: () => void) => {
            setTimeout(() => {
                resolve();
            }, ms);
        });
    }
}
/** 麦克风采集（16 kHz 单声道 S16LE），回调里直接给 Float32 波形 */ export class MicCapture {
    private cap: audio.AudioCapturer | null = null;
    private running: boolean = false;
    isRunning(): boolean {
        return this.running;
    }
    async start(sr: number, onBlock: (mono: Float32Array) => void): Promise<void> {
        if (this.running) {
            return;
        }
        const rate: audio.AudioSamplingRate = sr === 48000 ?
            audio.AudioSamplingRate.SAMPLE_RATE_48000 :
            (sr === 44100 ? audio.AudioSamplingRate.SAMPLE_RATE_44100 : audio.AudioSamplingRate.SAMPLE_RATE_16000);
        const opts: audio.AudioCapturerOptions = {
            streamInfo: {
                samplingRate: rate,
                channels: audio.AudioChannel.CHANNEL_1,
                sampleFormat: audio.AudioSampleFormat.SAMPLE_FORMAT_S16LE,
                encodingType: audio.AudioEncodingType.ENCODING_TYPE_RAW
            },
            capturerInfo: {
                source: audio.SourceType.SOURCE_TYPE_MIC,
                capturerFlags: 0
            }
        };
        const c: audio.AudioCapturer = await audio.createAudioCapturer(opts);
        this.cap = c;
        c.on('readData', (buffer: ArrayBuffer) => {
            const i16: Int16Array = new Int16Array(buffer);
            const f: Float32Array = new Float32Array(i16.length);
            for (let i = 0; i < i16.length; i++) {
                f[i] = i16[i] / 32768;
            }
            onBlock(f);
        });
        await c.start();
        this.running = true;
    }
    async stop(): Promise<void> {
        this.running = false;
        const c: audio.AudioCapturer | null = this.cap;
        this.cap = null;
        if (c === null) {
            return;
        }
        try {
            c.off('readData');
            await c.stop();
            await c.release();
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.warn(`stop capturer failed: ${err.code}`);
        }
    }
}
/** 保存 WAV 到用户选择的位置；返回落盘路径/URI */
export async function saveWavFile(fileName: string, bytes: ArrayBuffer): Promise<string> {
    const viewPicker: picker.DocumentViewPicker = new picker.DocumentViewPicker();
    const opts: picker.DocumentSaveOptions = new picker.DocumentSaveOptions();
    opts.newFileNames = [fileName];
    const uris: string[] = await viewPicker.save(opts);
    if (uris.length === 0) {
        return '';
    }
    const file: fs.File = fs.openSync(uris[0], fs.OpenMode.READ_WRITE | fs.OpenMode.CREATE);
    fs.writeSync(file.fd, bytes);
    fs.closeSync(file);
    return uris[0];
}
/** 直接写到应用沙箱目录（便于 hdc 取回做诊断，不用弹选择器） */
export function saveWavToSandbox(dirPath: string, fileName: string, bytes: ArrayBuffer): string {
    const path: string = `${dirPath}/${fileName}`;
    const file: fs.File = fs.openSync(path, fs.OpenMode.READ_WRITE | fs.OpenMode.CREATE | fs.OpenMode.TRUNC);
    fs.writeSync(file.fd, bytes);
    fs.closeSync(file);
    return path;
}
/** 选择音频文件并读成 ArrayBuffer */
export async function pickAudioFile(): Promise<ArrayBuffer | null> {
    const viewPicker: picker.DocumentViewPicker = new picker.DocumentViewPicker();
    const opts: picker.DocumentSelectOptions = new picker.DocumentSelectOptions();
    opts.maxSelectNumber = 1;
    opts.fileSuffixFilters = ['.wav'];
    const uris: string[] = await viewPicker.select(opts);
    if (uris.length === 0) {
        return null;
    }
    const file: fs.File = fs.openSync(uris[0], fs.OpenMode.READ_ONLY);
    const size: number = fs.statSync(uris[0]).size;
    const buf: ArrayBuffer = new ArrayBuffer(size);
    fs.readSync(file.fd, buf);
    fs.closeSync(file);
    return buf;
}
