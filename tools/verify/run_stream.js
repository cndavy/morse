// 实时解码离线验证：把 WAV 重采样到 16 kHz，按 40 ms 一块喂给 StreamingDecoder，
// 模拟麦克风实时流；检查输出文本，以及每个字母的"出字延迟"。
const fs = require('fs');
const path = require('path');
const { StreamDecoder } = require('./gen/StreamDecoder.js');
const { wavBytesToAudio, resample } = require('./gen/Wav.js');

const WAV_DIR = path.join(__dirname, 'wav');
const EXPECT = fs.readFileSync(path.join(WAV_DIR, 'expected.txt'), 'utf8').trim();
const BLOCK_MS = 40;

function lev(a, b) {
  const ia = a.split(' '), ib = b.split(' ');
  let d = 0, n = 0;
  for (let i = 0; i < Math.max(ia.length, ib.length); i++) {
    const x = ia[i] || '', y = ib[i] || '';
    n += Math.max(x.length, y.length);
    for (let j = 0; j < Math.max(x.length, y.length); j++) if (x[j] !== y[j]) d++;
  }
  return n === 0 ? 0 : d / n;
}

function loadWav(file) {
  const buf = fs.readFileSync(path.join(WAV_DIR, file));
  const ad = wavBytesToAudio(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  return resample(ad.samples, ad.sr, 16000);
}

function run(file) {
  const x16 = loadWav(file);
  const dec = new StreamDecoder(16000);
  const block = Math.round(16000 * BLOCK_MS / 1000);
  let text = '';
  const marks = [];               // 每次新增文本的时刻
  // 真实采集时总有一段底噪先到：补 300 ms 噪声，让噪声底先立起来
  const pad = new Float32Array(Math.round(16000 * 0.3));
  let seed = 12345;
  for (let i = 0; i < pad.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    pad[i] = ((seed / 0x7fffffff) - 0.5) * 0.02;
  }
  const stream = new Float32Array(pad.length + x16.length);
  stream.set(pad, 0);
  stream.set(x16, pad.length);
  for (let i = 0; i < stream.length; i += block) {
    const chunk = stream.subarray(i, Math.min(i + block, stream.length));
    const before = dec.getText();
    const full = dec.push(chunk);
    if (full !== before) {
      marks.push({ atMs: (i + block) / 16, text: full.slice(before.length), wpm: dec.stats().wpm });
    }
    text = full;
  }
  text = dec.flush();
  const st = dec.stats();
  return { text: text.trim(), st, marks, seconds: x16.length / 16000 };
}

const rows = [];
let pass = 0, total = 0;
const files = fs.readdirSync(WAV_DIR).filter((f) => f.endsWith('.wav'));
for (const f of files) {
  const r = run(f);
  const cer = lev(r.text, EXPECT);
  const ok = r.text === EXPECT;
  total++;
  if (ok) pass++;
  rows.push({
    case: f.replace('.wav', ''),
    sec: r.seconds.toFixed(1),
    chars: r.text.length,
    cer: (cer * 100).toFixed(1) + '%',
    wpm: r.st.wpm.toFixed(1),
    unit: r.st.unitMs.toFixed(1),
    tone: r.st.toneHz.toFixed(0),
    verdict: ok ? 'PASS' : 'FAIL',
    text: r.text.slice(0, 40),
  });
}

console.log(`输入文本: ${EXPECT}\n`);
const head = ['case', 'sec', 'chars', 'cer', 'wpm', 'unit', 'tone', 'verdict'];
const widths = head.map((h) => Math.max(h.length, ...rows.map((r) => String(r[h]).length)));
const line = (v) => v.map((x, i) => String(x).padEnd(widths[i])).join(' | ');
console.log(line(head));
console.log(widths.map((w) => '-'.repeat(w)).join('-|-'));
for (const r of rows) console.log(line(head.map((h) => r[h])));

// 延迟：clean 20 WPM 用 40 ms 块，看每次出字比"该字母最后一个码元结束"晚多少
const clean = run('clean_20wpm_48k.wav');
console.log('\n出字时序（clean_20wpm，40 ms 块）:');
for (const m of clean.marks.slice(0, 6)) {
  console.log(`  ${m.atMs.toFixed(0).padStart(5)} ms  +${JSON.stringify(m.text)}  (wpm ${m.wpm.toFixed(1)})`);
}

console.log(`\n${pass}/${total} 完全正确`);
fs.writeFileSync(path.join(__dirname, 'out_stream.json'),
  JSON.stringify({ pass, total, rows }, null, 2), 'utf8');
process.exit(pass === total ? 0 : 1);
