// 离线验证 ArkTS 解码内核：跑 App 里那份 Morse/Wav/Decoder 源码，对照 Python 基准结果。
const fs = require('fs');
const path = require('path');

const { encodeText, toPatternText } = require('./gen/Morse.js');
const { synthesizePcm, pcmToWavBytes, wavBytesToAudio } = require('./gen/Wav.js');
const { decodeAudio } = require('./gen/Decoder.js');

const WAV_DIR = path.join(__dirname, 'wav');
const EXPECT = fs.readFileSync(path.join(WAV_DIR, 'expected.txt'), 'utf8').trim();

function lev(a, b) {
  const ia = a.split(' '), ib = b.split(' ');
  let d = 0, n = 0;
  for (let i = 0; i < Math.max(ia.length, ib.length); i++) {
    const x = ia[i] || '', y = ib[i] || '';
    n += Math.max(x.length, y.length);
    for (let j = 0; j < Math.max(x.length, y.length); j++) {
      if (x[j] !== y[j]) d++;
    }
  }
  return n === 0 ? 0 : d / n;
}

function toAudioBuffer(bytes) {
  return bytes; // ArrayBuffer 原样交给 wavBytesToAudio
}

const rows = [];
let pass = 0, total = 0;

// 1) ArkTS 自产 WAV 再自己解（编码→合成→WAV→解析→解码 全链路）
for (const [wpm, tone, sr] of [[12, 750, 48000], [20, 750, 48000], [30, 450, 48000], [20, 800, 8000]]) {
  const pcm = synthesizePcm(encodeText(EXPECT), wpm, tone, sr);
  const bytes = pcmToWavBytes(pcm, sr);
  const ad = wavBytesToAudio(bytes);
  const r = decodeAudio(ad.samples, ad.sr);
  total++;
  const ok = r.ok && r.text.trim() === EXPECT;
  if (ok) pass++;
  rows.push({
    case: `自产 ${wpm}wpm/${tone}Hz/${sr}`,
    samples: pcm.length,
    wavKB: (bytes.byteLength / 1024).toFixed(0),
    est_wpm: r.ok ? r.wpm.toFixed(1) : '-',
    est_tone: r.ok ? r.toneHz.toFixed(0) : '-',
    unit_ms: r.ok ? r.unitMs.toFixed(1) : '-',
    cer: ok ? '0.0%' : (lev(r.text.trim(), EXPECT) * 100).toFixed(1) + '%',
    verdict: ok ? 'PASS' : 'FAIL',
  });
}

// 2) Python 参考实现产的 WAV（含噪声/抖动/带限/AGC），由 ArkTS 解码
const files = fs.readdirSync(WAV_DIR).filter((f) => f.endsWith('.wav'));
for (const f of files) {
  const buf = fs.readFileSync(path.join(WAV_DIR, f));
  const ad = wavBytesToAudio(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (ad === null) {
    rows.push({ case: f, samples: '-', wavKB: '-', est_wpm: '-', est_tone: '-', unit_ms: '-', cer: '-', verdict: 'WAV-UNREADABLE' });
    total++;
    continue;
  }
  const r = decodeAudio(ad.samples, ad.sr);
  const cer = r.ok ? lev(r.text.trim(), EXPECT) : 1;
  const ok = r.ok && r.text.trim() === EXPECT;
  total++;
  if (ok) pass++;
  rows.push({
    case: f.replace('.wav', ''),
    samples: ad.samples.length,
    wavKB: (buf.byteLength / 1024).toFixed(0),
    est_wpm: r.ok ? r.wpm.toFixed(1) : '-',
    est_tone: r.ok ? r.toneHz.toFixed(0) : '-',
    unit_ms: r.ok ? r.unitMs.toFixed(1) : '-',
    cer: r.ok ? (cer * 100).toFixed(1) + '%' : 'FAIL',
    verdict: ok ? 'PASS' : 'FAIL',
  });
}

console.log('\n输入文本: ' + EXPECT + '\n');
const head = ['case', 'samples', 'wavKB', 'est_wpm', 'est_tone', 'unit_ms', 'cer', 'verdict'];
const widths = head.map((h) => Math.max(h.length, ...rows.map((r) => String(r[h]).length)));
const line = (vals) => vals.map((v, i) => String(v).padEnd(widths[i])).join(' | ');
console.log(line(head));
console.log(widths.map((w) => '-'.repeat(w)).join('-|-'));
for (const r of rows) console.log(line(head.map((h) => r[h])));
console.log(`\n${pass}/${total} 完全正确`);

// 3) 编码侧抽查
console.log('\n编码抽查:');
console.log('  SOS  -> ' + toPatternText('SOS'));
console.log('  8    -> ' + toPatternText('8'));

fs.writeFileSync(
  path.join(__dirname, 'out_verify.json'),
  JSON.stringify({ expected: EXPECT, pass, total, rows }, null, 2),
  'utf8'
);
process.exit(pass === total ? 0 : 1);
