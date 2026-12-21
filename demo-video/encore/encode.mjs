// Usage: FFMPEG_PATH pointing to a local FFmpeg build with libx264.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
const work=path.join(os.tmpdir(),'kontor-film3');
const output=fileURLToPath(new URL('../kontor-headliner-extended-v3.mp4',import.meta.url));
const original=fileURLToPath(new URL('../kontor-headliner-v2.mp4',import.meta.url));
const dir=path.join(os.tmpdir(),'kontor-film1','bin','imageio_ffmpeg','binaries');
const ff=process.env.FFMPEG_PATH||(fs.existsSync(dir)?path.join(dir,fs.readdirSync(dir).find(n=>/^ffmpeg.*exe$/.test(n))):'ffmpeg');
for(let i=0;i<840;i++){
  const name=path.join(work,'frames',String(i).padStart(5,'0')+'.jpg');
  if(fs.statSync(name).size<3000)throw Error('Missing frame '+i);
}
function run(...args){
  const res=spawnSync(ff,['-hide_banner','-nostdin','-loglevel','error','-y',...args],{stdio:'inherit'});
  if(res.status!==0)throw res.error||Error('FFmpeg returned '+res.status);
}
// Join the video without transcoding the original festival film.
const intro=path.join(work,'festival.mp4'),outro=path.join(work,'encore.mp4');
const list=path.join(work,'join.ffconcat');
const originalAudio=path.join(os.tmpdir(),'kontor-film2','showtime.wav');
run('-i',original,'-an','-c:v','copy',intro);
run('-framerate','30','-i',path.join(work,'frames','%05d.jpg'),'-t','28','-an','-c:v','libx264','-preset','slow','-crf','15','-profile:v','high','-level:v','4.2',
  '-maxrate','30M','-bufsize','45M','-g','60','-vf','scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p',
  '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-x264-params','colorprim=bt709:transfer=bt709:colormatrix=bt709',
  outro);
fs.writeFileSync(list,"ffconcat version 1.0\nfile festival.mp4\nduration 60\nfile encore.mp4\n");
run('-f','concat','-safe','1','-i',list,'-i',fs.existsSync(originalAudio)?originalAudio:original,'-i',path.join(work,'showtime.wav'),
  '-filter_complex','[1:a]atrim=end_sample=2880000,asetpts=PTS-STARTPTS[orig];[orig][2:a]concat=n=2:v=0:a=1[a]',
  '-map','0:v:0','-map','[a]','-c:v','copy','-c:a','aac','-b:a','256k','-ar','48000','-movflags','+faststart',
  '-metadata','title=Kontor - The Headliner (Extended)','-metadata','comment=Festival, app development and family life',output);
console.log(output,fs.statSync(output).size/1e6,'MB');
