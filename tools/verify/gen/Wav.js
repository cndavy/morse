"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resample = exports.wavBytesToAudio = exports.AudioData = exports.pcmToWavBytes = exports.synthesizePcm = void 0;
/**
 * 摩尔斯音频合成 + WAV 编解码（16-bit PCM 单声道）
 * 关键点：时序完全由事件表决定，播放时是按采样点排好的 PCM，所以码速精确、不依赖定时器精度。
 */
const Morse_1 = require("./Morse");
/** 生成 PCM（Float32，范围 -1..1） */
function synthesizePcm(ev, wpm, toneHz, sr, riseMs = 5, jitter = 0) {
    const u = (0, Morse_1.unitMs)(wpm) / 1000; // 秒/单位
    const rampLen = Math.floor(riseMs / 1000 * sr);
    // 先排时间轴（含可选抖动），再分配缓冲
    const starts = [];
    const lens = [];
    const ons = [];
    let t = 0;
    for (let i = 0; i < ev.length; i++) {
        let d = ev[i].units * u;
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
    const n = Math.floor((t + 0.05) * sr);
    const out = new Float32Array(n);
    const twoPi = Math.PI * 2;
    for (let i = 0; i < ev.length; i++) {
        if (!ons[i]) {
            continue;
        }
        const i0 = Math.floor(starts[i] * sr);
        const i1 = Math.min(Math.floor((starts[i] + lens[i]) * sr), n);
        for (let k = i0; k < i1; k++) {
            const tt = (k - i0) / sr;
            let v = Math.sin(twoPi * toneHz * tt);
            if (rampLen > 1) {
                const idx = k - i0;
                const tail = i1 - 1 - k;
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
exports.synthesizePcm = synthesizePcm;
/** Float32 PCM → WAV 文件字节 */
function pcmToWavBytes(pcm, sr) {
    const dataLen = pcm.length * 2;
    const buf = new ArrayBuffer(44 + dataLen);
    const view = new DataView(buf);
    const writeStr = (offset, s) => {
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
    let off = 44;
    for (let i = 0; i < pcm.length; i++) {
        let v = pcm[i];
        v = v > 1 ? 1 : (v < -1 ? -1 : v);
        view.setInt16(off, Math.round(v * 32767), true);
        off += 2;
    }
    return buf;
}
exports.pcmToWavBytes = pcmToWavBytes;
class AudioData {
    constructor() {
        this.sr = 0;
        this.samples = new Float32Array(0);
    }
}
exports.AudioData = AudioData;
/** WAV 字节 → 采样。支持 8/16/24/32-bit PCM 与 32-bit float，多声道取均值 */
function wavBytesToAudio(buf) {
    if (buf.byteLength < 44) {
        return null;
    }
    const view = new DataView(buf);
    const tag = (off) => String.fromCharCode(view.getUint8(off), view.getUint8(off + 1), view.getUint8(off + 2), view.getUint8(off + 3));
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
        return null;
    }
    let pos = 12;
    let channels = 1;
    let bits = 16;
    let format = 1;
    let sr = 16000;
    let dataOff = -1;
    let dataLen = 0;
    while (pos + 8 <= buf.byteLength) {
        const id = tag(pos);
        const size = view.getUint32(pos + 4, true);
        const body = pos + 8;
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
    const bytesPerSample = Math.floor(bits / 8);
    const frameCount = Math.floor(dataLen / (bytesPerSample * channels));
    const out = new Float32Array(frameCount);
    for (let f = 0; f < frameCount; f++) {
        let acc = 0;
        for (let c = 0; c < channels; c++) {
            const off = dataOff + (f * channels + c) * bytesPerSample;
            if (bits === 16) {
                acc += view.getInt16(off, true) / 32768;
            }
            else if (bits === 8) {
                acc += (view.getUint8(off) - 128) / 128;
            }
            else if (bits === 24) {
                const b0 = view.getUint8(off);
                const b1 = view.getUint8(off + 1);
                const b2 = view.getInt8(off + 2);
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
    const res = new AudioData();
    res.sr = sr;
    res.samples = out;
    return res;
}
exports.wavBytesToAudio = wavBytesToAudio;
/** 线性重采样到目标采样率 */
function resample(input, srIn, srOut) {
    if (srIn === srOut || input.length === 0) {
        return input;
    }
    const ratio = srIn / srOut;
    const n = Math.floor(input.length / ratio);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = i * ratio;
        const i0 = Math.floor(x);
        const i1 = i0 + 1 < input.length ? i0 + 1 : i0;
        const f = x - i0;
        out[i] = input[i0] * (1 - f) + input[i1] * f;
    }
    return out;
}
exports.resample = resample;
