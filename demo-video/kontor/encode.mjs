// Usage: FFMPEG_PATH pointing to a local FFmpeg build with libx264.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
const work=path.join(os.tmpdir(),'kontor-film1');
const output=fileURLToPath(new URL('../kontor-what-needs-me-v1.mp4',import.meta.url));
const dir=path.join(work,'bin','imageio_ffmpeg','binaries');
const ff=process.env.FFMPEG_PATH||(fs.existsSync(dir)?path.join(dir,fs.readdirSync(dir).find(n=>/^ffmpeg.*exe$/.test(n))):'ffmpeg');
for(let i=0;i<1800;i++){
  const name=path.join(work,'frames',String(i).padStart(5,'0')+'.jpg');
  if(fs.statSync(name).size<3000)throw Error('Missing frame '+i);
}
const encode=spawnSync(ff,[
  '-hide_banner','-nostdin','-loglevel','error','-y','-framerate','30','-i',path.join(work,'frames','%05d.jpg'),'-i',path.join(work,'monday.wav'),
  '-t','60','-map','0:v:0','-map','1:a:0','-c:v','libx264','-preset','slow','-crf','15','-profile:v','high','-level:v','4.2',
  '-maxrate','30M','-bufsize','45M','-g','60','-vf','scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p',
  '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-x264-params','colorprim=bt709:transfer=bt709:colormatrix=bt709',
  '-c:a','aac','-b:a','256k','-ar','48000','-movflags','+faststart',
  '-metadata','title=Kontor - What needs me?', '-metadata','comment=Kontor | OpenUI | Sample data and recorded model responses',output
],{stdio:'inherit'});
if(encode.status!==0)throw encode.error||new Error('Encoding failed '+encode.status);
console.log(output,fs.statSync(output).size/1e6,'MB');
