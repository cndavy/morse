// 环境噪声回归测试：只喂"没有摩尔斯信号"的噪声/人声/空调声，输出必须是空字符串。
// 真机上出现 "TETTT..." 这类假码元，本质是这里没过。
const { StreamDecoder } = require('./gen/StreamDecoder.js');

const SR = 16000, BLOCK_MS = 40;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function white(n, amp, seed) {
  const r = mulberry32(seed);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = (r() * 2 - 1) * amp;
  return x;
}

// 粉噪声：白噪声经一阶低通，模拟手机麦克风底噪（低频重）
function pink(n, amp, seed) {
  const r = mulberry32(seed);
  const x = new Float32Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    s += 0.08 * ((r() * 2 - 1) - s);
    x[i] = s * amp * 6;
  }
  return x;
}

// 50 Hz 工频 + 说话低频包络：模拟有人的房间
function hum(n, amp, seed) {
  const r = mulberry32(seed);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.7 * t);
    x[i] = amp * (env * Math.sin(2 * Math.PI * 50 * t) * 0.6 +
      env * Math.sin(2 * Math.PI * 300 * t) * 0.3 +
      (r() * 2 - 1) * 0.3);
  }
  return x;
}

function runCase(name, x, dB) {
  const dec = new StreamDecoder(SR);
  const block = Math.round(SR * BLOCK_MS / 1000);
  for (let i = 0; i < x.length; i += block) {
    dec.push(x.subarray(i, Math.min(i + block, x.length)));
  }
  dec.flush();
  const text = dec.getText().trim();
  const st = dec.stats();
  return { name, dB, text, marks: dec.trace().length, wpm: st.wpm.toFixed(0), unit: st.unitMs.toFixed(0) };
}

const secs = 8;
const n = SR * secs;
const cases = [];
for (const amp of [0.0005, 0.002, 0.01, 0.05, 0.2]) {
  cases.push(['white', white(n, amp, 7), (20 * Math.log10(amp / 0.7071)).toFixed(0)]);
  cases.push(['pink', pink(n, amp, 11), (20 * Math.log10(amp / 0.7071)).toFixed(0)]);
  cases.push(['hum', hum(n, amp, 13), (20 * Math.log10(amp / 0.7071)).toFixed(0)]);
}

const rows = [];
let bad = 0;
for (const [kind, x, dB] of cases) {
  const r = runCase(`${kind}@${dB}dB`, x, dB);
  const ok = r.text === '';
  if (!ok) bad++;
  rows.push({ ...r, ok, sample: r.text.slice(0, 40) });
}
console.log('噪声输入（无信号）应输出空文本：');
for (const r of rows) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name.padEnd(16)} marks=${String(r.marks).padStart(3)} wpm=${r.wpm} u=${r.unit} text="${r.sample}"`);
}
console.log(`\n${rows.length - bad}/${rows.length} 安静`);
