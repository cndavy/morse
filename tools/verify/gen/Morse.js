"use strict";
/**
 * 摩尔斯电码表与时序（ITU-R M.1677-1 / PARIS 标准）
 * 1 单位 = 1200 / WPM 毫秒；点=1u，划=3u，码元间隔=1u，字母间隔=3u，词间隔=7u
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.wpmRows = exports.WpmRow = exports.prosignRows = exports.punctRows = exports.digitRows = exports.letterRows = exports.MorseRow = exports.totalDurationMs = exports.toPatternText = exports.encodeText = exports.isCompleteCode = exports.codeToPrefixChar = exports.codeToChar = exports.charToCode = exports.unitMs = exports.GAP_WORD = exports.GAP_CHAR = exports.GAP_ELEM = exports.DASH_UNITS = exports.DOT_UNITS = exports.Element = void 0;
class Element {
    constructor(on, units) {
        this.on = on;
        this.units = units;
    }
}
exports.Element = Element;
exports.DOT_UNITS = 1;
exports.DASH_UNITS = 3;
exports.GAP_ELEM = 1;
exports.GAP_CHAR = 3;
exports.GAP_WORD = 7;
/** 文本 → 事件序列（发/静，单位时长） */
function unitMs(wpm) {
    const safe = wpm < 1 ? 1 : wpm;
    return 1200 / safe;
}
exports.unitMs = unitMs;
function table() {
    const m = new Map();
    m.set('A', '.-');
    m.set('B', '-...');
    m.set('C', '-.-.');
    m.set('D', '-..');
    m.set('E', '.');
    m.set('F', '..-.');
    m.set('G', '--.');
    m.set('H', '....');
    m.set('I', '..');
    m.set('J', '.---');
    m.set('K', '-.-');
    m.set('L', '.-..');
    m.set('M', '--');
    m.set('N', '-.');
    m.set('O', '---');
    m.set('P', '.--.');
    m.set('Q', '--.-');
    m.set('R', '.-.');
    m.set('S', '...');
    m.set('T', '-');
    m.set('U', '..-');
    m.set('V', '...-');
    m.set('W', '.--');
    m.set('X', '-..-');
    m.set('Y', '-.--');
    m.set('Z', '--..');
    m.set('0', '-----');
    m.set('1', '.----');
    m.set('2', '..---');
    m.set('3', '...--');
    m.set('4', '....-');
    m.set('5', '.....');
    m.set('6', '-....');
    m.set('7', '--...');
    m.set('8', '-...-');
    m.set('9', '----.');
    m.set('.', '.-.-.-');
    m.set(',', '--..--');
    m.set('?', '..--..');
    m.set('!', '-.-.--');
    m.set('/', '-..-.');
    m.set('(', '-.--.');
    m.set(')', '-.--.-');
    m.set('&', '.-...');
    m.set(':', '---...');
    m.set(';', '-.-.-.');
    m.set('=', '-...-');
    m.set('+', '.-.-.');
    m.set('-', '-....-');
    m.set('_', '..--.-');
    m.set('"', '.-..-.');
    m.set('$', '...-..-');
    m.set('@', '.--.-.');
    return m;
}
const MORSE = table();
/** 反查表：字母/数字优先（'8' 与 '=' 同码，解码取 '8'） */
const CODE_TO_CHAR = (() => {
    const r = new Map();
    MORSE.forEach((code, ch) => {
        if (!r.has(code)) {
            r.set(code, ch);
        }
    });
    return r;
})();
function charToCode(ch) {
    const up = ch.toUpperCase();
    const code = MORSE.get(up);
    return code === undefined ? '' : code;
}
exports.charToCode = charToCode;
function codeToChar(code) {
    const ch = CODE_TO_CHAR.get(code);
    return ch === undefined ? '?' : ch;
}
exports.codeToChar = codeToChar;
/** 半成品码元 → 字母：'.' 是 E、'.-' 是 A；没有对应字符时返回 '?'。
 *  手发报要"边按边亮灯"，判断依据就是这个前缀查表。 */
