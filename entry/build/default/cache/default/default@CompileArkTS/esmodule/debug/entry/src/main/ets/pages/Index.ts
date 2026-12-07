if (!("finalizeConstruction" in ViewPU.prototype)) {
    Reflect.set(ViewPU.prototype, "finalizeConstruction", () => { });
}
interface Index_Params {
    text?: string;
    wpm?: number;
    toneHz?: number;
    playing?: boolean;
    busy?: boolean;
    decoded?: string;
    decodeInfo?: string;
    keyWpm?: number;
    keyCode?: string;
    keyChar?: string;
    keyText?: string;
    keyDown?: boolean;
    keyClock?: number;
    keyMode?: number;
    pressMs?: number;
    keyHint?: string;
    keyTone?: boolean;
    keyToneHz?: number;
    tabIdx?: number;
    micOn?: boolean;
    liveText?: string;
    liveInfo?: string;
    livePattern?: string;
    liveChar?: string;
    liveLevel?: number;
    specPeakHz?: number;
    lockOn?: boolean;
    lockHzNum?: number;
    lockHzText?: string;
    lockBw?: number;
    helpImgW?: number;
    helpImgH?: number;
    win?: window.Window | null;
    sizeCb?: ((size: window.Size) => void) | null;
    panBaseX?: number;
    panBaseHz?: number;
    mic?: MicCapture;
    stream?: StreamDecoder;
    spec?: Spectrum;
    specCtx?: CanvasRenderingContext2D;
    SPEC_H?: number;
    SPEC_F0?: number;
    SPEC_F1?: number;
    SPEC_PAD_L?: number;
    SPEC_PAD_R?: number;
    liveTimer?: number;
    liveScroller?: Scroller;
    lastLiveLen?: number;
    treeH?: number;
    treeStepY?: number;
    TREE_GAP?: number;
    treeCtx?: CanvasRenderingContext2D;
    treeMap?: Map<string, string>;
    keyer?: Keyer;
    sidetone?: Sidetone;
    pipTimer?: number;
    pressStart?: number;
    tickTimer?: number;
    player?: Player;
    recChunks?: Float32Array[];
    recSamples?: number;
    recMaxSamples?: number;
    liveLogTick?: number;
    letters?: MorseRow[];
    digits?: MorseRow[];
    puncts?: MorseRow[];
    prosigns?: MorseRow[];
    wpms?: WpmRow[];
}
import promptAction from "@ohos:promptAction";
import window from "@ohos:window";
import type { BusinessError } from "@ohos:base";
import { encodeText, toPatternText, totalDurationMs, letterRows, digitRows, punctRows, prosignRows, wpmRows } from "@bundle:com.han.morse/entry/ets/core/Morse";
import type { MorseRow, WpmRow } from "@bundle:com.han.morse/entry/ets/core/Morse";
import { synthesizePcm, pcmToWavBytes, wavBytesToAudio } from "@bundle:com.han.morse/entry/ets/core/Wav";
import type { AudioData } from "@bundle:com.han.morse/entry/ets/core/Wav";
import { decodeAudio } from "@bundle:com.han.morse/entry/ets/core/Decoder";
import type { DecodeResult } from "@bundle:com.han.morse/entry/ets/core/Decoder";
import { StreamDecoder } from "@bundle:com.han.morse/entry/ets/core/StreamDecoder";
import type { StreamStats } from "@bundle:com.han.morse/entry/ets/core/StreamDecoder";
import { Spectrum } from "@bundle:com.han.morse/entry/ets/core/Fft";
import { Keyer, classifyPress, pressThreshold, GapMode } from "@bundle:com.han.morse/entry/ets/core/Keyer";
import type { Commit } from "@bundle:com.han.morse/entry/ets/core/Keyer";
import { Player, MicCapture, Sidetone, saveWavFile, pickAudioFile, saveWavToSandbox } from "@bundle:com.han.morse/entry/ets/core/AudioIo";
import abilityAccessCtrl from "@ohos:abilityAccessCtrl";
import type common from "@ohos:app.ability.common";
import type { Permissions } from "@ohos:abilityAccessCtrl";
const OUT_SR: number = 48000;
class Index extends ViewPU {
    constructor(parent, params, __localStorage, elmtId = -1, paramsLambda = undefined, extraInfo) {
        super(parent, __localStorage, elmtId, extraInfo);
        if (typeof paramsLambda === "function") {
            this.paramsGenerator_ = paramsLambda;
        }
        this.__text = new ObservedPropertySimplePU('CQ CQ DE BG4JTY', this, "text");
        this.__wpm = new ObservedPropertySimplePU(20, this, "wpm");
        this.__toneHz = new ObservedPropertySimplePU(750, this, "toneHz");
        this.__playing = new ObservedPropertySimplePU(false, this, "playing");
        this.__busy = new ObservedPropertySimplePU(false, this, "busy");
        this.__decoded = new ObservedPropertySimplePU('', this, "decoded");
        this.__decodeInfo = new ObservedPropertySimplePU('', this, "decodeInfo");
        this.__keyWpm = new ObservedPropertySimplePU(12, this, "keyWpm");
        this.__keyCode = new ObservedPropertySimplePU('', this, "keyCode");
        this.__keyChar = new ObservedPropertySimplePU('?', this, "keyChar");
        this.__keyText = new ObservedPropertySimplePU('', this, "keyText");
        this.__keyDown = new ObservedPropertySimplePU(false, this, "keyDown");
        this.__keyClock = new ObservedPropertySimplePU(0, this, "keyClock");
        this.__keyMode = new ObservedPropertySimplePU(0, this, "keyMode");
        this.__pressMs = new ObservedPropertySimplePU(0, this, "pressMs");
        this.__keyHint = new ObservedPropertySimplePU('', this, "keyHint");
        this.__keyTone = new ObservedPropertySimplePU(true, this, "keyTone");
        this.__keyToneHz = new ObservedPropertySimplePU(700, this, "keyToneHz");
        this.__tabIdx = new ObservedPropertySimplePU(0, this, "tabIdx");
        this.__micOn = new ObservedPropertySimplePU(false, this, "micOn");
        this.__liveText = new ObservedPropertySimplePU('', this, "liveText");
        this.__liveInfo = new ObservedPropertySimplePU('', this, "liveInfo");
        this.__livePattern = new ObservedPropertySimplePU('', this, "livePattern");
        this.__liveChar = new ObservedPropertySimplePU('?', this, "liveChar");
        this.__liveLevel = new ObservedPropertySimplePU(0, this, "liveLevel");
        this.__specPeakHz = new ObservedPropertySimplePU(0, this, "specPeakHz");
        this.__lockOn = new ObservedPropertySimplePU(false, this, "lockOn");
        this.__lockHzNum = new ObservedPropertySimplePU(0, this, "lockHzNum");
        this.__lockHzText = new ObservedPropertySimplePU('', this, "lockHzText");
        this.__lockBw = new ObservedPropertySimplePU(90, this, "lockBw");
        this.__helpImgW = new ObservedPropertySimplePU(208, this, "helpImgW");
        this.__helpImgH = new ObservedPropertySimplePU(190, this, "helpImgH");
        this.win = null;
        this.sizeCb = null;
        this.panBaseX = 0;
        this.panBaseHz = 0;
        this.mic = new MicCapture();
        this.stream = new StreamDecoder(16000);
        this.spec = new Spectrum(16000, 512);
        this.specCtx = new CanvasRenderingContext2D(new RenderingContextSettings(true));
        this.SPEC_H = 132;
        this.SPEC_F0 = 300;
        this.SPEC_F1 = 1500;
        this.SPEC_PAD_L = 6;
        this.SPEC_PAD_R = 6;
        this.liveTimer = -1;
        this.liveScroller = new Scroller();
        this.lastLiveLen = 0;
        this.__treeH = new ObservedPropertySimplePU(300, this, "treeH");
        this.treeStepY = 46;
        this.TREE_GAP = 18;
        this.treeCtx = new CanvasRenderingContext2D(new RenderingContextSettings(true));
        this.treeMap = new Map<string, string>();
        this.keyer = new Keyer(12);
        this.sidetone = new Sidetone();
        this.pipTimer = -1;
        this.pressStart = 0;
        this.tickTimer = -1;
        this.player = new Player();
        this.recChunks = [];
        this.recSamples = 0;
        this.recMaxSamples = 16000 * 15;
        this.liveLogTick = 0;
        this.letters = letterRows();
        this.digits = digitRows();
        this.puncts = punctRows();
        this.prosigns = prosignRows();
        this.wpms = wpmRows();
        this.setInitiallyProvidedValue(params);
        this.finalizeConstruction();
    }
    setInitiallyProvidedValue(params: Index_Params) {
        if (params.text !== undefined) {
            this.text = params.text;
        }
        if (params.wpm !== undefined) {
            this.wpm = params.wpm;
        }
        if (params.toneHz !== undefined) {
            this.toneHz = params.toneHz;
        }
        if (params.playing !== undefined) {
            this.playing = params.playing;
        }
        if (params.busy !== undefined) {
            this.busy = params.busy;
        }
        if (params.decoded !== undefined) {
            this.decoded = params.decoded;
        }
        if (params.decodeInfo !== undefined) {
            this.decodeInfo = params.decodeInfo;
        }
        if (params.keyWpm !== undefined) {
            this.keyWpm = params.keyWpm;
        }
        if (params.keyCode !== undefined) {
            this.keyCode = params.keyCode;
        }
        if (params.keyChar !== undefined) {
            this.keyChar = params.keyChar;
        }
        if (params.keyText !== undefined) {
            this.keyText = params.keyText;
        }
        if (params.keyDown !== undefined) {
            this.keyDown = params.keyDown;
        }
        if (params.keyClock !== undefined) {
            this.keyClock = params.keyClock;
        }
        if (params.keyMode !== undefined) {
            this.keyMode = params.keyMode;
        }
        if (params.pressMs !== undefined) {
            this.pressMs = params.pressMs;
        }
        if (params.keyHint !== undefined) {
            this.keyHint = params.keyHint;
        }
        if (params.keyTone !== undefined) {
            this.keyTone = params.keyTone;
        }
        if (params.keyToneHz !== undefined) {
            this.keyToneHz = params.keyToneHz;
        }
        if (params.tabIdx !== undefined) {
            this.tabIdx = params.tabIdx;
        }
        if (params.micOn !== undefined) {
            this.micOn = params.micOn;
        }
        if (params.liveText !== undefined) {
            this.liveText = params.liveText;
        }
        if (params.liveInfo !== undefined) {
            this.liveInfo = params.liveInfo;
        }
        if (params.livePattern !== undefined) {
            this.livePattern = params.livePattern;
        }
        if (params.liveChar !== undefined) {
            this.liveChar = params.liveChar;
        }
        if (params.liveLevel !== undefined) {
            this.liveLevel = params.liveLevel;
        }
        if (params.specPeakHz !== undefined) {
            this.specPeakHz = params.specPeakHz;
        }
        if (params.lockOn !== undefined) {
            this.lockOn = params.lockOn;
        }
        if (params.lockHzNum !== undefined) {
            this.lockHzNum = params.lockHzNum;
        }
        if (params.lockHzText !== undefined) {
            this.lockHzText = params.lockHzText;
        }
        if (params.lockBw !== undefined) {
            this.lockBw = params.lockBw;
        }
        if (params.helpImgW !== undefined) {
            this.helpImgW = params.helpImgW;
        }
        if (params.helpImgH !== undefined) {
            this.helpImgH = params.helpImgH;
        }
        if (params.win !== undefined) {
            this.win = params.win;
        }
        if (params.sizeCb !== undefined) {
            this.sizeCb = params.sizeCb;
        }
        if (params.panBaseX !== undefined) {
            this.panBaseX = params.panBaseX;
        }
        if (params.panBaseHz !== undefined) {
            this.panBaseHz = params.panBaseHz;
        }
        if (params.mic !== undefined) {
            this.mic = params.mic;
        }
        if (params.stream !== undefined) {
            this.stream = params.stream;
        }
        if (params.spec !== undefined) {
            this.spec = params.spec;
        }
        if (params.specCtx !== undefined) {
            this.specCtx = params.specCtx;
        }
        if (params.SPEC_H !== undefined) {
            this.SPEC_H = params.SPEC_H;
        }
        if (params.SPEC_F0 !== undefined) {
            this.SPEC_F0 = params.SPEC_F0;
        }
        if (params.SPEC_F1 !== undefined) {
            this.SPEC_F1 = params.SPEC_F1;
        }
        if (params.SPEC_PAD_L !== undefined) {
            this.SPEC_PAD_L = params.SPEC_PAD_L;
        }
        if (params.SPEC_PAD_R !== undefined) {
            this.SPEC_PAD_R = params.SPEC_PAD_R;
        }
        if (params.liveTimer !== undefined) {
            this.liveTimer = params.liveTimer;
        }
        if (params.liveScroller !== undefined) {
            this.liveScroller = params.liveScroller;
        }
        if (params.lastLiveLen !== undefined) {
            this.lastLiveLen = params.lastLiveLen;
        }
        if (params.treeH !== undefined) {
            this.treeH = params.treeH;
        }
        if (params.treeStepY !== undefined) {
            this.treeStepY = params.treeStepY;
        }
        if (params.TREE_GAP !== undefined) {
            this.TREE_GAP = params.TREE_GAP;
        }
        if (params.treeCtx !== undefined) {
            this.treeCtx = params.treeCtx;
        }
        if (params.treeMap !== undefined) {
            this.treeMap = params.treeMap;
        }
        if (params.keyer !== undefined) {
            this.keyer = params.keyer;
        }
        if (params.sidetone !== undefined) {
            this.sidetone = params.sidetone;
        }
        if (params.pipTimer !== undefined) {
            this.pipTimer = params.pipTimer;
        }
        if (params.pressStart !== undefined) {
            this.pressStart = params.pressStart;
        }
        if (params.tickTimer !== undefined) {
            this.tickTimer = params.tickTimer;
        }
        if (params.player !== undefined) {
            this.player = params.player;
        }
        if (params.recChunks !== undefined) {
            this.recChunks = params.recChunks;
        }
        if (params.recSamples !== undefined) {
            this.recSamples = params.recSamples;
        }
        if (params.recMaxSamples !== undefined) {
            this.recMaxSamples = params.recMaxSamples;
        }
        if (params.liveLogTick !== undefined) {
            this.liveLogTick = params.liveLogTick;
        }
        if (params.letters !== undefined) {
            this.letters = params.letters;
        }
        if (params.digits !== undefined) {
            this.digits = params.digits;
        }
        if (params.puncts !== undefined) {
            this.puncts = params.puncts;
        }
        if (params.prosigns !== undefined) {
            this.prosigns = params.prosigns;
        }
        if (params.wpms !== undefined) {
            this.wpms = params.wpms;
        }
    }
    updateStateVars(params: Index_Params) {
    }
    purgeVariableDependenciesOnElmtId(rmElmtId) {
        this.__text.purgeDependencyOnElmtId(rmElmtId);
        this.__wpm.purgeDependencyOnElmtId(rmElmtId);
        this.__toneHz.purgeDependencyOnElmtId(rmElmtId);
        this.__playing.purgeDependencyOnElmtId(rmElmtId);
        this.__busy.purgeDependencyOnElmtId(rmElmtId);
        this.__decoded.purgeDependencyOnElmtId(rmElmtId);
        this.__decodeInfo.purgeDependencyOnElmtId(rmElmtId);
        this.__keyWpm.purgeDependencyOnElmtId(rmElmtId);
        this.__keyCode.purgeDependencyOnElmtId(rmElmtId);
        this.__keyChar.purgeDependencyOnElmtId(rmElmtId);
        this.__keyText.purgeDependencyOnElmtId(rmElmtId);
        this.__keyDown.purgeDependencyOnElmtId(rmElmtId);
        this.__keyClock.purgeDependencyOnElmtId(rmElmtId);
        this.__keyMode.purgeDependencyOnElmtId(rmElmtId);
        this.__pressMs.purgeDependencyOnElmtId(rmElmtId);
        this.__keyHint.purgeDependencyOnElmtId(rmElmtId);
        this.__keyTone.purgeDependencyOnElmtId(rmElmtId);
        this.__keyToneHz.purgeDependencyOnElmtId(rmElmtId);
        this.__tabIdx.purgeDependencyOnElmtId(rmElmtId);
        this.__micOn.purgeDependencyOnElmtId(rmElmtId);
        this.__liveText.purgeDependencyOnElmtId(rmElmtId);
        this.__liveInfo.purgeDependencyOnElmtId(rmElmtId);
        this.__livePattern.purgeDependencyOnElmtId(rmElmtId);
        this.__liveChar.purgeDependencyOnElmtId(rmElmtId);
        this.__liveLevel.purgeDependencyOnElmtId(rmElmtId);
        this.__specPeakHz.purgeDependencyOnElmtId(rmElmtId);
        this.__lockOn.purgeDependencyOnElmtId(rmElmtId);
        this.__lockHzNum.purgeDependencyOnElmtId(rmElmtId);
        this.__lockHzText.purgeDependencyOnElmtId(rmElmtId);
        this.__lockBw.purgeDependencyOnElmtId(rmElmtId);
        this.__helpImgW.purgeDependencyOnElmtId(rmElmtId);
        this.__helpImgH.purgeDependencyOnElmtId(rmElmtId);
        this.__treeH.purgeDependencyOnElmtId(rmElmtId);
    }
    aboutToBeDeleted() {
        this.__text.aboutToBeDeleted();
        this.__wpm.aboutToBeDeleted();
        this.__toneHz.aboutToBeDeleted();
        this.__playing.aboutToBeDeleted();
        this.__busy.aboutToBeDeleted();
        this.__decoded.aboutToBeDeleted();
        this.__decodeInfo.aboutToBeDeleted();
        this.__keyWpm.aboutToBeDeleted();
        this.__keyCode.aboutToBeDeleted();
        this.__keyChar.aboutToBeDeleted();
        this.__keyText.aboutToBeDeleted();
        this.__keyDown.aboutToBeDeleted();
        this.__keyClock.aboutToBeDeleted();
        this.__keyMode.aboutToBeDeleted();
        this.__pressMs.aboutToBeDeleted();
        this.__keyHint.aboutToBeDeleted();
        this.__keyTone.aboutToBeDeleted();
        this.__keyToneHz.aboutToBeDeleted();
        this.__tabIdx.aboutToBeDeleted();
        this.__micOn.aboutToBeDeleted();
        this.__liveText.aboutToBeDeleted();
        this.__liveInfo.aboutToBeDeleted();
        this.__livePattern.aboutToBeDeleted();
        this.__liveChar.aboutToBeDeleted();
        this.__liveLevel.aboutToBeDeleted();
        this.__specPeakHz.aboutToBeDeleted();
        this.__lockOn.aboutToBeDeleted();
        this.__lockHzNum.aboutToBeDeleted();
        this.__lockHzText.aboutToBeDeleted();
        this.__lockBw.aboutToBeDeleted();
        this.__helpImgW.aboutToBeDeleted();
        this.__helpImgH.aboutToBeDeleted();
        this.__treeH.aboutToBeDeleted();
        SubscriberManager.Get().delete(this.id__());
        this.aboutToBeDeletedInternal();
    }
    private __text: ObservedPropertySimplePU<string>;
    get text() {
        return this.__text.get();
    }
    set text(newValue: string) {
        this.__text.set(newValue);
    }
    private __wpm: ObservedPropertySimplePU<number>;
    get wpm() {
        return this.__wpm.get();
    }
    set wpm(newValue: number) {
        this.__wpm.set(newValue);
    }
    private __toneHz: ObservedPropertySimplePU<number>;
    get toneHz() {
        return this.__toneHz.get();
    }
    set toneHz(newValue: number) {
        this.__toneHz.set(newValue);
    }
    private __playing: ObservedPropertySimplePU<boolean>;
    get playing() {
        return this.__playing.get();
    }
    set playing(newValue: boolean) {
        this.__playing.set(newValue);
    }
    private __busy: ObservedPropertySimplePU<boolean>;
    get busy() {
        return this.__busy.get();
    }
    set busy(newValue: boolean) {
        this.__busy.set(newValue);
    }
    private __decoded: ObservedPropertySimplePU<string>;
    get decoded() {
        return this.__decoded.get();
    }
    set decoded(newValue: string) {
        this.__decoded.set(newValue);
    }
    private __decodeInfo: ObservedPropertySimplePU<string>;
    get decodeInfo() {
        return this.__decodeInfo.get();
    }
    set decodeInfo(newValue: string) {
        this.__decodeInfo.set(newValue);
    }
    private __keyWpm: ObservedPropertySimplePU<number>;
    get keyWpm() {
        return this.__keyWpm.get();
    }
    set keyWpm(newValue: number) {
        this.__keyWpm.set(newValue);
    }
    private __keyCode: ObservedPropertySimplePU<string>;
    get keyCode() {
        return this.__keyCode.get();
    }
    set keyCode(newValue: string) {
        this.__keyCode.set(newValue);
    }
    private __keyChar: ObservedPropertySimplePU<string>;
    get keyChar() {
        return this.__keyChar.get();
    }
    set keyChar(newValue: string) {
        this.__keyChar.set(newValue);
    }
    private __keyText: ObservedPropertySimplePU<string>;
    get keyText() {
        return this.__keyText.get();
    }
    set keyText(newValue: string) {
        this.__keyText.set(newValue);
    }
    private __keyDown: ObservedPropertySimplePU<boolean>;
    get keyDown() {
        return this.__keyDown.get();
    }
    set keyDown(newValue: boolean) {
        this.__keyDown.set(newValue);
    }
    private __keyClock: ObservedPropertySimplePU<number>;
    get keyClock() {
        return this.__keyClock.get();
    }
    set keyClock(newValue: number) {
        this.__keyClock.set(newValue);
    }
    private __keyMode: ObservedPropertySimplePU<number>;
    get keyMode() {
        return this.__keyMode.get();
    }
    set keyMode(newValue: number) {
        this.__keyMode.set(newValue);
    }
    private __pressMs: ObservedPropertySimplePU<number>;
    get pressMs() {
        return this.__pressMs.get();
    }
    set pressMs(newValue: number) {
        this.__pressMs.set(newValue);
    }
    private __keyHint: ObservedPropertySimplePU<string>;
    get keyHint() {
        return this.__keyHint.get();
    }
    set keyHint(newValue: string) {
        this.__keyHint.set(newValue);
    }
    private __keyTone: ObservedPropertySimplePU<boolean>;
    get keyTone() {
        return this.__keyTone.get();
    }
    set keyTone(newValue: boolean) {
        this.__keyTone.set(newValue);
    }
    private __keyToneHz: ObservedPropertySimplePU<number>;
    get keyToneHz() {
        return this.__keyToneHz.get();
    }
    set keyToneHz(newValue: number) {
        this.__keyToneHz.set(newValue);
    }
    private __tabIdx: ObservedPropertySimplePU<number>;
    get tabIdx() {
        return this.__tabIdx.get();
    }
    set tabIdx(newValue: number) {
        this.__tabIdx.set(newValue);
    }
    private __micOn: ObservedPropertySimplePU<boolean>;
    get micOn() {
        return this.__micOn.get();
    }
    set micOn(newValue: boolean) {
        this.__micOn.set(newValue);
    }
    private __liveText: ObservedPropertySimplePU<string>;
    get liveText() {
        return this.__liveText.get();
    }
    set liveText(newValue: string) {
        this.__liveText.set(newValue);
    }
    private __liveInfo: ObservedPropertySimplePU<string>;
    get liveInfo() {
        return this.__liveInfo.get();
    }
    set liveInfo(newValue: string) {
        this.__liveInfo.set(newValue);
    }
    private __livePattern: ObservedPropertySimplePU<string>;
    get livePattern() {
        return this.__livePattern.get();
    }
    set livePattern(newValue: string) {
        this.__livePattern.set(newValue);
    }
    private __liveChar: ObservedPropertySimplePU<string>;
    get liveChar() {
        return this.__liveChar.get();
    }
    set liveChar(newValue: string) {
        this.__liveChar.set(newValue);
    }
    private __liveLevel: ObservedPropertySimplePU<number>;
    get liveLevel() {
        return this.__liveLevel.get();
    }
    set liveLevel(newValue: number) {
        this.__liveLevel.set(newValue);
    }
    private __specPeakHz: ObservedPropertySimplePU<number>;
    get specPeakHz() {
        return this.__specPeakHz.get();
    }
    set specPeakHz(newValue: number) {
        this.__specPeakHz.set(newValue);
    }
    private __lockOn: ObservedPropertySimplePU<boolean>;
    get lockOn() {
        return this.__lockOn.get();
    }
    set lockOn(newValue: boolean) {
        this.__lockOn.set(newValue);
    }
    private __lockHzNum: ObservedPropertySimplePU<number>;
    get lockHzNum() {
        return this.__lockHzNum.get();
    }
    set lockHzNum(newValue: number) {
        this.__lockHzNum.set(newValue);
    }
    private __lockHzText: ObservedPropertySimplePU<string>;
    get lockHzText() {
        return this.__lockHzText.get();
    }
    set lockHzText(newValue: string) {
        this.__lockHzText.set(newValue);
    }
    private __lockBw: ObservedPropertySimplePU<number>; // 锁定后的通带宽度（Hz）
    get lockBw() {
        return this.__lockBw.get();
    }
    set lockBw(newValue: number) {
        this.__lockBw.set(newValue);
    }
    // 帮助页实物图：按窗口高度自适应尺寸，避免宽屏/折叠屏上图片占比过高
    private __helpImgW: ObservedPropertySimplePU<number>;
    get helpImgW() {
        return this.__helpImgW.get();
    }
    set helpImgW(newValue: number) {
        this.__helpImgW.set(newValue);
    }
    private __helpImgH: ObservedPropertySimplePU<number>;
    get helpImgH() {
        return this.__helpImgH.get();
    }
    set helpImgH(newValue: number) {
        this.__helpImgH.set(newValue);
    }
    // 窗口尺寸监听（旋转 / 折叠展开 / 分屏 / 自由窗口）
    private win: window.Window | null;
    private sizeCb: ((size: window.Size) => void) | null;
    private panBaseX: number;
    private panBaseHz: number;
    private mic: MicCapture;
    private stream: StreamDecoder;
    private spec: Spectrum;
    private specCtx: CanvasRenderingContext2D;
    private readonly SPEC_H: number;
    private readonly SPEC_F0: number;
    private readonly SPEC_F1: number;
    private readonly SPEC_PAD_L: number;
    private readonly SPEC_PAD_R: number;
    private liveTimer: number;
    private liveScroller: Scroller;
    private lastLiveLen: number;
    // 摩尔斯树：Canvas 绘制，坐标单位与布局同为 vp
    // 摩尔斯树：高度按窗口高度自适应（上限 28% 屏高），层间距跟着压缩
    private __treeH: ObservedPropertySimplePU<number>;
    get treeH() {
        return this.__treeH.get();
    }
    set treeH(newValue: number) {
        this.__treeH.set(newValue);
    }
    private treeStepY: number;
    private readonly TREE_GAP: number;
    private treeCtx: CanvasRenderingContext2D;
    private treeMap: Map<string, string>;
    private keyer: Keyer;
    private sidetone: Sidetone;
    private pipTimer: number;
    private pressStart: number;
    private tickTimer: number;
    private player: Player;
    private recChunks: Float32Array[]; // 实时监听期间同步留一份原始录音，用于诊断
    private recSamples: number;
    private readonly recMaxSamples: number;
    private liveLogTick: number;
    private letters: MorseRow[];
    private digits: MorseRow[];
    private puncts: MorseRow[];
    private prosigns: MorseRow[];
    private wpms: WpmRow[];
    aboutToAppear(): void {
        for (let i = 0; i < this.letters.length; i++) {
            this.treeMap.set(this.letters[i].code, this.letters[i].ch);
        }
        for (let i = 0; i < this.digits.length; i++) {
            this.treeMap.set(this.digits[i].code, this.digits[i].ch);
        }
        // 第 4 层这 4 个槽位是扩展字母，只在树上标字（编码/解码表仍是 A–Z + 0–9）
        this.treeMap.set('.-.-', 'Ä');
        this.treeMap.set('---.', 'Ö');
        this.treeMap.set('..--', 'Ü');
        this.treeMap.set('----', 'CH');
        this.syncKeyer();
        this.fitHelpImage();
        this.tickTimer = setInterval(() => {
            const c: Commit | null = this.keyer.tick(40);
            if (this.keyDown) {
                this.pressMs = Date.now() - this.pressStart;
            }
            if (c !== null) {
                this.syncKeyer();
            }
        }, 40);
    }
    aboutToDisappear(): void {
        if (this.tickTimer >= 0) {
            clearInterval(this.tickTimer);
            this.tickTimer = -1;
        }
        if (this.win !== null && this.sizeCb !== null) {
            try {
                this.win.off('windowSizeChange', this.sizeCb);
            }
            catch (e) {
                const err: BusinessError = e as BusinessError;
                console.warn(`off windowSizeChange failed: ${err.code}`);
            }
            this.sizeCb = null;
        }
        this.sidetone.stop();
    }
    /**
     * 帮助页实物图 + 摩尔斯树画布的自适应尺寸：
     * - 实物图最大高度不超过窗口高度的 28%，窄屏等比缩小，宽屏不放大超过 208vp；
     * - 树画布同样压在 28% 屏高以内（上下图文要求 ≤1/3，留余量），层间距随之压缩。
     * 同时监听窗口尺寸变化（旋转、折叠/展开、分屏、自由窗口拖拽），重新计算并重绘。
     */
    private fitHelpImage(): void {
        window.getLastWindow(getContext(this)).then((win: window.Window) => {
            this.win = win;
            this.applySizes(px2vp(win.getWindowProperties().windowRect.height));
            this.sizeCb = (size: window.Size) => {
                this.applySizes(px2vp(size.height));
            };
            win.on('windowSizeChange', this.sizeCb);
        }).catch((e: BusinessError) => {
            console.warn(`fitHelpImage failed: ${e.code}`);
        });
    }
    /** 按窗口高度（vp）算出实物图与树画布的尺寸，并触发一次重绘 */
    private applySizes(vh: number): void {
        if (vh <= 0) {
            return;
        }
        const maxH: number = vh * 0.28;
        this.helpImgH = maxH < 190 ? Math.round(maxH) : 190;
        this.helpImgW = Math.round(this.helpImgH * 208 / 190);
        const maxTree: number = Math.floor(vh * 0.28);
        this.treeH = maxTree < 300 ? maxTree : 300;
        this.treeStepY = Math.max(24, 46 * (this.treeH / 300));
        setTimeout(() => {
            this.drawTree();
            this.drawSpectrum();
        }, 0);
    }
    /** 只有停在「手发报」页、且开了发报音时，才让 sidetone 常驻：省电，也不跟实时页抢音频 */
    private syncTone(): void {
        this.sidetone.setFreq(this.keyToneHz);
        if (this.tabIdx === 1 && this.keyTone) {
            this.sidetone.start().catch((e: BusinessError) => {
                console.warn(`sidetone start failed: ${e.code}`);
            });
        }
        else {
            this.sidetone.stop();
        }
    }
    /** 点 · / — 按钮时给一声 80 ms 的短音，当确认音 */
    private pip(): void {
        if (!this.keyTone || this.tabIdx !== 1) {
            return;
        }
        this.sidetone.key(true);
        if (this.pipTimer >= 0) {
            clearTimeout(this.pipTimer);
        }
        this.pipTimer = setTimeout(() => {
            this.sidetone.key(false);
            this.pipTimer = -1;
        }, 80);
    }
    private syncKeyer(): void {
        this.keyCode = this.keyer.code();
        this.keyChar = this.keyer.currentChar();
        this.keyText = this.keyer.text();
        this.keyHint = `${this.keyer.gapHint()} · 按住 ${pressThreshold(this.keyer.unit).toFixed(0)} ms 以上算划`;
        this.drawTree();
    }
    /** 第 level 层第 idx 个节点的码元（0 位走 '.'，1 位走 '-'，高位在前） */
    private treeCode(level: number, idx: number): string {
        let code: string = '';
        for (let b = level - 1; b >= 0; b--) {
            code += (((idx >> b) & 1) === 0 ? '.' : '-');
        }
        return code;
    }
    private seg(x1: number, y1: number, x2: number, y2: number, color: string, lineW: number): void {
        const c: CanvasRenderingContext2D = this.treeCtx;
        c.strokeStyle = color;
        c.lineWidth = lineW;
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
    }
    /**
     * 节点位置（相对中心接线点的偏移）：没有根灯，左右镜像。
     * '.' 一侧在左：'.' 只往左走、'-' 只往下走；'-' 一侧在右：'-' 只往右走、'.' 只往下走。
     * 第一步只跨 TREE_GAP（让两棵子树靠拢），之后逐层减半，保证 `.-`（A）和 `-.`（N）不重合。
     */
    private treePos(code: string): number[] {
        const w: number = this.treeCtx.width;
        const a1: number = w > 0 ? (w / 2 - 24 - this.TREE_GAP) / 1.875 : 70;
        let x: number = 0;
        let y: number = 0;
        const dotSide: boolean = code.length > 0 && code.charAt(0) === '.';
        for (let k = 0; k < code.length; k++) {
            const sym: string = code.charAt(k);
            const step: number = k === 0 ? this.TREE_GAP : a1 * Math.pow(0.5, k - 1);
            if (dotSide) {
                if (sym === '.') {
                    x -= step;
                }
                else {
                    y += this.treeStepY;
                }
            }
            else {
                if (sym === '-') {
                    x += step;
                }
                else {
                    y += this.treeStepY;
                }
            }
        }
        return [x, y];
    }
    /**
     * 摩尔斯树（正交射线式，左右镜像，不画根灯）：中心是一个接线点，'.' 一侧向左、'-' 一侧向右。
     * 5 层：1-4 层是字母，第 5 层是数字。没有对应字符的码元（如 '----'、空的 5 码元组合）不画灯也不标字。
     */
    private drawTree(): void {
        const c: CanvasRenderingContext2D = this.treeCtx;
        const w: number = c.width;
        if (w === undefined || w <= 0) {
            return;
        }
        c.clearRect(0, 0, w, this.treeH);
        const LV: number = 5;
        const cx: number = w / 2;
        const y0: number = 34;
        const active: string = this.keyCode;
        // 位置全部算好。第 5 层的叶子如果码表里没有字符，整颗都不出现：不发灯、不连线
        const codes: string[] = [];
        const chars: string[] = [];
        const xs: number[] = [];
        const ys: number[] = [];
        for (let L = 1; L <= LV; L++) {
            const n: number = 1 << L;
            for (let i = 0; i < n; i++) {
                const code: string = this.treeCode(L, i);
                const g: string | undefined = this.treeMap.get(code);
                const ch: string = g === undefined ? '' : g; // 允许 CH 这种两字符标签
                if (L === LV && ch.length === 0) {
                    continue;
                }
                const p: number[] = this.treePos(code);
                codes.push(code);
                chars.push(ch);
                xs.push(cx + p[0]);
                ys.push(y0 + p[1]);
            }
        }
        // 错层：同一排里离中心越远的节点越往下让一档，越靠两边挤得越开（随画布高度等比缩放）
        const SAG: number = 9 * (this.treeH / 300);
        const rawY: number[] = ys.slice();
        for (let k = 0; k < codes.length; k++) {
            let rank: number = 0;
            const dxk: number = Math.abs(xs[k] - cx);
            for (let j = 0; j < codes.length; j++) {
                if (j === k || Math.abs(rawY[j] - rawY[k]) > 0.5) {
                    continue;
                }
                if (Math.abs(xs[j] - cx) < dxk - 0.5) {
                    rank++;
                }
            }
            ys[k] += SAG * rank;
        }
        // 父节点坐标查表：错层以后父子不再同一水平线，得按各自落点接线
        const posMap: Map<string, number[]> = new Map<string, number[]>();
        for (let k = 0; k < codes.length; k++) {
            posMap.set(codes[k], [xs[k], ys[k]]);
        }
        // 1) 布线：先横走、再竖落，每段都只有水平或垂直；第 1 层从中心接线点出发
        for (let k = 0; k < codes.length; k++) {
            const code: string = codes[k];
            const par: string = code.length > 1 ? code.substring(0, code.length - 1) : '';
            const pp: number[] = par.length > 0 && posMap.has(par) ? posMap.get(par)! : [cx, y0];
            const px: number = pp[0];
            const py: number = pp[1];
            const onPath: boolean = active.length >= code.length && active.startsWith(code);
            const col: string = onPath ? '#FFC020' : '#3A3F46';
            const lw: number = onPath ? 2 : 1.2;
            if (Math.abs(py - ys[k]) < 1) {
                this.seg(px, py, xs[k], ys[k], col, lw);
            }
            else {
                this.seg(px, py, xs[k], py, col, lw);
                this.seg(xs[k], py, xs[k], ys[k], col, lw);
            }
        }
        // 中心接线点：不是灯，只是个焊点
        c.fillStyle = '#8B9099';
        c.beginPath();
        c.arc(cx, y0, 2.5, 0, Math.PI * 2);
        c.fill();
        // 2) 灯全部画出来（码表里没有字符的也画，只是不标字），否则线路会断一截
        for (let k = 0; k < codes.length; k++) {
            const ch: string = chars[k];
            const code: string = codes[k];
            const L: number = code.length;
            const xc: number = xs[k];
            const yc: number = ys[k];
            const isActive: boolean = code === active;
            const onPath: boolean = active.length > code.length && active.startsWith(code);
            const r: number = L === 1 ? 8 : (L === 2 ? 7 : (L === 3 ? 5.5 : (L === 4 ? 4.5 : 3.5)));
            const fill: string = isActive ? '#FFD54A' : (onPath ? '#8A6A10' : '#2A2E35');
            const stroke: string = isActive ? '#FFEB99' : (onPath ? '#FFC020' : '#7A828C');
            const last: string = code.charAt(code.length - 1);
            this.nodeShape(xc, yc, r, last === '.', fill, stroke);
            if (ch.length > 0 && xc > 10 && xc < w - 14) {
                // 同一排里下一个灯太近就挪位置：4-5 层画到灯的右下方，并且上下交错
                let gap: number = 999;
                for (let j = 0; j < codes.length; j++) {
                    if (j === k || Math.abs(ys[j] - yc) > 1) {
                        continue;
                    }
                    const dx: number = xs[j] - xc;
                    if (dx > 0 && dx < gap) {
                        gap = dx;
                    }
                }
                this.setFont(c, L >= 4 ? 10 : 13);
                c.fillStyle = isActive ? '#FFEB99' : '#FFC020';
                if (gap >= 22) {
                    c.fillText(ch, xc + r + 4, yc + 5);
                }
                else if (L >= 4) {
                    let rank: number = 0;
                    for (let j = 0; j < codes.length; j++) {
                        if (j !== k && Math.abs(ys[j] - yc) <= 1 && xs[j] < xc) {
                            rank++;
                        }
                    }
                    const off: number = (rank % 2 === 0) ? 11 : 20;
                    c.fillText(ch, xc + r + 2, yc + r + off);
                }
                else {
                    c.fillText(ch, xc - ch.length * 3.6, yc - r - 8);
                }
            }
        }
        this.setFont(c, 10);
        c.fillStyle = '#8B9099';
        c.fillText(active.length > 0 ? `已走 ${active.length} 步` : '待发报', 8, 16);
    }
    /** Canvas 的 font 只认物理 px，这里把 vp 换算过去，避免字小到看不清 */
    private setFont(c: CanvasRenderingContext2D, sizeVp: number): void {
        const px: number = Math.round(vp2px(sizeVp));
        c.font = `${px}px sans-serif`;
    }
    /** 圆 = 点分支，方 = 划分支 */
    private nodeShape(cx: number, cy: number, r: number, round: boolean, fill: string, stroke: string): void {
        const c: CanvasRenderingContext2D = this.treeCtx;
        c.lineWidth = 1.4;
        c.fillStyle = fill;
        c.strokeStyle = stroke;
        c.beginPath();
        if (round) {
            c.arc(cx, cy, r, 0, Math.PI * 2);
        }
        else {
            c.rect(cx - r, cy - r, r * 2, r * 2);
        }
        c.fill();
        c.stroke();
    }
    private addElement(sym: string): void {
        this.keyer.pushElement(sym);
        this.syncKeyer();
    }
    private patternPretty(code: string): string {
        let s: string = '';
        for (let i = 0; i < code.length; i++) {
            s += code.charAt(i) === '.' ? '·' : '—';
        }
        return s;
    }
    private async startRealtime(): Promise<void> {
        this.busy = true;
        try {
            const ctx: common.UIAbilityContext = getContext(this) as common.UIAbilityContext;
            const at: abilityAccessCtrl.AtManager = abilityAccessCtrl.createAtManager();
            const perms: Permissions[] = ['ohos.permission.MICROPHONE'];
            const res = await at.requestPermissionsFromUser(ctx, perms);
            if (res.authResults.length === 0 || res.authResults[0] !== 0) {
                this.toast('没有麦克风权限，无法实时解码');
                this.busy = false;
                return;
            }
            this.stream.reset();
            this.liveText = '';
            this.recChunks = [];
            this.recSamples = 0;
            await this.mic.start(16000, (block: Float32Array) => {
                this.stream.push(block); // 回调里只做计算，不碰 UI 状态
                this.spec.push(block);
                this.pushRec(block);
            });
            this.micOn = true;
            this.liveTimer = setInterval(() => { this.refreshLive(); }, 100);
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            this.toast(`启动监听失败: ${err.message}`);
            this.micOn = false;
        }
        this.busy = false;
    }
    private async stopRealtime(): Promise<void> {
        if (this.liveTimer >= 0) {
            clearInterval(this.liveTimer);
            this.liveTimer = -1;
        }
        this.micOn = false;
        await this.mic.stop();
        this.stream.flush();
        this.refreshLive();
    }
    private refreshLive(): void {
        this.liveText = this.stream.getText();
        const st: StreamStats = this.stream.stats();
        this.livePattern = st.pattern;
        this.liveChar = st.char;
        this.liveLevel = st.level;
        this.liveInfo = `${st.wpm.toFixed(0)} WPM · ${st.toneHz.toFixed(0)} Hz`;
        if (this.micOn && this.spec.isPrimed()) {
            this.spec.compute();
            const pk: number = this.spec.peakHz(this.SPEC_F0, this.SPEC_F1);
            // 峰值得明显高出这一帧的最强分量才算"有载频"，否则只是噪声起伏
            this.specPeakHz = this.spec.peakDb(this.SPEC_F0, this.SPEC_F1) > -7 ? pk : 0;
            this.drawSpectrum();
        }
        // 有新字就自动滚到底，方便盯最新的解码结果
        if (this.liveText.length !== this.lastLiveLen) {
            this.lastLiveLen = this.liveText.length;
            if (this.micOn) {
                this.liveScroller.scrollEdge(Edge.Bottom);
            }
        }
        // 每秒打一行诊断：电平/比值/噪声底/标记数。真机上用 hdc hilog 抓这一段就能定位问题
        this.liveLogTick++;
        if (this.liveLogTick % 10 === 0) {
            console.info(`[morse-live] lvl=${st.level.toFixed(3)} ratio=${st.ratio.toFixed(1)} ` +
                `floor=${st.floor.toExponential(2)} peak=${st.peak.toExponential(2)} ` +
                `marks=${st.marks} u=${st.unitMs.toFixed(0)} chars=${this.liveText.length} rej=${st.rej}`);
        }
    }
    private specSeg(x1: number, y1: number, x2: number, y2: number, color: string, lw: number): void {
        const c: CanvasRenderingContext2D = this.specCtx;
        c.beginPath();
        c.strokeStyle = color;
        c.lineWidth = lw;
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
    }
    /** 画实时频谱：300–1500 Hz 线性横轴，0…-60 dB 纵轴；黄色柱是明显高于底噪的分量 */
    private drawSpectrum(): void {
        const c: CanvasRenderingContext2D = this.specCtx;
        const w: number = c.width;
        if (w === undefined || w <= 0) {
            return;
        }
        const H: number = this.SPEC_H;
        c.clearRect(0, 0, w, H);
        c.fillStyle = '#0E1116';
        c.fillRect(0, 0, w, H);
        const padL: number = this.SPEC_PAD_L;
        const padR: number = this.SPEC_PAD_R;
        const padT: number = 8;
        const padB: number = 18;
        const plotW: number = w - padL - padR;
        const plotH: number = H - padT - padB;
        const bh: number = this.spec.binHz();
        const f0: number = this.SPEC_F0;
        const f1: number = this.SPEC_F1;
        // 频率刻度
        const ticks: number[] = [400, 800, 1200];
        for (let i = 0; i < ticks.length; i++) {
            const x: number = padL + plotW * (ticks[i] - f0) / (f1 - f0);
            this.specSeg(x, padT, x, padT + plotH, '#1E242C', 1);
            this.setFont(c, 9);
            c.fillStyle = '#8B9099';
            c.fillText(`${ticks[i]}`, x - 8, H - 5);
        }
        // 电平刻度 -12 / -24 / -36 / -48 dB
        const dbs: number[] = [-12, -24, -36, -48];
        for (let i = 0; i < dbs.length; i++) {
            const y: number = padT + plotH * (-dbs[i]) / 60;
            this.specSeg(padL, y, w - padR, y, '#1A1F26', 1);
        }
        // 频谱柱
        const k0: number = Math.max(1, Math.floor(f0 / bh));
        const k1: number = Math.min(this.spec.n / 2 - 2, Math.ceil(f1 / bh));
        const nb: number = k1 - k0 + 1;
        const bw: number = plotW / nb;
        for (let k = k0; k <= k1; k++) {
            const d: number = this.spec.dB(k);
            let v: number = (d + 60) / 60;
            if (v < 0) {
                v = 0;
            }
            if (v > 1) {
                v = 1;
            }
            const x: number = padL + bw * (k - k0);
            const hgt: number = plotH * v;
            c.fillStyle = d > -18 ? '#FFC020' : '#3F6E4A';
            c.fillRect(x + 0.5, padT + plotH - hgt, Math.max(1, bw - 1), hgt);
        }
        // 锁定的那一格：淡黄底 + 竖线，一眼看出"只让它进来"。
        // 底宽按当前通带画，切 60/150/240 时能直接看到滤波器变多宽
        const lk: number = this.lockOn ? this.lockHzNum : 0;
        if (lk > 0) {
            const lx: number = padL + plotW * (lk - f0) / (f1 - f0);
            const halfPx: number = plotW * (this.lockBw / 2) / (f1 - f0);
            c.fillStyle = 'rgba(255,192,32,0.12)';
            c.fillRect(lx - halfPx, padT, halfPx * 2, plotH);
            this.specSeg(lx - halfPx, padT, lx - halfPx, padT + plotH, '#8A6A10', 1);
            this.specSeg(lx + halfPx, padT, lx + halfPx, padT + plotH, '#8A6A10', 1);
            this.specSeg(lx, padT, lx, padT + plotH, '#FFC020', 1);
        }
        // 峰值标记
        if (this.specPeakHz > 0) {
            const px: number = padL + plotW * (this.specPeakHz - f0) / (f1 - f0);
            this.specSeg(px, padT, px, padT + plotH, '#FFEB99', 1.5);
            this.setFont(c, 10);
            c.fillStyle = '#FFEB99';
            c.fillText(`${Math.round(this.specPeakHz)} Hz`, Math.min(px + 4, w - 46), padT + 10);
        }
    }
    /** 锁定/解锁峰值载频：锁定后解码只用一个窄带滤波器，邻频干扰进不来 */
    private toggleLock(): void {
        if (this.lockOn) {
            this.stream.setLockHz(0);
            this.lockOn = false;
            this.lockHzNum = 0;
            this.lockHzText = '';
            this.livePattern = '';
            this.drawSpectrum();
            return;
        }
        if (this.specPeakHz <= 0) {
            this.toast('还没测到明显载频，先发几下电键再锁定');
            return;
        }
        this.applyLock(this.specPeakHz);
    }
    /** 设定锁定频率（会顺手把锁定打开）：拖频谱、改输入框、锁峰值都走这一个入口 */
    private applyLock(hz: number): void {
        let f: number = Math.round(hz / 5) * 5; // 取到 5 Hz，拖动时不至于每像素都重建滤波器
        if (f < 300) {
            f = 300;
        }
        if (f > 1500) {
            f = 1500;
        }
        this.lockOn = true;
        this.lockHzNum = f;
        this.lockHzText = `${f}`;
        if (this.stream.lockHz() !== f) {
            this.stream.setLockHz(f);
        }
        this.drawSpectrum();
    }
    /** 切换锁定后的通带宽度：60 最窄（抗邻频）→ 240 最宽（容音调漂移） */
    private applyLockBw(bw: number): void {
        if (this.lockBw === bw) {
            return;
        }
        this.lockBw = bw;
        this.stream.setLockBw(bw);
        this.drawSpectrum();
    }
    /** 输入框提交：解析失败就退回当前锁定值 */
    private applyLockText(): void {
        const v: number = Number.parseInt(this.lockHzText, 10);
        if (!(v > 0)) {
            this.lockHzText = `${this.lockHzNum}`;
            return;
        }
        this.applyLock(v);
    }
    /** 频谱上按住拖动：横坐标换算成频率，实时改锁定线 */
    private setLockFromX(x: number): void {
        const w: number = this.specCtx.width;
        if (w === undefined || w <= 0) {
            return;
        }
        const plotW: number = w - this.SPEC_PAD_L - this.SPEC_PAD_R;
        if (plotW <= 1) {
            return;
        }
        const t: number = (x - this.SPEC_PAD_L) / plotW;
        const hz: number = this.SPEC_F0 + t * (this.SPEC_F1 - this.SPEC_F0);
        this.applyLock(hz);
    }
    private pushRec(b: Float32Array): void {
        this.recChunks.push(b);
        this.recSamples += b.length;
        while (this.recSamples > this.recMaxSamples && this.recChunks.length > 1) {
            const old: Float32Array = this.recChunks.shift() as Float32Array;
            this.recSamples -= old.length;
        }
    }
    /** 把最近这段麦克风原始数据写到沙箱，供 adb/hdc 取回分析 */
    private saveDiagWav(): void {
        if (this.recSamples === 0) {
            this.toast('还没有录到音频，先点「开始监听」');
            return;
        }
        const all: Float32Array = new Float32Array(this.recSamples);
        let off: number = 0;
        for (let i = 0; i < this.recChunks.length; i++) {
            all.set(this.recChunks[i], off);
            off += this.recChunks[i].length;
        }
        try {
            const ctx: common.UIAbilityContext = getContext(this) as common.UIAbilityContext;
            const bytes: ArrayBuffer = pcmToWavBytes(all, 16000);
            const p: string = saveWavToSandbox(ctx.filesDir, 'live_diag.wav', bytes);
            console.info(`[morse-live] saved ${p} samples=${all.length}`);
            this.toast(`已保存 ${(all.length / 16000).toFixed(1)} 秒录音`);
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            console.error(`[morse-live] save failed ${err.message}`);
            this.toast(`保存失败: ${err.message}`);
        }
    }
    private toast(msg: string): void {
        promptAction.showToast({ message: msg, duration: 2000 });
    }
    async doPlay(): Promise<void> {
        if (this.playing) {
            await this.player.stop();
            this.playing = false;
            return;
        }
        const pcm: Float32Array = synthesizePcm(encodeText(this.text), this.wpm, this.toneHz, OUT_SR);
        this.playing = true;
        try {
            await this.player.play(pcm, OUT_SR);
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            this.toast(`播放失败: ${err.message}`);
        }
        this.playing = false;
    }
    async doExport(): Promise<void> {
        this.busy = true;
        try {
            const pcm: Float32Array = synthesizePcm(encodeText(this.text), this.wpm, this.toneHz, OUT_SR);
            const bytes: ArrayBuffer = pcmToWavBytes(pcm, OUT_SR);
            const path: string = await saveWavFile(`morse_${this.wpm}wpm_${this.toneHz}hz.wav`, bytes);
            this.toast(path.length > 0 ? '已导出 WAV' : '已取消导出');
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            this.toast(`导出失败: ${err.message}`);
        }
        this.busy = false;
    }
    async doDecodeFile(): Promise<void> {
        this.busy = true;
        this.decoded = '';
        this.decodeInfo = '';
        try {
            const buf: ArrayBuffer | null = await pickAudioFile();
            if (buf === null) {
                this.busy = false;
                return;
            }
            const audioData: AudioData | null = wavBytesToAudio(buf);
            if (audioData === null) {
                this.toast('不是能识别的 WAV（支持 8/16/24/32-bit PCM）');
                this.busy = false;
                return;
            }
            const res: DecodeResult = decodeAudio(audioData.samples, audioData.sr);
            if (!res.ok) {
                this.toast('没检测到有效的摩尔斯码元');
                this.busy = false;
                return;
            }
            this.decoded = res.text;
            this.decodeInfo = `估计码速 ${res.wpm.toFixed(1)} WPM · 载频 ${res.toneHz.toFixed(0)} Hz · ` +
                `单位 ${res.unitMs.toFixed(1)} ms · 码元 ${res.segments} 段`;
        }
        catch (e) {
            const err: BusinessError = e as BusinessError;
            this.toast(`解码失败: ${err.message}`);
        }
        this.busy = false;
    }
    encodePane(parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 8 });
            Column.padding({ left: 12, right: 12, top: 8, bottom: 12 });
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('文本 → 摩尔斯电码');
            Text.fontSize(14);
            Text.fontColor('#4B5563');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // 输入框给足高度，下面再用等高的输出框，标压缩到最小
            TextArea.create({ text: this.text, placeholder: '输入要发送的文本（ASCII）' });
            // 输入框给足高度，下面再用等高的输出框，标压缩到最小
            TextArea.height(140);
            // 输入框给足高度，下面再用等高的输出框，标压缩到最小
            TextArea.fontSize(15);
            // 输入框给足高度，下面再用等高的输出框，标压缩到最小
            TextArea.backgroundColor('#F3F4F6');
            // 输入框给足高度，下面再用等高的输出框，标压缩到最小
            TextArea.borderRadius(8);
            // 输入框给足高度，下面再用等高的输出框，标压缩到最小
            TextArea.onChange((v: string) => { this.text = v; });
        }, TextArea);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.create();
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.height(140);
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.width('100%');
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.backgroundColor('#F3F4F6');
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.borderRadius(8);
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.scrollBar(BarState.Auto);
            // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
            Scroll.edgeEffect(EdgeEffect.Spring);
        }, Scroll);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(toPatternText(this.text));
            Text.fontSize(15);
            Text.fontFamily('monospace');
            Text.width('100%');
            Text.padding(10);
        }, Text);
        Text.pop();
        // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
        Scroll.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('码速');
            Text.fontSize(13);
            Text.width(40);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Slider.create({ value: this.wpm, min: 5, max: 60, step: 1 });
            Slider.layoutWeight(1);
            Slider.onChange((v: number) => { this.wpm = Math.round(v); });
        }, Slider);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(`${this.wpm} WPM`);
            Text.fontSize(13);
            Text.width(66);
            Text.textAlign(TextAlign.End);
        }, Text);
        Text.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('音调');
            Text.fontSize(13);
            Text.width(40);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Slider.create({ value: this.toneHz, min: 400, max: 1100, step: 10 });
            Slider.layoutWeight(1);
            Slider.onChange((v: number) => { this.toneHz = Math.round(v); });
        }, Slider);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(`${this.toneHz} Hz`);
            Text.fontSize(13);
            Text.width(66);
            Text.textAlign(TextAlign.End);
        }, Text);
        Text.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(`时长约 ${(totalDurationMs(encodeText(this.text), this.wpm) / 1000).toFixed(1)} 秒`);
            Text.fontSize(12);
            Text.fontColor('#4B5563');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 12 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel(this.playing ? '停止' : '播放');
            Button.layoutWeight(1);
            Button.type(ButtonType.Capsule);
            Button.backgroundColor(this.playing ? '#DC2626' : '#2563EB');
            Button.onClick(() => { this.doPlay(); });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('导出 WAV');
            Button.layoutWeight(1);
            Button.type(ButtonType.Capsule);
            Button.backgroundColor('#111827');
            Button.enabled(!this.busy);
            Button.onClick(() => { this.doExport(); });
        }, Button);
        Button.pop();
        Row.pop();
        Column.pop();
    }
    decodePane(parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 14 });
            Column.padding(16);
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('音频 → 文本');
            Text.fontSize(16);
            Text.fontWeight(FontWeight.Medium);
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('选一个 WAV（8k/16k/44.1k/48k、单双声道均可）。解码用 DSP + 自适应门限，' +
                '对噪声和手键抖动有专门的修断点、单位聚类逻辑。实时麦克风解码在「实时」页。');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel(this.busy ? '处理中…' : '选择 WAV 并解码');
            Button.width('100%');
            Button.type(ButtonType.Capsule);
            Button.backgroundColor('#2563EB');
            Button.enabled(!this.busy);
            Button.onClick(() => { this.doDecodeFile(); });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.decoded.length > 0) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Column.create({ space: 8 });
                        Column.width('100%');
                    }, Column);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('转写结果');
                        Text.fontSize(13);
                        Text.fontColor('#4B5563');
                        Text.width('100%');
                    }, Text);
                    Text.pop();
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(this.decoded);
                        Text.fontSize(18);
                        Text.fontFamily('monospace');
                        Text.width('100%');
                        Text.padding(12);
                        Text.backgroundColor('#F3F4F6');
                        Text.borderRadius(8);
                    }, Text);
                    Text.pop();
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(this.decodeInfo);
                        Text.fontSize(12);
                        Text.fontColor('#4B5563');
                        Text.width('100%');
                    }, Text);
                    Text.pop();
                    Column.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                });
            }
        }, If);
        If.pop();
        Column.pop();
    }
    /**
     * 实时麦克风解码：从「解码」页独立出来。
     * 文本区放在最上面、固定高度 + 滚动条，新内容到达时自动滚到底，
     * 下面的按钮和状态不再把文本挤出屏幕。
     */
    livePane(parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 12 });
            Column.padding(16);
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('实时麦克风解码');
            Text.fontSize(16);
            Text.fontWeight(FontWeight.Medium);
            Text.layoutWeight(1);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.micOn) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Circle.create();
                        Circle.width(8);
                        Circle.height(8);
                        Circle.fill('#DC2626');
                    }, Circle);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('监听中');
                        Text.fontSize(12);
                        Text.fontColor('#DC2626');
                    }, Text);
                    Text.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                });
            }
        }, If);
        If.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.create(this.liveScroller);
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.width('100%');
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.height(220);
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.padding(12);
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.backgroundColor('#F0FDF4');
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.borderRadius(10);
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.scrollBar(BarState.On);
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.scrollBarColor('#9CA3AF');
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.scrollBarWidth(4);
            // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
            Scroll.edgeEffect(EdgeEffect.Spring);
        }, Scroll);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.liveText.length > 0 ? this.liveText : '点「开始监听」，收到电码后文字会出现在这里');
            Text.fontSize(20);
            Text.fontFamily('monospace');
            Text.lineHeight(30);
            Text.width('100%');
            Text.align(Alignment.TopStart);
            Text.fontColor(this.liveText.length > 0 ? '#111827' : '#5B6470');
        }, Text);
        Text.pop();
        // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
        Scroll.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
            Row.height(28);
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.micOn && this.livePattern.length > 0) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('正在收');
                        Text.fontSize(12);
                        Text.fontColor('#4B5563');
                    }, Text);
                    Text.pop();
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(this.livePattern);
                        Text.fontSize(20);
                        Text.fontFamily('monospace');
                        Text.fontColor('#111827');
                    }, Text);
                    Text.pop();
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(`→ ${this.liveChar}`);
                        Text.fontSize(16);
                        Text.fontColor('#2563EB');
                    }, Text);
                    Text.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(this.liveInfo.length > 0 ? this.liveInfo : '等待信号…');
                        Text.fontSize(12);
                        Text.fontColor('#5B6470');
                    }, Text);
                    Text.pop();
                });
            }
        }, If);
        If.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.micOn) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Column.create();
                        Column.width('100%');
                        Column.height(6);
                        Column.borderRadius(3);
                        Column.backgroundColor('#E5E7EB');
                    }, Column);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Row.create();
                        Row.width(`${Math.round(this.liveLevel * 100)}%`);
                        Row.height(6);
                        Row.borderRadius(3);
                        Row.backgroundColor(this.liveLevel > 0.5 ? '#16A34A' : '#94A3B8');
                    }, Row);
                    Row.pop();
                    Column.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                });
            }
        }, If);
        If.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 10 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel(this.micOn ? '停止监听' : '开始监听');
            Button.layoutWeight(1);
            Button.type(ButtonType.Capsule);
            Button.backgroundColor(this.micOn ? '#DC2626' : '#111827');
            Button.enabled(!this.busy);
            Button.onClick(() => {
                if (this.micOn) {
                    this.stopRealtime();
                }
                else {
                    this.startRealtime();
                }
            });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('清空');
            Button.layoutWeight(1);
            Button.type(ButtonType.Capsule);
            Button.backgroundColor('#F3F4F6');
            Button.fontColor('#4B5563');
            Button.onClick(() => {
                this.stream.reset();
                this.liveText = '';
                this.liveInfo = '';
                this.livePattern = '';
                this.lastLiveLen = 0;
            });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('存诊断录音');
            Button.layoutWeight(1);
            Button.type(ButtonType.Capsule);
            Button.backgroundColor('#F3F4F6');
            Button.fontColor('#4B5563');
            Button.onClick(() => { this.saveDiagWav(); });
        }, Button);
        Button.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // ---- 实时频谱：512 点 FFT（16 kHz 下 31.25 Hz/格），只画 300–1500 Hz
            Row.create({ space: 8 });
            // ---- 实时频谱：512 点 FFT（16 kHz 下 31.25 Hz/格），只画 300–1500 Hz
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('声音频谱');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
            Text.layoutWeight(1);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.lockOn) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        TextInput.create({ text: { value: this.lockHzText, changeEvent: newValue => { this.lockHzText = newValue; } }, placeholder: 'Hz' });
                        TextInput.type(InputType.Number);
                        TextInput.width(72);
                        TextInput.height(30);
                        TextInput.fontSize(13);
                        TextInput.padding({ left: 8, right: 8 });
                        TextInput.backgroundColor('#F3F4F6');
                        TextInput.borderRadius(8);
                        TextInput.enterKeyType(EnterKeyType.Done);
                        TextInput.onChange((v: string) => {
                            this.lockHzText = v;
                            const n: number = Number.parseInt(v, 10);
                            // 边输边生效（5 Hz 以上才动），但半截数字（如只输了个 7）先不套用
                            if (n >= 250 && n <= 1600 && Math.abs(n - this.lockHzNum) >= 5) {
                                this.applyLock(n);
                            }
                        });
                        TextInput.onSubmit((k: EnterKeyType) => { this.applyLockText(); });
                    }, TextInput);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('Hz');
                        Text.fontSize(12);
                        Text.fontColor('#374151');
                    }, Text);
                    Text.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(this.specPeakHz > 0 ? `峰值 ${this.specPeakHz.toFixed(0)} Hz` : '峰值 —');
                        Text.fontSize(12);
                        Text.fontColor(this.specPeakHz > 0 ? '#B45309' : '#5B6470');
                    }, Text);
                    Text.pop();
                });
            }
        }, If);
        If.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel(this.lockOn ? '解锁' : '锁定峰值');
            Button.fontSize(12);
            Button.height(30);
            Button.type(ButtonType.Capsule);
            Button.backgroundColor(this.lockOn ? '#2563EB' : '#F3F4F6');
            Button.fontColor(this.lockOn ? '#FFFFFF' : '#374151');
            Button.onClick(() => { this.toggleLock(); });
        }, Button);
        Button.pop();
        // ---- 实时频谱：512 点 FFT（16 kHz 下 31.25 Hz/格），只画 300–1500 Hz
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Canvas.create(this.specCtx);
            Canvas.width('100%');
            Canvas.height(this.SPEC_H);
            Canvas.backgroundColor('#0E1116');
            Canvas.borderRadius(10);
            Canvas.onReady(() => {
                this.drawSpectrum();
            });
            Canvas.onAreaChange(() => {
                this.drawSpectrum();
            });
            globalThis.Gesture.create(GesturePriority.Low);
            PanGesture.create({ fingers: 1, distance: 1 });
            PanGesture.onActionStart((e: GestureEvent) => {
                if (!this.lockOn || e.fingerList.length === 0) {
                    return;
                }
                this.panBaseX = e.fingerList[0].localX;
                this.panBaseHz = this.lockHzNum;
            });
            PanGesture.onActionUpdate((e: GestureEvent) => {
                if (!this.lockOn) {
                    return;
                }
                this.setLockFromX(this.panBaseX + e.offsetX);
            });
            PanGesture.pop();
            globalThis.Gesture.pop();
        }, Canvas);
        Canvas.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            // 锁定后的通带选择：窄抗邻频、宽容漂移
            if (this.lockOn) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Row.create({ space: 8 });
                        Row.width('100%');
                    }, Row);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('通带');
                        Text.fontSize(13);
                        Text.fontColor('#4B5563');
                    }, Text);
                    Text.pop();
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        ForEach.create();
                        const forEachItemGenFunction = _item => {
                            const bw = _item;
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Button.createWithLabel(`${bw}`);
                                Button.fontSize(12);
                                Button.height(28);
                                Button.layoutWeight(1);
                                Button.type(ButtonType.Capsule);
                                Button.backgroundColor(this.lockBw === bw ? '#2563EB' : '#F3F4F6');
                                Button.fontColor(this.lockBw === bw ? '#FFFFFF' : '#374151');
                                Button.onClick(() => { this.applyLockBw(bw); });
                            }, Button);
                            Button.pop();
                        };
                        this.forEachUpdateFunction(elmtId, [60, 90, 150, 240], forEachItemGenFunction, (bw: number) => `${bw}`, false, false);
                    }, ForEach);
                    ForEach.pop();
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('Hz');
                        Text.fontSize(12);
                        Text.fontColor('#374151');
                    }, Text);
                    Text.pop();
                    Row.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                });
            }
        }, If);
        If.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.lockOn
                ? `已锁定 ${this.lockHzNum} Hz、通带 ${this.lockBw} Hz：只有这一路滤波器在收。` +
                    '按住频谱左右拖动可以微调频率；音调漂移大就换 150/240 Hz，邻频吵就换 60 Hz。'
                : '未锁定：400–1100 Hz 六路并联，能自动找载频但更怕邻频干扰。对着电键发几下，出现黄柱后点「锁定峰值」。');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('6 路带通并联 + 归一化门限，码速从标记时长自己估，不需要事先填 WPM。' +
                '「存诊断录音」会把最近 15 秒原始麦克风数据写到应用沙箱，方便取回分析。');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
            Text.width('100%');
        }, Text);
        Text.pop();
        Column.pop();
    }
    keyerPane(parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 14 });
            Column.padding(16);
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('摩尔斯树（按码元逐层走位）');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
            Text.layoutWeight(1);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Circle.create();
            Circle.width(9);
            Circle.height(9);
            Circle.fill('#2A2E35');
            Circle.stroke('#7A828C');
            Circle.strokeWidth(1);
        }, Circle);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('点 · 向左');
            Text.fontSize(11);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Rect.create();
            Rect.width(9);
            Rect.height(9);
            Rect.radius(1);
            Rect.fill('#2A2E35');
            Rect.stroke('#7A828C');
            Rect.strokeWidth(1);
        }, Rect);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('划 - 向右');
            Text.fontSize(11);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.create(this.treeCtx);
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.width('100%');
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.height(this.treeH);
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.backgroundColor('#1C1F24');
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.borderRadius(12);
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.onReady(() => {
                this.drawTree();
            });
            // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
            // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
            Canvas.onAreaChange(() => {
                this.drawTree();
            });
        }, Canvas);
        // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
        // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
        Canvas.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('中间是一个接线点（不是灯），E 向左、T 向右镜像铺开：左侧「·」向左走、「—」向下走，' +
                '右侧镜像。1–4 层是字母、第 5 层是数字；码表里没有字符的码元也画灯，只是不标字。' +
                '圆形是点节点、方形是划节点，走过的那条线路会一起亮黄。');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.keyText.length > 0 ? this.keyText : '已发内容会出现在这里');
            Text.fontSize(16);
            Text.fontFamily('monospace');
            Text.fontColor(this.keyText.length > 0 ? '#111827' : '#5B6470');
            Text.width('100%');
            Text.padding(12);
            Text.backgroundColor('#F3F4F6');
            Text.borderRadius(10);
            Text.constraintSize({ minHeight: 52 });
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('手动 / 按钮');
            Button.fontSize(13);
            Button.layoutWeight(1);
            Button.height(40);
            Button.backgroundColor(this.keyMode === 0 ? '#2563EB' : '#F3F4F6');
            Button.fontColor(this.keyMode === 0 ? '#FFFFFF' : '#6B7280');
            Button.onClick(() => {
                this.keyMode = 0;
                this.keyer.setMode(GapMode.MANUAL);
                this.syncKeyer();
            });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('连续发报 3u/7u');
            Button.fontSize(13);
            Button.layoutWeight(1);
            Button.height(40);
            Button.backgroundColor(this.keyMode === 1 ? '#2563EB' : '#F3F4F6');
            Button.fontColor(this.keyMode === 1 ? '#FFFFFF' : '#6B7280');
            Button.onClick(() => {
                this.keyMode = 1;
                this.keyer.setMode(GapMode.STRICT);
                this.syncKeyer();
            });
        }, Button);
        Button.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 10 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('·');
            Button.fontSize(26);
            Button.layoutWeight(1);
            Button.height(56);
            Button.backgroundColor('#E5E7EB');
            Button.fontColor('#111827');
            Button.onClick(() => { this.addElement('.'); this.pip(); });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('—');
            Button.fontSize(26);
            Button.layoutWeight(1);
            Button.height(56);
            Button.backgroundColor('#E5E7EB');
            Button.fontColor('#111827');
            Button.onClick(() => { this.addElement('-'); this.pip(); });
        }, Button);
        Button.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 10 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('断字');
            Button.fontSize(14);
            Button.layoutWeight(1);
            Button.height(44);
            Button.backgroundColor('#F3F4F6');
            Button.fontColor('#374151');
            Button.onClick(() => {
                this.keyer.commitLetter();
                this.syncKeyer();
            });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('加空格');
            Button.fontSize(14);
            Button.layoutWeight(1);
            Button.height(44);
            Button.backgroundColor('#F3F4F6');
            Button.fontColor('#374151');
            Button.onClick(() => {
                this.keyer.pushSpace();
                this.syncKeyer();
            });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('退格');
            Button.fontSize(14);
            Button.layoutWeight(1);
            Button.height(44);
            Button.backgroundColor('#F3F4F6');
            Button.fontColor('#374151');
            Button.onClick(() => {
                this.keyer.backspace();
                this.syncKeyer();
            });
        }, Button);
        Button.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('清空');
            Button.fontSize(14);
            Button.layoutWeight(1);
            Button.height(44);
            Button.backgroundColor('#F3F4F6');
            Button.fontColor('#4B5563');
            Button.onClick(() => {
                this.keyer.reset();
                this.syncKeyer();
            });
        }, Button);
        Button.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.keyHint);
            Text.fontSize(12);
            Text.fontColor('#4B5563');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('电键：按住不放是划，点一下是点；不需要靠停顿猜断字，用「断字」「加空格」显式分隔。');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Stack.create({ alignContent: Alignment.Center });
            Stack.width('100%');
            Stack.onTouch((e: TouchEvent) => {
                if (e.type === TouchType.Down) {
                    this.pressStart = Date.now();
                    this.pressMs = 0;
                    this.keyDown = true;
                    if (this.keyTone) {
                        this.sidetone.key(true); // 按下即响，不等触发起停
                    }
                }
                else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
                    this.keyDown = false;
                    this.sidetone.key(false);
                    const dur: number = Date.now() - this.pressStart;
                    this.pressMs = dur;
                    this.addElement(classifyPress(dur, this.keyer.unit));
                }
            });
        }, Stack);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create();
            Column.width('100%');
            Column.height(88);
            Column.borderRadius(14);
            Column.backgroundColor(this.keyDown ? '#FFD54A' : '#26292F');
            Column.shadow(this.keyDown ? { radius: 22, color: '#FFC020', offsetX: 0, offsetY: 0 } : { radius: 0 });
        }, Column);
        Column.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.keyDown
                ? `按住 ${this.pressMs} ms → ${classifyPress(this.pressMs, this.keyer.unit) === '-' ? '划' : '点'}`
                : '按 住 这 里');
            Text.fontSize(15);
            Text.fontColor(this.keyDown ? '#1A1A1A' : '#8B9099');
        }, Text);
        Text.pop();
        Stack.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('码速');
            Text.fontSize(14);
            Text.width(48);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Slider.create({ value: this.keyWpm, min: 5, max: 30, step: 1 });
            Slider.layoutWeight(1);
            Slider.onChange((v: number) => {
                this.keyWpm = Math.round(v);
                this.keyer.setWpm(this.keyWpm);
                this.syncKeyer();
            });
        }, Slider);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(`${this.keyWpm} WPM`);
            Text.fontSize(14);
            Text.width(72);
            Text.textAlign(TextAlign.End);
        }, Text);
        Text.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.width('100%');
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('发报音');
            Text.fontSize(14);
            Text.width(48);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Toggle.create({ type: ToggleType.Switch, isOn: this.keyTone });
            Toggle.onChange((on: boolean) => {
                this.keyTone = on;
                this.syncTone();
            });
        }, Toggle);
        Toggle.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('音调');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Slider.create({ value: this.keyToneHz, min: 400, max: 1100, step: 10 });
            Slider.layoutWeight(1);
            Slider.onChange((v: number) => {
                this.keyToneHz = Math.round(v);
                this.sidetone.setFreq(this.keyToneHz);
            });
        }, Slider);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(`${this.keyToneHz} Hz`);
            Text.fontSize(13);
            Text.width(66);
            Text.textAlign(TextAlign.End);
        }, Text);
        Text.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
            Row.create({ space: 12 });
            // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
            Row.width('100%');
            // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
            Row.padding(14);
            // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
            Row.backgroundColor('#FFFFFF');
            // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
            Row.borderRadius(12);
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 4 });
            Column.layoutWeight(1);
            Column.alignItems(HorizontalAlign.Center);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('当前灯');
            Text.fontSize(12);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            // 不写成 @Builder 带参调用：@Builder 的参数是值传递，参数里的 @State 变化
            // 不会触发重建，灯就会"永远停在按下前的状态"。这里直接内联，绑定才生效。
            Stack.create({ alignContent: Alignment.Center });
        }, Stack);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Circle.create();
            Circle.width(96);
            Circle.height(96);
            Circle.fill(this.keyChar !== '?' ? '#FFD54A' : '#26292F');
            Circle.stroke(this.keyChar !== '?' ? '#FFEB99' : '#3A3F46');
            Circle.strokeWidth(1.5);
            Circle.shadow(this.keyChar !== '?'
                ? { radius: 18, color: '#FFC020', offsetX: 0, offsetY: 0 }
                : { radius: 0 });
        }, Circle);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.keyChar);
            Text.fontSize(32);
            Text.fontWeight(FontWeight.Bold);
            Text.fontColor(this.keyChar !== '?' ? '#1A1A1A' : '#8B9099');
        }, Text);
        Text.pop();
        // 不写成 @Builder 带参调用：@Builder 的参数是值传递，参数里的 @State 变化
        // 不会触发重建，灯就会"永远停在按下前的状态"。这里直接内联，绑定才生效。
        Stack.pop();
        Column.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 6 });
            Column.layoutWeight(1);
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('码元');
            Text.fontSize(12);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.keyCode.length > 0 ? this.patternPretty(this.keyCode) : '（空）');
            Text.fontSize(24);
            Text.fontFamily('monospace');
            Text.fontColor('#111827');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(this.keyCode.length > 0
                ? `${this.keyCode.length} 个码元 · ${(this.keyCode.length * 0.5 + 0.5).toFixed(1)} 单位`
                : '按一下就亮灯');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
        }, Text);
        Text.pop();
        Column.pop();
        // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
        Row.pop();
        Column.pop();
    }
    tableBlock(title: string, items: MorseRow[], columns: string, parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 8 });
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create(title);
            Text.fontSize(14);
            Text.fontWeight(FontWeight.Medium);
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Grid.create();
            Grid.columnsTemplate(columns);
            Grid.columnsGap(4);
            Grid.rowsGap(10);
            Grid.edgeEffect(EdgeEffect.Spring);
            Grid.width('100%');
            Grid.padding(12);
            Grid.backgroundColor('#F9FAFB');
            Grid.borderRadius(10);
        }, Grid);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            ForEach.create();
            const forEachItemGenFunction = _item => {
                const it = _item;
                {
                    const itemCreation2 = (elmtId, isInitialRender) => {
                        GridItem.create(() => { }, false);
                    };
                    const observedDeepRender = () => {
                        this.observeComponentCreation2(itemCreation2, GridItem);
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            Row.create({ space: 6 });
                            Row.width('100%');
                            Row.justifyContent(FlexAlign.Start);
                        }, Row);
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            Text.create(it.ch);
                            Text.fontSize(15);
                            Text.fontWeight(FontWeight.Medium);
                            Text.width(20);
                        }, Text);
                        Text.pop();
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            Text.create(it.code);
                            Text.fontSize(14);
                            Text.fontFamily('monospace');
                            Text.fontColor('#374151');
                        }, Text);
                        Text.pop();
                        Row.pop();
                        GridItem.pop();
                    };
                    observedDeepRender();
                }
            };
            this.forEachUpdateFunction(elmtId, items, forEachItemGenFunction, (it: MorseRow) => it.ch + it.code, false, false);
        }, ForEach);
        ForEach.pop();
        Grid.pop();
        Column.pop();
    }
    helpPane(parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 18 });
            Column.padding(16);
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('速查卡');
            Text.fontSize(16);
            Text.fontWeight(FontWeight.Medium);
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 8 });
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Center);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Image.create({ "id": 16777227, "type": 20000, params: [], "bundleName": "com.han.morse", "moduleName": "entry" });
            Image.width(this.helpImgW);
            Image.height(this.helpImgH);
            Image.objectFit(ImageFit.Contain);
            Image.borderRadius(12);
        }, Image);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('实物参考：SEND 面的摩尔斯码表');
            Text.fontSize(12);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        Column.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 6 });
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
            Column.padding(12);
            Column.backgroundColor('#F9FAFB');
            Column.borderRadius(10);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('一节的时间规则');
            Text.fontSize(14);
            Text.fontWeight(FontWeight.Medium);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('点 = 1 单位 · 划 = 3 单位 · 码元间隔 = 1 单位');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('字母间隔 = 3 单位 · 词间隔 = 7 单位');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('1 单位 = 1200 / 码速(WPM) 毫秒，例如 20 WPM → 60 ms');
            Text.fontSize(13);
            Text.fontColor('#4B5563');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('解码端不依赖这个规则，码速是从音频里估出来的');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
        }, Text);
        Text.pop();
        Column.pop();
        this.tableBlock.bind(this)('字母', this.letters, '1fr 1fr 1fr 1fr');
        this.tableBlock.bind(this)('数字', this.digits, '1fr 1fr 1fr 1fr 1fr');
        this.tableBlock.bind(this)('标点与符号', this.puncts, '1fr 1fr 1fr');
        this.tableBlock.bind(this)('通报专用符', this.prosigns, '1fr 1fr');
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 8 });
            Column.width('100%');
            Column.alignItems(HorizontalAlign.Start);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('码速 → 单位时长');
            Text.fontSize(14);
            Text.fontWeight(FontWeight.Medium);
            Text.width('100%');
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Grid.create();
            Grid.columnsTemplate('1fr 1fr 1fr 1fr');
            Grid.columnsGap(4);
            Grid.rowsGap(8);
            Grid.edgeEffect(EdgeEffect.Spring);
            Grid.width('100%');
            Grid.padding(12);
            Grid.backgroundColor('#F9FAFB');
            Grid.borderRadius(10);
        }, Grid);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            ForEach.create();
            const forEachItemGenFunction = _item => {
                const row = _item;
                {
                    const itemCreation2 = (elmtId, isInitialRender) => {
                        GridItem.create(() => { }, false);
                        GridItem.align(Alignment.Start);
                    };
                    const observedDeepRender = () => {
                        this.observeComponentCreation2(itemCreation2, GridItem);
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            Column.create({ space: 2 });
                            Column.alignItems(HorizontalAlign.Start);
                        }, Column);
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            Text.create(`${row.wpm} WPM`);
                            Text.fontSize(13);
                            Text.fontColor('#374151');
                        }, Text);
                        Text.pop();
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            Text.create(`${row.unit.toFixed(0)} ms/单位`);
                            Text.fontSize(12);
                            Text.fontColor('#4B5563');
                        }, Text);
                        Text.pop();
                        Column.pop();
                        GridItem.pop();
                    };
                    observedDeepRender();
                }
            };
            this.forEachUpdateFunction(elmtId, this.wpms, forEachItemGenFunction, (row: WpmRow) => String(row.wpm), false, false);
        }, ForEach);
        ForEach.pop();
        Grid.pop();
        Column.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('提示：模糊的 `?` 表示该码元无法反查，通常是 SNR 太低或码速估偏，可先降噪/确认录音电平。');
            Text.fontSize(12);
            Text.fontColor('#5B6470');
            Text.width('100%');
        }, Text);
        Text.pop();
        Column.pop();
    }
    initialRender() {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create();
            Column.width('100%');
            Column.height('100%');
            Column.backgroundColor('#FFFFFF');
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Tabs.create({ barPosition: BarPosition.Start });
            Tabs.barMode(BarMode.Scrollable);
            Tabs.scrollable(false);
            Tabs.width('100%');
            Tabs.height('100%');
            Tabs.onChange((i: number) => {
                this.tabIdx = i;
                this.syncTone();
            });
        }, Tabs);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            TabContent.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Scroll.create();
                    Scroll.scrollBar(BarState.Off);
                    Scroll.edgeEffect(EdgeEffect.Spring);
                }, Scroll);
                this.encodePane.bind(this)();
                Scroll.pop();
            });
            TabContent.tabBar('编码');
        }, TabContent);
        TabContent.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            TabContent.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Scroll.create();
                    Scroll.scrollBar(BarState.Off);
                    Scroll.edgeEffect(EdgeEffect.Spring);
                }, Scroll);
                this.keyerPane.bind(this)();
                Scroll.pop();
            });
            TabContent.tabBar('手发报');
        }, TabContent);
        TabContent.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            TabContent.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Scroll.create();
                    Scroll.scrollBar(BarState.Off);
                    Scroll.edgeEffect(EdgeEffect.Spring);
                }, Scroll);
                this.decodePane.bind(this)();
                Scroll.pop();
            });
            TabContent.tabBar('解码');
        }, TabContent);
        TabContent.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            TabContent.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    // 这一页不要再套外层 Scroll：里面那个 220dp 文本框自己就是滚动容器，
                    // 嵌套两层竖向滚动会抢手势
                    Column.create();
                    // 这一页不要再套外层 Scroll：里面那个 220dp 文本框自己就是滚动容器，
                    // 嵌套两层竖向滚动会抢手势
                    Column.width('100%');
                    // 这一页不要再套外层 Scroll：里面那个 220dp 文本框自己就是滚动容器，
                    // 嵌套两层竖向滚动会抢手势
                    Column.height('100%');
                }, Column);
                this.livePane.bind(this)();
                // 这一页不要再套外层 Scroll：里面那个 220dp 文本框自己就是滚动容器，
                // 嵌套两层竖向滚动会抢手势
                Column.pop();
            });
            TabContent.tabBar('实时');
        }, TabContent);
        TabContent.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            TabContent.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Scroll.create();
                    Scroll.scrollBar(BarState.Off);
                    Scroll.edgeEffect(EdgeEffect.Spring);
                }, Scroll);
                this.helpPane.bind(this)();
                Scroll.pop();
            });
            TabContent.tabBar('帮助');
        }, TabContent);
        TabContent.pop();
        Tabs.pop();
        Column.pop();
    }
    rerender() {
        this.updateDirtyElements();
    }
    public __resetStateVarsOnReuse__Internal(params: Object): void {
    }
    static getEntryName(): string {
        return "Index";
    }
}
registerNamedRoute(() => new Index(undefined, {}), "", { bundleName: "com.han.morse", moduleName: "entry", pagePath: "pages/Index", pageFullPath: "entry/src/main/ets/pages/Index", integratedHsp: "false", moduleType: "followWithHap" });
