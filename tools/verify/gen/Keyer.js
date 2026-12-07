"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pressThreshold = exports.classifyPress = exports.Keyer = exports.Commit = exports.GapMode = void 0;
/**
 * 手发报内核：吃"点/划 + 静音时长"，吐出当前码元、当前灯、已提交文本。
 * 纯逻辑、不碰计时器和 UI，方便在 Node 里离线跑用例。
 *
 * 两种断字策略（原来的问题就出在这里：拿 PARIS 的 3u/7u 去判真人手指按键，
 * 12 WPM 时 300 ms 就要断字、700 ms 就补词间隔，人根本来不及按第二下：
 * 于是每个"划"都被独自提交成一个字母，看起来就是"划和空不分"）：
 *  - MANUAL：手动/按钮/电键输入，固定 900 ms 断字、1800 ms 断词，与码速无关；
 *  - STRICT：连续发报（机器或熟练电键手），严格按 3u / 7u。
 * 另外提供显式的「空格」「确认」操作，不依赖时间猜意图。
 */
const Morse_1 = require("./Morse");
var GapMode;
(function (GapMode) {
    GapMode[GapMode["MANUAL"] = 0] = "MANUAL";
    GapMode[GapMode["STRICT"] = 1] = "STRICT";
})(GapMode = exports.GapMode || (exports.GapMode = {}));
/** 一次静音推进的结果 */
class Commit {
    constructor(letter, space) {
        this.letter = '';
        this.space = false;
        this.letter = letter;
        this.space = space;
    }
}
exports.Commit = Commit;
class Keyer {
    constructor(wpm) {
        this.unit = 60; // 一单位毫秒
        this.mode = GapMode.MANUAL;
        this.letterGap = 900; // 断字门限（毫秒）
        this.wordGap = 1800; // 断词门限（毫秒）
        this.codeBuf = '';
        this.textBuf = '';
        this.idle = 0; // 距上一个码元的静音（毫秒）
        this.committed = false;
        this.spaced = false;
        this.setWpm(wpm);
        this.applyGaps();
    }
    setWpm(wpm) {
        this.unit = (0, Morse_1.unitMs)(wpm);
        this.applyGaps();
    }
    setMode(mode) {
        this.mode = mode;
        this.applyGaps();
    }
    applyGaps() {
        if (this.mode === GapMode.MANUAL) {
            this.letterGap = 900;
            this.wordGap = 1800;
        }
        else {
            this.letterGap = 3 * this.unit;
            this.wordGap = 7 * this.unit;
        }
    }
    /** 当前门限的可读说明，给 UI 显示 */
    gapHint() {
        return `断字 ${this.letterGap.toFixed(0)} ms · 断词 ${this.wordGap.toFixed(0)} ms`;
    }
    code() {
        return this.codeBuf;
    }
    currentChar() {
        return (0, Morse_1.codeToPrefixChar)(this.codeBuf);
    }
    text() {
        return this.textBuf;
    }
    /** 已经断了字但还没断词（UI 用它提示"再等一下就加空格"） */
    isBetweenLetters() {
        return this.codeBuf.length === 0 && this.committed;
    }
    reset() {
        this.codeBuf = '';
        this.textBuf = '';
        this.idle = 0;
        this.committed = false;
        this.spaced = false;
    }
    dropCode() {
        this.codeBuf = '';
        this.idle = 0;
    }
    /** 输入一个点或划 */
    pushElement(sym) {
        if (sym !== '.' && sym !== '-') {
            return false;
        }
        this.codeBuf += sym;
        this.idle = 0;
        this.committed = false;
        this.spaced = false;
        return true;
    }
    /** 显式断字：把当前码元转成字符提交 */
    commitLetter() {
        if (this.codeBuf.length === 0) {
            return null;
        }
        const letter = (0, Morse_1.codeToPrefixChar)(this.codeBuf);
        this.textBuf += letter;
        this.codeBuf = '';
        this.idle = 0;
        this.committed = true;
        this.spaced = false;
        return new Commit(letter, false);
    }
    /** 显式断词：必要时先补分隔空格，再提交当前码元，最后留一个词间隔 */
    pushSpace() {
        const letter = this.codeBuf.length > 0 ? (0, Morse_1.codeToPrefixChar)(this.codeBuf) : '';
        this.codeBuf = '';
        this.idle = 0;
        this.committed = false;
        if (this.textBuf.length > 0 && !this.textBuf.endsWith(' ')) {
            this.textBuf += ' ';
        }
        this.textBuf += letter + ' ';
        this.spaced = true;
        return new Commit(letter, true);
    }
    /**
     * 推进静音：先断字（>= letterGap），再断词（>= wordGap）。
     * 返回本次提交内容；没有动作返回 null。
     */
    tick(silenceMs) {
        this.idle += silenceMs;
        if (this.codeBuf.length > 0 && this.idle >= this.letterGap) {
            const letter = (0, Morse_1.codeToPrefixChar)(this.codeBuf);
            this.codeBuf = '';
            this.textBuf += letter;
            this.committed = true;
            if (this.idle >= this.wordGap && !this.spaced) {
                this.textBuf += ' ';
                this.spaced = true;
                return new Commit(letter, true);
            }
            return new Commit(letter, false);
        }
        if (this.codeBuf.length === 0 && this.committed && this.idle >= this.wordGap && !this.spaced) {
            this.textBuf += ' ';
            this.spaced = true;
            return new Commit('', true);
        }
        return null;
    }
}
exports.Keyer = Keyer;
/** 按住时长 → 点还是划：短于 1.8 单位算点（下限 120 ms，照顾手指） */
function classifyPress(durMs, unit) {
    const threshold = Math.max(1.8 * unit, 120);
    return durMs >= threshold ? '-' : '.';
}
exports.classifyPress = classifyPress;
/** 按住时长对应的判定门限（UI 显示用） */
function pressThreshold(unit) {
    return Math.max(1.8 * unit, 120);
}
exports.pressThreshold = pressThreshold;
