/**
 * 摩尔斯电码表与时序（ITU-R M.1677-1 / PARIS 标准）
 * 1 单位 = 1200 / WPM 毫秒；点=1u，划=3u，码元间隔=1u，字母间隔=3u，词间隔=7u
 */
export class Element {
    on: boolean;
    units: number;
    constructor(on: boolean, units: number) {
        this.on = on;
        this.units = units;
    }
}
export const DOT_UNITS: number = 1;
export const DASH_UNITS: number = 3;
export const GAP_ELEM: number = 1;
export const GAP_CHAR: number = 3;
export const GAP_WORD: number = 7;
/** 文本 → 事件序列（发/静，单位时长） */
export function unitMs(wpm: number): number {
    const safe: number = wpm < 1 ? 1 : wpm;
    return 1200 / safe;
}
function table(): Map<string, string> {
    const m: Map<string, string> = new Map<string, string>();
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
    // 扩展字母（德语/北欧系，国际码附录）：只补第 4 层那四个原本空着的槽位
    m.set('Ä', '.-.-');
    m.set('Ö', '---.');
    m.set('Ü', '..--');
    m.set('CH', '----');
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
const MORSE: Map<string, string> = table();
/** 反查表：字母/数字优先（'8' 与 '=' 同码，解码取 '8'） */
const CODE_TO_CHAR: Map<string, string> = (() => {
    const r: Map<string, string> = new Map<string, string>();
    MORSE.forEach((code: string, ch: string) => {
        if (!r.has(code)) {
            r.set(code, ch);
        }
    });
    return r;
})();
export function charToCode(ch: string): string {
    const up: string = ch.toUpperCase();
    const code: string | undefined = MORSE.get(up);
    return code === undefined ? '' : code;
}
export function codeToChar(code: string): string {
    const ch: string | undefined = CODE_TO_CHAR.get(code);
    return ch === undefined ? '?' : ch;
}
/** 半成品码元 → 字母：'.' 是 E、'.-' 是 A；没有对应字符时返回 '?'。
 *  手发报要"边按边亮灯"，判断依据就是这个前缀查表。 */
export function codeToPrefixChar(code: string): string {
    if (code.length === 0) {
        return '?';
    }
    return codeToChar(code);
}
/** 该码元是否是一个合法字符的完整码 */
export function isCompleteCode(code: string): boolean {
    if (code.length === 0) {
        return false;
    }
    return CODE_TO_CHAR.has(code);
}
/** 文本 → 事件序列 */
export function encodeText(text: string): Element[] {
    const ev: Element[] = [];
    const words: string[] = text.toUpperCase().split(' ');
    for (let wi = 0; wi < words.length; wi++) {
        if (wi > 0) {
            ev.push(new Element(false, GAP_WORD));
        }
        const word: string = words[wi];
        let firstChar: boolean = true;
        for (let ci = 0; ci < word.length; ci++) {
            const code: string = charToCode(word.charAt(ci));
            if (code.length === 0) {
                continue;
            }
            if (!firstChar) {
                ev.push(new Element(false, GAP_CHAR));
            }
            firstChar = false;
            for (let ei = 0; ei < code.length; ei++) {
                if (ei > 0) {
                    ev.push(new Element(false, GAP_ELEM));
                }
                ev.push(new Element(true, code.charAt(ei) === '.' ? DOT_UNITS : DASH_UNITS));
            }
        }
    }
    return ev;
}
/** 便于阅读的点划预览：字母之间用空格，词之间用 " / " */
export function toPatternText(text: string): string {
    const words: string[] = text.toUpperCase().split(' ');
    const parts: string[] = [];
    for (let i = 0; i < words.length; i++) {
        const codes: string[] = [];
        for (let j = 0; j < words[i].length; j++) {
            const code: string = charToCode(words[i].charAt(j));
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
/** 事件序列总时长（毫秒），用于 UI 预估 */
export function totalDurationMs(ev: Element[], wpm: number): number {
    let units: number = 0;
    for (let i = 0; i < ev.length; i++) {
        units += ev[i].units;
    }
    return units * unitMs(wpm);
}
/** 帮助页用的码表行 */
export class MorseRow {
    ch: string;
    code: string;
    constructor(ch: string, code: string) {
        this.ch = ch;
        this.code = code;
    }
}
function rowsOf(chars: string): MorseRow[] {
    const out: MorseRow[] = [];
    for (let i = 0; i < chars.length; i++) {
        const ch: string = chars.charAt(i);
        out.push(new MorseRow(ch, charToCode(ch)));
    }
    return out;
}
export function letterRows(): MorseRow[] {
    return rowsOf('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
}
export function digitRows(): MorseRow[] {
    return rowsOf('0123456789');
}
export function punctRows(): MorseRow[] {
    return rowsOf('.,?!/()&:;=+-_$@');
}
/** 通报专用符（不在单字符码表内，由两个字母组合而成） */
export function prosignRows(): MorseRow[] {
    const out: MorseRow[] = [];
    out.push(new MorseRow('AR', '.--.-.'));
    out.push(new MorseRow('SK', '...-.-'));
    out.push(new MorseRow('BT', '-...-.-'));
    out.push(new MorseRow('KN', '-.--.'));
    return out;
}
/** 常见码速对应的单位时长（毫秒），1 单位 = 1200 / WPM */
export class WpmRow {
    wpm: number;
    unit: number;
    constructor(wpm: number) {
        this.wpm = wpm;
        this.unit = unitMs(wpm);
    }
}
export function wpmRows(): WpmRow[] {
    const list: number[] = [5, 10, 15, 20, 25, 30, 40, 50];
    const out: WpmRow[] = [];
    for (let i = 0; i < list.length; i++) {
        out.push(new WpmRow(list[i]));
    }
    return out;
}
