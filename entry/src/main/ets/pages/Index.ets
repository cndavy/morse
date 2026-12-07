import { promptAction, window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { encodeText, toPatternText, totalDurationMs, letterRows, digitRows, punctRows, prosignRows, wpmRows, MorseRow, WpmRow } from '../core/Morse';
import { synthesizePcm, pcmToWavBytes, wavBytesToAudio, AudioData } from '../core/Wav';
import { decodeAudio, DecodeResult } from '../core/Decoder';
import { StreamDecoder, StreamStats } from '../core/StreamDecoder';
import { Spectrum } from '../core/Fft';
import { Keyer, Commit, classifyPress, pressThreshold, GapMode } from '../core/Keyer';
import { Player, MicCapture, Sidetone, saveWavFile, pickAudioFile, saveWavToSandbox } from '../core/AudioIo';
import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';

const OUT_SR: number = 48000;

@Entry
@Component
struct Index {
  @State text: string = 'CQ CQ DE BG4JTY';
  @State wpm: number = 20;
  @State toneHz: number = 750;
  @State playing: boolean = false;
  @State busy: boolean = false;
  @State decoded: string = '';
  @State decodeInfo: string = '';
  @State keyWpm: number = 12;
  @State keyCode: string = '';
  @State keyChar: string = '?';
  @State keyText: string = '';
  @State keyDown: boolean = false;
  @State keyClock: number = 0;
  @State keyMode: number = 0;
  @State pressMs: number = 0;
  @State keyHint: string = '';
  @State keyTone: boolean = true;
  @State keyToneHz: number = 700;
  @State tabIdx: number = 0;
  @State micOn: boolean = false;
  @State liveText: string = '';
  @State liveInfo: string = '';
  @State livePattern: string = '';
  @State liveChar: string = '?';
  @State liveLevel: number = 0;
  @State specPeakHz: number = 0;
  @State lockOn: boolean = false;
  @State lockHzNum: number = 0;
  @State lockHzText: string = '';
  @State lockBw: number = 90;          // 锁定后的通带宽度（Hz）
  // 帮助页实物图：按窗口高度自适应尺寸，避免宽屏/折叠屏上图片占比过高
  @State helpImgW: number = 208;
  @State helpImgH: number = 190;
  // 窗口尺寸监听（旋转 / 折叠展开 / 分屏 / 自由窗口）
  private win: window.Window | null = null;
  private sizeCb: ((size: window.Size) => void) | null = null;
  private panBaseX: number = 0;
  private panBaseHz: number = 0;
  private mic: MicCapture = new MicCapture();
  private stream: StreamDecoder = new StreamDecoder(16000);
  private spec: Spectrum = new Spectrum(16000, 512);
  private specCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private readonly SPEC_H: number = 132;
  private readonly SPEC_F0: number = 300;
  private readonly SPEC_F1: number = 1500;
  private readonly SPEC_PAD_L: number = 6;
  private readonly SPEC_PAD_R: number = 6;
  private liveTimer: number = -1;
  private liveScroller: Scroller = new Scroller();
  private lastLiveLen: number = 0;
  // 摩尔斯树：Canvas 绘制，坐标单位与布局同为 vp
  // 摩尔斯树：高度按窗口高度自适应（上限 28% 屏高），层间距跟着压缩
  @State treeH: number = 300;
  private treeStepY: number = 46;
  private readonly TREE_GAP: number = 18;
  private treeCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private treeMap: Map<string, string> = new Map<string, string>();
  private keyer: Keyer = new Keyer(12);
  private sidetone: Sidetone = new Sidetone();
  private pipTimer: number = -1;
  private pressStart: number = 0;
  private tickTimer: number = -1;
  private player: Player = new Player();
  private recChunks: Float32Array[] = [];      // 实时监听期间同步留一份原始录音，用于诊断
  private recSamples: number = 0;
  private readonly recMaxSamples: number = 16000 * 15;
  private liveLogTick: number = 0;
  private letters: MorseRow[] = letterRows();
  private digits: MorseRow[] = digitRows();
  private puncts: MorseRow[] = punctRows();
  private prosigns: MorseRow[] = prosignRows();
  private wpms: WpmRow[] = wpmRows();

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
      } catch (e) {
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
    } else {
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
        } else {
          y += this.treeStepY;
        }
      } else {
        if (sym === '-') {
          x += step;
        } else {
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
        const ch: string = g === undefined ? '' : g;   // 允许 CH 这种两字符标签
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
      } else {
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
        } else if (L >= 4) {
          let rank: number = 0;
          for (let j = 0; j < codes.length; j++) {
            if (j !== k && Math.abs(ys[j] - yc) <= 1 && xs[j] < xc) {
              rank++;
            }
          }
          const off: number = (rank % 2 === 0) ? 11 : 20;
          c.fillText(ch, xc + r + 2, yc + r + off);
        } else {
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
    } else {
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
        this.stream.push(block);     // 回调里只做计算，不碰 UI 状态
        this.spec.push(block);
        this.pushRec(block);
      });
      this.micOn = true;
      this.liveTimer = setInterval(() => { this.refreshLive(); }, 100);
    } catch (e) {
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
    let f: number = Math.round(hz / 5) * 5;          // 取到 5 Hz，拖动时不至于每像素都重建滤波器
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
    } catch (e) {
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
    } catch (e) {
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
    } catch (e) {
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
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      this.toast(`解码失败: ${err.message}`);
    }
    this.busy = false;
  }

  @Builder
  encodePane() {
    Column({ space: 8 }) {
      Text('文本 → 摩尔斯电码')
        .fontSize(14).fontColor('#4B5563').width('100%')

      // 输入框给足高度，下面再用等高的输出框，标压缩到最小
      TextArea({ text: this.text, placeholder: '输入要发送的文本（ASCII）' })
        .height(140)
        .fontSize(15)
        .backgroundColor('#F3F4F6')
        .borderRadius(8)
        .onChange((v: string) => { this.text = v; })

      // 输出框固定高度 + 自己的滚动条，长电码不会把页面撑长
      Scroll() {
        Text(toPatternText(this.text))
          .fontSize(15)
          .fontFamily('monospace')
          .width('100%')
          .padding(10)
      }
      .height(140)
      .width('100%')
      .backgroundColor('#F3F4F6')
      .borderRadius(8)
      .scrollBar(BarState.Auto)
      .edgeEffect(EdgeEffect.Spring)

      Row({ space: 8 }) {
        Text('码速').fontSize(13).width(40)
        Slider({ value: this.wpm, min: 5, max: 60, step: 1 })
          .layoutWeight(1)
          .onChange((v: number) => { this.wpm = Math.round(v); })
        Text(`${this.wpm} WPM`).fontSize(13).width(66).textAlign(TextAlign.End)
      }.width('100%')

      Row({ space: 8 }) {
        Text('音调').fontSize(13).width(40)
        Slider({ value: this.toneHz, min: 400, max: 1100, step: 10 })
          .layoutWeight(1)
          .onChange((v: number) => { this.toneHz = Math.round(v); })
        Text(`${this.toneHz} Hz`).fontSize(13).width(66).textAlign(TextAlign.End)
      }.width('100%')

      Text(`时长约 ${(totalDurationMs(encodeText(this.text), this.wpm) / 1000).toFixed(1)} 秒`)
        .fontSize(12).fontColor('#4B5563').width('100%')

      Row({ space: 12 }) {
        Button(this.playing ? '停止' : '播放')
          .layoutWeight(1)
          .type(ButtonType.Capsule)
          .backgroundColor(this.playing ? '#DC2626' : '#2563EB')
          .onClick(() => { this.doPlay(); })
        Button('导出 WAV')
          .layoutWeight(1)
          .type(ButtonType.Capsule)
          .backgroundColor('#111827')
          .enabled(!this.busy)
          .onClick(() => { this.doExport(); })
      }.width('100%')
    }
    .padding({ left: 12, right: 12, top: 8, bottom: 12 })
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  decodePane() {
    Column({ space: 14 }) {
      Text('音频 → 文本')
        .fontSize(16).fontWeight(FontWeight.Medium).width('100%')

      Text('选一个 WAV（8k/16k/44.1k/48k、单双声道均可）。解码用 DSP + 自适应门限，' +
        '对噪声和手键抖动有专门的修断点、单位聚类逻辑。实时麦克风解码在「实时」页。')
        .fontSize(13).fontColor('#4B5563').width('100%')

      Button(this.busy ? '处理中…' : '选择 WAV 并解码')
        .width('100%')
        .type(ButtonType.Capsule)
        .backgroundColor('#2563EB')
        .enabled(!this.busy)
        .onClick(() => { this.doDecodeFile(); })

      if (this.decoded.length > 0) {
        Column({ space: 8 }) {
          Text('转写结果').fontSize(13).fontColor('#4B5563').width('100%')
          Text(this.decoded)
            .fontSize(18)
            .fontFamily('monospace')
            .width('100%')
            .padding(12)
            .backgroundColor('#F3F4F6')
            .borderRadius(8)
          Text(this.decodeInfo).fontSize(12).fontColor('#4B5563').width('100%')
        }.width('100%')
      }

    }
    .padding(16)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  /**
   * 实时麦克风解码：从「解码」页独立出来。
   * 文本区放在最上面、固定高度 + 滚动条，新内容到达时自动滚到底，
   * 下面的按钮和状态不再把文本挤出屏幕。
   */
  @Builder
  livePane() {
    Column({ space: 12 }) {
      Row({ space: 8 }) {
        Text('实时麦克风解码')
          .fontSize(16).fontWeight(FontWeight.Medium).layoutWeight(1)
        if (this.micOn) {
          Circle().width(8).height(8).fill('#DC2626')
          Text('监听中').fontSize(12).fontColor('#DC2626')
        }
      }
      .width('100%')

      // 顶部文本框：固定 220dp，超出滚动，右侧常驻滚动条
      Scroll(this.liveScroller) {
        Text(this.liveText.length > 0 ? this.liveText : '点「开始监听」，收到电码后文字会出现在这里')
          .fontSize(20)
          .fontFamily('monospace')
          .lineHeight(30)
          .width('100%')
          .align(Alignment.TopStart)
          .fontColor(this.liveText.length > 0 ? '#111827' : '#5B6470')
      }
      .width('100%')
      .height(220)
      .padding(12)
      .backgroundColor('#F0FDF4')
      .borderRadius(10)
      .scrollBar(BarState.On)
      .scrollBarColor('#9CA3AF')
      .scrollBarWidth(4)
      .edgeEffect(EdgeEffect.Spring)

      Row({ space: 8 }) {
        if (this.micOn && this.livePattern.length > 0) {
          Text('正在收').fontSize(12).fontColor('#4B5563')
          Text(this.livePattern).fontSize(20).fontFamily('monospace').fontColor('#111827')
          Text(`→ ${this.liveChar}`).fontSize(16).fontColor('#2563EB')
        } else {
          Text(this.liveInfo.length > 0 ? this.liveInfo : '等待信号…')
            .fontSize(12).fontColor('#5B6470')
        }
      }
      .width('100%')
      .height(28)

      if (this.micOn) {
        Column() {
          Row()
            .width(`${Math.round(this.liveLevel * 100)}%`)
            .height(6)
            .borderRadius(3)
            .backgroundColor(this.liveLevel > 0.5 ? '#16A34A' : '#94A3B8')
        }
        .width('100%')
        .height(6)
        .borderRadius(3)
        .backgroundColor('#E5E7EB')
      }

      Row({ space: 10 }) {
        Button(this.micOn ? '停止监听' : '开始监听')
          .layoutWeight(1)
          .type(ButtonType.Capsule)
          .backgroundColor(this.micOn ? '#DC2626' : '#111827')
          .enabled(!this.busy)
          .onClick(() => {
            if (this.micOn) {
              this.stopRealtime();
            } else {
              this.startRealtime();
            }
          })
        Button('清空')
          .layoutWeight(1)
          .type(ButtonType.Capsule)
          .backgroundColor('#F3F4F6')
          .fontColor('#4B5563')
          .onClick(() => {
            this.stream.reset();
            this.liveText = '';
            this.liveInfo = '';
            this.livePattern = '';
            this.lastLiveLen = 0;
          })
        Button('存诊断录音')
          .layoutWeight(1)
          .type(ButtonType.Capsule)
          .backgroundColor('#F3F4F6')
          .fontColor('#4B5563')
          .onClick(() => { this.saveDiagWav(); })
      }
      .width('100%')

      // ---- 实时频谱：512 点 FFT（16 kHz 下 31.25 Hz/格），只画 300–1500 Hz
      Row({ space: 8 }) {
        Text('声音频谱').fontSize(13).fontColor('#4B5563').layoutWeight(1)
        if (this.lockOn) {
          TextInput({ text: $$this.lockHzText, placeholder: 'Hz' })
            .type(InputType.Number)
            .width(72)
            .height(30)
            .fontSize(13)
            .padding({ left: 8, right: 8 })
            .backgroundColor('#F3F4F6')
            .borderRadius(8)
            .enterKeyType(EnterKeyType.Done)
            .onChange((v: string) => {
              this.lockHzText = v;
              const n: number = Number.parseInt(v, 10);
              // 边输边生效（5 Hz 以上才动），但半截数字（如只输了个 7）先不套用
              if (n >= 250 && n <= 1600 && Math.abs(n - this.lockHzNum) >= 5) {
                this.applyLock(n);
              }
            })
            .onSubmit((k: EnterKeyType) => { this.applyLockText(); })
          Text('Hz').fontSize(12).fontColor('#374151')
        } else {
          Text(this.specPeakHz > 0 ? `峰值 ${this.specPeakHz.toFixed(0)} Hz` : '峰值 —')
            .fontSize(12)
            .fontColor(this.specPeakHz > 0 ? '#B45309' : '#5B6470')
        }
        Button(this.lockOn ? '解锁' : '锁定峰值')
          .fontSize(12)
          .height(30)
          .type(ButtonType.Capsule)
          .backgroundColor(this.lockOn ? '#2563EB' : '#F3F4F6')
          .fontColor(this.lockOn ? '#FFFFFF' : '#374151')
          .onClick(() => { this.toggleLock(); })
      }
      .width('100%')

      Canvas(this.specCtx)
        .width('100%')
        .height(this.SPEC_H)
        .backgroundColor('#0E1116')
        .borderRadius(10)
        .onReady(() => {
          this.drawSpectrum();
        })
        // 旋转 / 分屏 / 自由窗口改变宽度后按新尺寸重绘
        .onAreaChange(() => {
          this.drawSpectrum();
        })
        // 锁定后用 PanGesture 拖动这条线：手势在子组件里识别，就不会被 Tabs 的
        // 横向滑动手势抢走，页面也就不会跟着左右跑
        .gesture(
          PanGesture({ fingers: 1, distance: 1 })
            .onActionStart((e: GestureEvent) => {
              if (!this.lockOn || e.fingerList.length === 0) {
                return;
              }
              this.panBaseX = e.fingerList[0].localX;
              this.panBaseHz = this.lockHzNum;
            })
            .onActionUpdate((e: GestureEvent) => {
              if (!this.lockOn) {
                return;
              }
              this.setLockFromX(this.panBaseX + e.offsetX);
            })
        )

      // 锁定后的通带选择：窄抗邻频、宽容漂移
      if (this.lockOn) {
        Row({ space: 8 }) {
          Text('通带').fontSize(13).fontColor('#4B5563')
          ForEach([60, 90, 150, 240], (bw: number) => {
            Button(`${bw}`)
              .fontSize(12)
              .height(28)
              .layoutWeight(1)
              .type(ButtonType.Capsule)
              .backgroundColor(this.lockBw === bw ? '#2563EB' : '#F3F4F6')
              .fontColor(this.lockBw === bw ? '#FFFFFF' : '#374151')
              .onClick(() => { this.applyLockBw(bw); })
          }, (bw: number) => `${bw}`)
          Text('Hz').fontSize(12).fontColor('#374151')
        }
        .width('100%')
      }

      Text(this.lockOn
        ? `已锁定 ${this.lockHzNum} Hz、通带 ${this.lockBw} Hz：只有这一路滤波器在收。` +
          '按住频谱左右拖动可以微调频率；音调漂移大就换 150/240 Hz，邻频吵就换 60 Hz。'
        : '未锁定：400–1100 Hz 六路并联，能自动找载频但更怕邻频干扰。对着电键发几下，出现黄柱后点「锁定峰值」。')
        .fontSize(12).fontColor('#5B6470').width('100%')

      Text('6 路带通并联 + 归一化门限，码速从标记时长自己估，不需要事先填 WPM。' +
        '「存诊断录音」会把最近 15 秒原始麦克风数据写到应用沙箱，方便取回分析。')
        .fontSize(12).fontColor('#5B6470').width('100%')
    }
    .padding(16)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  keyerPane() {
    Column({ space: 14 }) {
      Row({ space: 8 }) {
        Text('摩尔斯树（按码元逐层走位）')
          .fontSize(13).fontColor('#4B5563').layoutWeight(1)
        Circle().width(9).height(9).fill('#2A2E35').stroke('#7A828C').strokeWidth(1)
        Text('点 · 向左').fontSize(11).fontColor('#4B5563')
        Rect().width(9).height(9).radius(1).fill('#2A2E35').stroke('#7A828C').strokeWidth(1)
        Text('划 - 向右').fontSize(11).fontColor('#4B5563')
      }
      .width('100%')

      // 树用 Canvas 画：正交布线（每段都只有水平/垂直），比堆组件轻，也更容易
      // 把"走过的路径"整体点亮。根居中、E 与 T 左右对称，宽度自适应屏幕。
      Canvas(this.treeCtx)
        .width('100%')
        .height(this.treeH)
        .backgroundColor('#1C1F24')
        .borderRadius(12)
        .onReady(() => {
          this.drawTree();
        })
        // 旋转 / 分屏 / 自由窗口改变宽度后按新尺寸重绘
        .onAreaChange(() => {
          this.drawTree();
        })

      Text('中间是一个接线点（不是灯），E 向左、T 向右镜像铺开：左侧「·」向左走、「—」向下走，' +
        '右侧镜像。1–4 层是字母、第 5 层是数字；码表里没有字符的码元也画灯，只是不标字。' +
        '圆形是点节点、方形是划节点，走过的那条线路会一起亮黄。')
        .fontSize(12).fontColor('#5B6470').width('100%')

      Text(this.keyText.length > 0 ? this.keyText : '已发内容会出现在这里')
        .fontSize(16)
        .fontFamily('monospace')
        .fontColor(this.keyText.length > 0 ? '#111827' : '#5B6470')
        .width('100%')
        .padding(12)
        .backgroundColor('#F3F4F6')
        .borderRadius(10)
        .constraintSize({ minHeight: 52 })

      Row({ space: 8 }) {
        Button('手动 / 按钮')
          .fontSize(13)
          .layoutWeight(1)
          .height(40)
          .backgroundColor(this.keyMode === 0 ? '#2563EB' : '#F3F4F6')
          .fontColor(this.keyMode === 0 ? '#FFFFFF' : '#6B7280')
          .onClick(() => {
            this.keyMode = 0;
            this.keyer.setMode(GapMode.MANUAL);
            this.syncKeyer();
          })
        Button('连续发报 3u/7u')
          .fontSize(13)
          .layoutWeight(1)
          .height(40)
          .backgroundColor(this.keyMode === 1 ? '#2563EB' : '#F3F4F6')
          .fontColor(this.keyMode === 1 ? '#FFFFFF' : '#6B7280')
          .onClick(() => {
            this.keyMode = 1;
            this.keyer.setMode(GapMode.STRICT);
            this.syncKeyer();
          })
      }
      .width('100%')

      Row({ space: 10 }) {
        Button('·')
          .fontSize(26)
          .layoutWeight(1)
          .height(56)
          .backgroundColor('#E5E7EB')
          .fontColor('#111827')
          .onClick(() => { this.addElement('.'); this.pip(); })
        Button('—')
          .fontSize(26)
          .layoutWeight(1)
          .height(56)
          .backgroundColor('#E5E7EB')
          .fontColor('#111827')
          .onClick(() => { this.addElement('-'); this.pip(); })
      }
      .width('100%')

      Row({ space: 10 }) {
        Button('断字')
          .fontSize(14)
          .layoutWeight(1)
          .height(44)
          .backgroundColor('#F3F4F6')
          .fontColor('#374151')
          .onClick(() => {
            this.keyer.commitLetter();
            this.syncKeyer();
          })
        Button('加空格')
          .fontSize(14)
          .layoutWeight(1)
          .height(44)
          .backgroundColor('#F3F4F6')
          .fontColor('#374151')
          .onClick(() => {
            this.keyer.pushSpace();
            this.syncKeyer();
          })
        Button('退格')
          .fontSize(14)
          .layoutWeight(1)
          .height(44)
          .backgroundColor('#F3F4F6')
          .fontColor('#374151')
          .onClick(() => {
            this.keyer.backspace();
            this.syncKeyer();
          })
        Button('清空')
          .fontSize(14)
          .layoutWeight(1)
          .height(44)
          .backgroundColor('#F3F4F6')
          .fontColor('#4B5563')
          .onClick(() => {
            this.keyer.reset();
            this.syncKeyer();
          })
      }
      .width('100%')

      Text(this.keyHint)
        .fontSize(12).fontColor('#4B5563').width('100%')

      Text('电键：按住不放是划，点一下是点；不需要靠停顿猜断字，用「断字」「加空格」显式分隔。')
        .fontSize(12).fontColor('#5B6470').width('100%')

      Stack({ alignContent: Alignment.Center }) {
        Column()
          .width('100%')
          .height(88)
          .borderRadius(14)
          .backgroundColor(this.keyDown ? '#FFD54A' : '#26292F')
          .shadow(this.keyDown ? { radius: 22, color: '#FFC020', offsetX: 0, offsetY: 0 } : { radius: 0 })
        Text(this.keyDown
          ? `按住 ${this.pressMs} ms → ${classifyPress(this.pressMs, this.keyer.unit) === '-' ? '划' : '点'}`
          : '按 住 这 里')
          .fontSize(15)
          .fontColor(this.keyDown ? '#1A1A1A' : '#8B9099')
      }
      .width('100%')
      .onTouch((e: TouchEvent) => {
        if (e.type === TouchType.Down) {
          this.pressStart = Date.now();
          this.pressMs = 0;
          this.keyDown = true;
          if (this.keyTone) {
            this.sidetone.key(true);      // 按下即响，不等触发起停
          }
        } else if (e.type === TouchType.Up || e.type === TouchType.Cancel) {
          this.keyDown = false;
          this.sidetone.key(false);
          const dur: number = Date.now() - this.pressStart;
          this.pressMs = dur;
          this.addElement(classifyPress(dur, this.keyer.unit));
        }
      })

      Row({ space: 8 }) {
        Text('码速').fontSize(14).width(48)
        Slider({ value: this.keyWpm, min: 5, max: 30, step: 1 })
          .layoutWeight(1)
          .onChange((v: number) => {
            this.keyWpm = Math.round(v);
            this.keyer.setWpm(this.keyWpm);
            this.syncKeyer();
          })
        Text(`${this.keyWpm} WPM`).fontSize(14).width(72).textAlign(TextAlign.End)
      }
      .width('100%')

      Row({ space: 8 }) {
        Text('发报音').fontSize(14).width(48)
        Toggle({ type: ToggleType.Switch, isOn: this.keyTone })
          .onChange((on: boolean) => {
            this.keyTone = on;
            this.syncTone();
          })
        Text('音调').fontSize(13).fontColor('#4B5563')
        Slider({ value: this.keyToneHz, min: 400, max: 1100, step: 10 })
          .layoutWeight(1)
          .onChange((v: number) => {
            this.keyToneHz = Math.round(v);
            this.sidetone.setFreq(this.keyToneHz);
          })
        Text(`${this.keyToneHz} Hz`).fontSize(13).width(66).textAlign(TextAlign.End)
      }
      .width('100%')

      // 当前灯 + 码元挪到页面底部，眼睛先看树、后看读数
      Row({ space: 12 }) {
        Column({ space: 4 }) {
          Text('当前灯').fontSize(12).fontColor('#4B5563')
          // 不写成 @Builder 带参调用：@Builder 的参数是值传递，参数里的 @State 变化
          // 不会触发重建，灯就会"永远停在按下前的状态"。这里直接内联，绑定才生效。
          Stack({ alignContent: Alignment.Center }) {
            Circle()
              .width(96)
              .height(96)
              .fill(this.keyChar !== '?' ? '#FFD54A' : '#26292F')
              .stroke(this.keyChar !== '?' ? '#FFEB99' : '#3A3F46')
              .strokeWidth(1.5)
              .shadow(this.keyChar !== '?'
                ? { radius: 18, color: '#FFC020', offsetX: 0, offsetY: 0 }
                : { radius: 0 })
            Text(this.keyChar)
              .fontSize(32)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.keyChar !== '?' ? '#1A1A1A' : '#8B9099')
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Center)

        Column({ space: 6 }) {
          Text('码元').fontSize(12).fontColor('#4B5563')
          Text(this.keyCode.length > 0 ? this.patternPretty(this.keyCode) : '（空）')
            .fontSize(24)
            .fontFamily('monospace')
            .fontColor('#111827')
          Text(this.keyCode.length > 0
            ? `${this.keyCode.length} 个码元 · ${(this.keyCode.length * 0.5 + 0.5).toFixed(1)} 单位`
            : '按一下就亮灯')
            .fontSize(12).fontColor('#5B6470')
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)
      }
      .width('100%')
      .padding(14)
      .backgroundColor('#FFFFFF')
      .borderRadius(12)
    }
    .padding(16)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  tableBlock(title: string, items: MorseRow[], columns: string) {
    Column({ space: 8 }) {
      Text(title).fontSize(14).fontWeight(FontWeight.Medium).width('100%')
      Grid() {
        ForEach(items, (it: MorseRow) => {
          GridItem() {
            Row({ space: 6 }) {
              Text(it.ch)
                .fontSize(15).fontWeight(FontWeight.Medium).width(20)
              Text(it.code)
                .fontSize(14).fontFamily('monospace').fontColor('#374151')
            }.width('100%').justifyContent(FlexAlign.Start)
          }
        }, (it: MorseRow) => it.ch + it.code)
      }
      .columnsTemplate(columns)
      .columnsGap(4)
      .rowsGap(10)
      .edgeEffect(EdgeEffect.Spring)
      .width('100%')
      .padding(12)
      .backgroundColor('#F9FAFB')
      .borderRadius(10)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  helpPane() {
    Column({ space: 18 }) {
      Text('速查卡')
        .fontSize(16).fontWeight(FontWeight.Medium).width('100%')

      Column({ space: 8 }) {
        Image($r('app.media.morse_coin'))
          .width(this.helpImgW)
          .height(this.helpImgH)
          .objectFit(ImageFit.Contain)
          .borderRadius(12)
        Text('实物参考：SEND 面的摩尔斯码表')
          .fontSize(12).fontColor('#4B5563')
      }
      .width('100%')
      .alignItems(HorizontalAlign.Center)

      Column({ space: 6 }) {
        Text('一节的时间规则').fontSize(14).fontWeight(FontWeight.Medium)
        Text('点 = 1 单位 · 划 = 3 单位 · 码元间隔 = 1 单位')
          .fontSize(13).fontColor('#4B5563')
        Text('字母间隔 = 3 单位 · 词间隔 = 7 单位')
          .fontSize(13).fontColor('#4B5563')
        Text('1 单位 = 1200 / 码速(WPM) 毫秒，例如 20 WPM → 60 ms')
          .fontSize(13).fontColor('#4B5563')
        Text('解码端不依赖这个规则，码速是从音频里估出来的')
          .fontSize(12).fontColor('#5B6470')
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding(12)
      .backgroundColor('#F9FAFB')
      .borderRadius(10)

      this.tableBlock('字母', this.letters, '1fr 1fr 1fr 1fr')
      this.tableBlock('数字', this.digits, '1fr 1fr 1fr 1fr 1fr')
      this.tableBlock('标点与符号', this.puncts, '1fr 1fr 1fr')
      this.tableBlock('通报专用符', this.prosigns, '1fr 1fr')

      Column({ space: 8 }) {
        Text('码速 → 单位时长').fontSize(14).fontWeight(FontWeight.Medium).width('100%')
        Grid() {
          ForEach(this.wpms, (row: WpmRow) => {
            GridItem() {
              Column({ space: 2 }) {
                Text(`${row.wpm} WPM`).fontSize(13).fontColor('#374151')
                Text(`${row.unit.toFixed(0)} ms/单位`).fontSize(12).fontColor('#4B5563')
              }.alignItems(HorizontalAlign.Start)
            }.align(Alignment.Start)
          }, (row: WpmRow) => String(row.wpm))
        }
        .columnsTemplate('1fr 1fr 1fr 1fr')
        .columnsGap(4)
        .rowsGap(8)
        .edgeEffect(EdgeEffect.Spring)
        .width('100%')
        .padding(12)
        .backgroundColor('#F9FAFB')
        .borderRadius(10)
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      Text('提示：模糊的 `?` 表示该码元无法反查，通常是 SNR 太低或码速估偏，可先降噪/确认录音电平。')
        .fontSize(12).fontColor('#5B6470').width('100%')
    }
    .padding(16)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    Column() {
      Tabs({ barPosition: BarPosition.Start }) {
        TabContent() {
          Scroll() { this.encodePane() }.scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
        }.tabBar('编码')

        TabContent() {
          Scroll() { this.keyerPane() }.scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
        }.tabBar('手发报')

        TabContent() {
          Scroll() { this.decodePane() }.scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
        }.tabBar('解码')

        TabContent() {
          // 这一页不要再套外层 Scroll：里面那个 220dp 文本框自己就是滚动容器，
          // 嵌套两层竖向滚动会抢手势
          Column() { this.livePane() }
          .width('100%')
          .height('100%')
        }.tabBar('实时')

        TabContent() {
          Scroll() { this.helpPane() }.scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring)
        }.tabBar('帮助')
      }
      .barMode(BarMode.Scrollable)
      // 关掉 Tabs 的横向滑动切页：频谱拖动时页面不该跟着左右滑（切页改点 Tab 标题）
      .scrollable(false)
      .width('100%')
      .height('100%')
      .onChange((i: number) => {
        this.tabIdx = i;
        this.syncTone();
      })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}


