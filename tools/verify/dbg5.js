const fs=require('fs'),path=require('path');
const {StreamDecoder}=require('./gen/StreamDecoder.js');
const {wavBytesToAudio,resample}=require('./gen/Wav.js');
function run(f){
  const buf=fs.readFileSync(path.join(__dirname,'wav',f));
  const ad=wavBytesToAudio(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength));
  const x=resample(ad.samples,ad.sr,16000);
  const d=new StreamDecoder(16000);
  const pad=new Float32Array(4800); let s=12345;
  for(let i=0;i<pad.length;i++){s=(s*1103515245+12345)&0x7fffffff;pad[i]=((s/0x7fffffff)-0.5)*0.02;}
  const st=new Float32Array(4800+x.length); st.set(pad); st.set(x,4800);
  for(let i=0;i<st.length;i+=640) d.push(st.subarray(i,Math.min(i+640,st.length)));
  d.flush();
  return d;
}
const exp=fs.readFileSync(path.join(__dirname,'wav','expected.txt'),'utf8').trim();
for(const f of ['snr5_20wpm_48k.wav','jitter20_20wpm_48k.wav','agc_snr5_20wpm.wav']){
  const d=run(f); const t=d.getText().trim();
  const a=t.split(' '), b=exp.split(' ');
  const diffs=[];
  for(let i=0;i<b.length;i++) if(a[i]!==b[i]) diffs.push(`${b[i]}->${a[i]||'(缺失)'}`);
  console.log(f,'|',diffs.join(' , '));
  console.log('  marks:',d.trace().slice(0,14).join(' '));
}
