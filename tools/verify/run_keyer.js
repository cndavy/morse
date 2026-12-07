// 手发报内核离线验证：用 App 里那份 Keyer.ets，模拟真实敲击时序。
// 重点回归：原来的 bug 是拿 3u/7u 判真人按键，12 WPM 下 300 ms 就断字、700 ms 补空格，
// 造成"划和空不分"。现在手动模式固定 900/1800 ms，连续模式才用 3u/7u。
const path = require('path');
const { Keyer, GapMode, classifyPress, pressThreshold } = require('./gen/Keyer.js');
const { encodeText } = require('./gen/Morse.js');

const WPM = 12;
const U = 1200 / WPM; // 100 ms
const STEP = 40;

let pass = 0;
let total = 0;
const fails = [];

function check(name, got, want) {
  total++;
  if (JSON.stringify(got) === JSON.stringify(want)) {
    pass++;
    console.log(`PASS  ${name}  -> ${JSON.stringify(got)}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
  }
}

function idle(k, ms) {
  for (let t = 0; t < ms; t += STEP) k.tick(Math.min(STEP, ms - t));
}

// 1) 前缀链：. -> E, .- -> A, .-. -> R, .-.. -> L
const k1 = new Keyer(WPM);
const seen = [];
for (const sym of ['.', '-', '.', '.']) {
  k1.pushElement(sym);
  seen.push(k1.currentChar());
}
check('前缀链 . / .- / .-. / .-..', seen, ['E', 'A', 'R', 'L']);

// 2) 核心回归：真人按键节奏（每 400 ms 敲一下）不该被拆成字母 + 空格
const k2 = new Keyer(WPM); // 手动模式
for (const sym of ['.', '.', '.']) {
  k2.pushElement(sym);
  idle(k2, 400);
}
check('手动模式 400ms 间隔不误断（S 仍在攒）', k2.code(), '...');
check('手动模式 400ms 间隔不产生空格', k2.text(), '');

// 3) 900 ms 自动断字，1800 ms 自动断词
const k3 = new Keyer(WPM);
k3.pushElement('.');
idle(k3, 800);
check('800 ms 还不算断字', [k3.code(), k3.text()], ['.', '']);
idle(k3, 200); // 累计 1000 ms
check('1000 ms 断字 E', [k3.code(), k3.text()], ['', 'E']);
idle(k3, 900); // 累计 1900 ms
check('1800 ms 后补空格', k3.text(), 'E ');

// 4) 显式断字与断词，不靠时间猜
const k4 = new Keyer(WPM);
k4.pushElement('-');
k4.pushElement('-');
k4.pushElement('-');
k4.commitLetter();
check('显式断字 --- = O', k4.text(), 'O');
k4.pushElement('.');
k4.pushSpace();
check('显式断词 . = E 后跟空格', k4.text(), 'O E ');

// 5) 连续发报模式（严格 3u/7u）仍要正确
const k5 = new Keyer(WPM);
k5.setMode(GapMode.STRICT);
const ev = encodeText('SOS');
for (const e of ev) {
  if (e.on) k5.pushElement(e.units === 3 ? '-' : '.');
  else idle(k5, e.units * U);
}
idle(k5, 10 * U);
check('严格模式 SOS 全链路', k5.text().trim(), 'SOS');

// 6) 严格模式边界：2.5u 不断字，3.5u 断字
const k6 = new Keyer(WPM);
k6.setMode(GapMode.STRICT);
k6.pushElement('.');
idle(k6, 2.5 * U);
check('严格模式 2.5u 不断字', k6.code(), '.');
idle(k6, 1 * U);
check('严格模式 3.5u 断字 E', k6.text(), 'E');

// 7) 门限随模式切换立即生效
const k7 = new Keyer(WPM);
check('手动门限 900/1800', [k7.letterGap, k7.wordGap], [900, 1800]);
k7.setMode(GapMode.STRICT);
check('12 WPM 严格门限 300/700', [k7.letterGap, k7.wordGap], [300, 700]);

// 8) 点划判定
check('80 ms 判为点', classifyPress(80, U), '.');
check('250 ms 判为划', classifyPress(250, U), '-');
check('40 WPM 门限有 120 ms 下限', pressThreshold(30), 120);
check('12 WPM 门限 180 ms', pressThreshold(U), 180);

// 9) 非法符号
check('pushElement("x") 返回 false', new Keyer(WPM).pushElement('x'), false);

console.log(`\n${pass}/${total} 通过`);
require('fs').writeFileSync(
  path.join(__dirname, 'out_keyer.json'),
  JSON.stringify({ pass, total, fails }, null, 2),
  'utf8'
);
process.exit(pass === total ? 0 : 1);