function codeToPrefixChar(code) {
    if (code.length === 0) {
        return '?';
    }
    return codeToChar(code);
}
exports.codeToPrefixChar = codeToPrefixChar;
/** 该码元是否是一个合法字符的完整码 */
function isCompleteCode(code) {
    if (code.length === 0) {
        return false;
    }
    return CODE_TO_CHAR.has(code);
}
exports.isCompleteCode = isCompleteCode;
/** 文本 → 事件序列 */
function encodeText(text) {
    const ev = [];
    const words = text.toUpperCase().split(' ');
    for (let wi = 0; wi < words.length; wi++) {
        if (wi > 0) {
            ev.push(new Element(false, exports.GAP_WORD));
        }
        const word = words[wi];
        let firstChar = true;
        for (let ci = 0; ci < word.length; ci++) {
            const code = charToCode(word.charAt(ci));
            if (code.length === 0) {
                continue;
            }
            if (!firstChar) {
                ev.push(new Element(false, exports.GAP_CHAR));
            }
            firstChar = false;
            for (let ei = 0; ei < code.length; ei++) {
                if (ei > 0) {
                    ev.push(new Element(false, exports.GAP_ELEM));
                }
                ev.push(new Element(true, code.charAt(ei) === '.' ? exports.DOT_UNITS : exports.DASH_UNITS));
            }
        }
    }
    return ev;
}
exports.encodeText = encodeText;
/** 便于阅读的点划预览：字母之间用空格，词之间用 " / " */
function toPatternText(text) {
    const words = text.toUpperCase().split(' ');
    const parts = [];
    for (let i = 0; i < words.length; i++) {
        const codes = [];
        for (let j = 0; j < words[i].length; j++) {
            const code = charToCode(words[i].charAt(j));
            if (code.length > 0) {
                codes.push(code);
            }
        }
        if (codes.length > 0) {
            parts.push(codes.join(' '));
        }
    }
    return parts.join('  /  ');
}
exports.toPatternText = toPatternText;
/** 事件序列总时长（毫秒），用于 UI 预估 */
function totalDurationMs(ev, wpm) {
    let units = 0;
    for (let i = 0; i < ev.length; i++) {
        units += ev[i].units;
    }
    return units * unitMs(wpm);
}
exports.totalDurationMs = totalDurationMs;
/** 帮助页用的码表行 */
class MorseRow {
    constructor(ch, code) {
        this.ch = ch;
        this.code = code;
    }
}
exports.MorseRow = MorseRow;
function rowsOf(chars) {
    const out = [];
    for (let i = 0; i < chars.length; i++) {
        const ch = chars.charAt(i);
        out.push(new MorseRow(ch, charToCode(ch)));
    }
    return out;
}
function letterRows() {
    return rowsOf('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
}
exports.letterRows = letterRows;
function digitRows() {
    return rowsOf('0123456789');
}
exports.digitRows = digitRows;
function punctRows() {
    return rowsOf('.,?!/()&:;=+-_$@');
}
exports.punctRows = punctRows;
/** 通报专用符（不在单字符码表内，由两个字母组合而成） */
function prosignRows() {
    const out = [];
    out.push(new MorseRow('AR', '.--.-.'));
    out.push(new MorseRow('SK', '...-.-'));
    out.push(new MorseRow('BT', '-...-.-'));
    out.push(new MorseRow('KN', '-.--.'));
    return out;
}
exports.prosignRows = prosignRows;
/** 常见码速对应的单位时长（毫秒），1 单位 = 1200 / WPM */
class WpmRow {
    constructor(wpm) {
        this.wpm = wpm;
        this.unit = unitMs(wpm);
    }
}
exports.WpmRow = WpmRow;
function wpmRows() {
    const list = [5, 10, 15, 20, 25, 30, 40, 50];
    const out = [];
    for (let i = 0; i < list.length; i++) {
        out.push(new WpmRow(list[i]));
    }
    return out;
}
exports.wpmRows = wpmRows;
