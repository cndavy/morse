const fs=require('fs'),path=require('path');
const {StreamDecoder}=require('./gen/StreamDecoder.js');
const {wavBytesToAudio,resample}=require('./gen/Wav.js');
function marks(f){
  const buf=fs.readFileSync(path.join(__dirname,'wav',f));
  const ad=wavBytesToAudio(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength));
  const x=resample(ad.samples,ad.sr,16000);
  const d=new StreamDecoder(16000);
  const pad=new Float32Array(4800); let s=12345;
  for(let i=0;i<pad.length;i++){s=(s*1103515245+12345)&0x7fffffff;pad[i]=((s/0x7fffffff)-0.5)*0.02;}
  const st=new Float32Array(4800+x.length); st.set(pad); st.set(x,4800);
  for(let i=0;i<st.length;i+=640) d.push(st.subarray(i,Math.min(i+640,st.length)));
  d.flush();
  console.log(f,'text=',JSON.stringify(d.getText().slice(0,20)));
  console.log('  marks:',d.trace().slice(0,12).join(' '), ' unit=',d.stats().unitMs.toFixed(0));
}
marks('clean_30wpm_48k.wav');
marks('clean_20wpm_48k.wav');
