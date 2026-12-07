// 把 ArkTS 的 core/*.ets 原样转成 CommonJS，让 Node 能直接跑同一份算法代码。
// 这样验证的是"App 里真实要编译的那份源码"，不是另写一遍的复刻。
const fs = require('fs');
const path = require('path');
const ts = require(path.join('M:', 'tools', 'DevEcoStudio', 'tools', 'hvigor', 'hvigor', 'node_modules', 'typescript'));

const SRC = path.join(__dirname, '..', '..', 'entry', 'src', 'main', 'ets', 'core');
const OUT = path.join(__dirname, 'gen');
const FILES = ['Morse', 'Wav', 'Decoder', 'Keyer', 'StreamDecoder'];

fs.mkdirSync(OUT, { recursive: true });

for (const name of FILES) {
  const src = fs.readFileSync(path.join(SRC, name + '.ets'), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.CommonJS,
      strict: true,
    },
    fileName: name + '.ts',
  });
  if (out.diagnostics && out.diagnostics.length > 0) {
    console.error(`[${name}] transpile diagnostics:`);
    for (const d of out.diagnostics) console.error('  ' + ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  }
  // '../core/Morse' 这类相对导入在本目录内会解析成 gen/Morse.js，正好对上
  fs.writeFileSync(path.join(OUT, name + '.js'), out.outputText, 'utf8');
  console.log(`transpiled ${name}.ets -> gen/${name}.js (${out.outputText.length} bytes)`);
}

