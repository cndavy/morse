import { unitMs } from "@bundle:com.han.morse/entry/ets/core/Morse";
import type { Element } from "@bundle:com.han.morse/entry/ets/core/Morse";
/** 生成 PCM（Float32，范围 -1..1） */
export function synthesizePcm(ev: Element[], wpm: number, toneHz: number, sr: number, riseMs: number = 5, jitter: number = 0): Float32Array {
    const u: number = unitMs(wpm) / 1000; // 秒/单位
    const rampLen: number = Math.floor(riseMs / 1000 * sr);
    // 先排时间轴（含可选抖动），再分配缓冲
    const starts: number[] = [];
    const lens: number[] = [];
    const ons: boolean[] = [];
    let t: number = 0;
    for (let i = 0; i < ev.length; i++) {
        let d: number = ev[i].units * u;
        if (jitter > 0) {
            d *= 1 + (Math.random() * 2 - 1) * jitter;
        }
        if (d < 0.01 * u) {
            d = 0.01 * u;
        }
        starts.push(t);
        lens.push(d);
        ons.push(ev[i].on);
        t += d;
    }
    const n: number = Math.floor((t + 0.05) * sr);
    const out: Float32Array = new Float32Array(n);
    const twoPi: number = Math.PI * 2;
    for (let i = 0; i < ev.length; i++) {
        if (!ons[i]) {
            continue;
        }
        const i0: number = Math.floor(starts[i] * sr);
        const i1: number = Math.min(Math.floor((starts[i] + lens[i]) * sr), n);
        for (let k = i0; k < i1; k++) {
            const tt: number = (k - i0) / sr;
            let v: number = Math.sin(twoPi * toneHz * tt);
            if (rampLen > 1) {
                const idx: number = k - i0;
                const tail: number = i1 - 1 - k;
                if (idx < rampLen) {
                    v *= 0.5 - 0.5 * Math.cos(Math.PI * idx / rampLen);
                }
                if (tail < rampLen) {
                    v *= 0.5 - 0.5 * Math.cos(Math.PI * tail / rampLen);
                }
            }
            out[k] += v;
        }
    }
    return out;
}
/** Float32 PCM → WAV 文件字节 */
export function pcmToWavBytes(pcm: Float32Array, sr: number): ArrayBuffer {
    const dataLen: number = pcm.length * 2;
    const buf: ArrayBuffer = new ArrayBuffer(44 + dataLen);
    const view: DataView = new DataView(buf);
    const writeStr = (offset: number, s: string): void => {
        for (let i = 0; i < s.length; i++) {
            view.setUint8(offset + i, s.charCodeAt(i));
        }
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataLen, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // fmt chunk size
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeStr(36, 'data');
    view.setUint32(40, dataLen, true);
    let off: number = 44;
    for (let i = 0; i < pcm.length; i++) {
        let v: number = pcm[i];
        v = v > 1 ? 1 : (v < -1 ? -1 : v);
        view.setInt16(off, Math.round(v * 32767), true);
        off += 2;
    }
    return buf;
}
export class AudioData {
    sr: number = 0;
    samples: Float32Array = new Float32Array(0);
}
/** WAV 字节 → 采样。支持 8/16/24/32-bit PCM 与 32-bit float，多声道取均值 */
export function wavBytesToAudio(buf: ArrayBuffer): AudioData | null {
    if (buf.byteLength < 44) {
        return null;
    }
    const view: DataView = new DataView(buf);
    const tag = (off: number): string => String.fromCharCode(view.getUint8(off), view.getUint8(off + 1), view.getUint8(off + 2), view.getUint8(off + 3));
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
        return null;
    }
    let pos: number = 12;
    let channels: number = 1;
    let bits: number = 16;
    let format: number = 1;
    let sr: number = 16000;
    let dataOff: number = -1;
    let dataLen: number = 0;
    while (pos + 8 <= buf.byteLength) {
        const id: string = tag(pos);
        const size: number = view.getUint32(pos + 4, true);
        const body: number = pos + 8;
        if (id === 'fmt ') {
            format = view.getUint16(body, true);
            channels = view.getUint16(body + 2, true);
            sr = view.getUint32(body + 4, true);
            bits = view.getUint16(body + 14, true);
        }
        else if (id === 'data') {
            dataOff = body;
            dataLen = Math.min(size, buf.byteLength - body);
        }
        pos = body + size + (size % 2);
    }
    if (dataOff < 0 || channels < 1) {
        return null;
    }
    const bytesPerSample: number = Math.floor(bits / 8);
    const frameCount: number = Math.floor(dataLen / (bytesPerSample * channels));
    const out: Float32Array = new Float32Array(frameCount);
    for (let f = 0; f < frameCount; f++) {
        let acc: number = 0;
        for (let c = 0; c < channels; c++) {
            const off: number = dataOff + (f * channels + c) * bytesPerSample;
            if (bits === 16) {
                acc += view.getInt16(off, true) / 32768;
            }
            else if (bits === 8) {
                acc += (view.getUint8(off) - 128) / 128;
            }
            else if (bits === 24) {
                const b0: number = view.getUint8(off);
                const b1: number = view.getUint8(off + 1);
                const b2: number = view.getInt8(off + 2);
                acc += (b2 * 65536 + b1 * 256 + b0) / 8388608;
            }
            else if (bits === 32 && format === 3) {
                acc += view.getFloat32(off, true);
            }
            else {
                acc += view.getInt32(off, true) / 2147483648;
            }
        }
        out[f] = acc / channels;
    }
    const res: AudioData = new AudioData();
    res.sr = sr;
    res.samples = out;
    return res;
}
/** 线性重采样到目标采样率 */
export function resample(input: Float32Array, srIn: number, srOut: number): Float32Array {
    if (srIn === srOut || input.length === 0) {
        return input;
    }
    const ratio: number = srIn / srOut;
    const n: number = Math.floor(input.length / ratio);
    const out: Float32Array = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x: number = i * ratio;
        const i0: number = Math.floor(x);
        const i1: number = i0 + 1 < input.length ? i0 + 1 : i0;
        const f: number = x - i0;
        out[i] = input[i0] * (1 - f) + input[i1] * f;
    }
    return out;
}
