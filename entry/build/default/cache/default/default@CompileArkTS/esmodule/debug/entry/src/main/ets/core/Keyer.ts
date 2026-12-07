import { codeToPrefixChar, unitMs } from "@bundle:com.han.morse/entry/ets/core/Morse";
export enum GapMode {
    MANUAL = 0,
    STRICT = 1
}
/** 一次静音推进的结果 */
export class Commit {
    letter: string = '';
    space: boolean = false;
    constructor(letter: string, space: boolean) {
        this.letter = letter;
        this.space = space;
    }
}
export class Keyer {
    unit: number = 60; // 一单位毫秒
    mode: GapMode = GapMode.MANUAL;
    letterGap: number = 900; // 断字门限（毫秒）
    wordGap: number = 1800; // 断词门限（毫秒）
    private codeBuf: string = '';
    private textBuf: string = '';
    private idle: number = 0; // 距上一个码元的静音（毫秒）
    private committed: boolean = false;
    private spaced: boolean = false;
    constructor(wpm: number) {
        this.setWpm(wpm);
        this.applyGaps();
    }
    setWpm(wpm: number): void {
        this.unit = unitMs(wpm);
        this.applyGaps();
    }
    setMode(mode: GapMode): void {
        this.mode = mode;
        this.applyGaps();
    }
    private applyGaps(): void {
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
    gapHint(): string {
        return `断字 ${this.letterGap.toFixed(0)} ms · 断词 ${this.wordGap.toFixed(0)} ms`;
    }
    code(): string {
        return this.codeBuf;
    }
    currentChar(): string {
        return codeToPrefixChar(this.codeBuf);
    }
    text(): string {
        return this.textBuf;
    }
    /** 已经断了字但还没断词（UI 用它提示"再等一下就加空格"） */
    isBetweenLetters(): boolean {
        return this.codeBuf.length === 0 && this.committed;
    }
    reset(): void {
        this.codeBuf = '';
        this.textBuf = '';
        this.idle = 0;
        this.committed = false;
        this.spaced = false;
    }
    /** 退格：先退当前这段码元的最后一位；码元空了就退已发文本的最后一个字符 */
    backspace(): void {
        if (this.codeBuf.length > 0) {
            this.codeBuf = this.codeBuf.substring(0, this.codeBuf.length - 1);
        }
        else if (this.textBuf.length > 0) {
            this.textBuf = this.textBuf.substring(0, this.textBuf.length - 1);
        }
        this.idle = 0;
        this.committed = false;
        this.spaced = false;
    }
    dropCode(): void {
        this.codeBuf = '';
        this.idle = 0;
    }
    /** 输入一个点或划 */
    pushElement(sym: string): boolean {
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
    commitLetter(): Commit | null {
        if (this.codeBuf.length === 0) {
            return null;
        }
        const letter: string = codeToPrefixChar(this.codeBuf);
        this.textBuf += letter;
        this.codeBuf = '';
        this.idle = 0;
        this.committed = true;
        this.spaced = false;
        return new Commit(letter, false);
    }
    /** 显式断词：必要时先补分隔空格，再提交当前码元，最后留一个词间隔 */
    pushSpace(): Commit | null {
        const letter: string = this.codeBuf.length > 0 ? codeToPrefixChar(this.codeBuf) : '';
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
    tick(silenceMs: number): Commit | null {
        this.idle += silenceMs;
        if (this.codeBuf.length > 0 && this.idle >= this.letterGap) {
            const letter: string = codeToPrefixChar(this.codeBuf);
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
/** 按住时长 → 点还是划：短于 1.8 单位算点（下限 120 ms，照顾手指） */
export function classifyPress(durMs: number, unit: number): string {
    const threshold: number = Math.max(1.8 * unit, 120);
    return durMs >= threshold ? '-' : '.';
}
/** 按住时长对应的判定门限（UI 显示用） */
export function pressThreshold(unit: number): number {
    return Math.max(1.8 * unit, 120);
}
