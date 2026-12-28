type Depth={width:number;height:number;pixels:Uint8Array};
type Notify=(message:string)=>void;
type Input={action:'voice';voice:string;text:string;speed:number}|{action:'depth';image:Blob};

function infer(input:Input,signal:AbortSignal,notify:Notify):Promise<Depth&{wav:Blob}>{
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const worker=new Worker('/studio-ai/inference.js',{type:'module'});
  const name=input.action==='voice'?'voice':'depth';
  const cleanup=()=>{worker.terminate();clearTimeout(timeout);signal.removeEventListener('abort',cancel)};
  const fail=()=>{cleanup();reject(Error('Could not run the '+name+' model. Check your connection and free memory, then try again.'))};
  const timeout=setTimeout(fail,300000);
  const cancel=()=>{cleanup();reject(Error('Stopped'))};
  signal.addEventListener('abort',cancel,{once:true});
  worker.onerror=fail;
  worker.onmessage=({data})=>{
   if(data.error)return fail();
   if(typeof data.loading==='number'){
    notify(data.loading>=100?'Running the '+name+' model…':'Loading the '+name+' model · '+data.loading+'%');return;
   }
   cleanup();resolve(data);
  };
  notify('Starting the '+name+' model on this device…');
  worker.postMessage(input);
 });
}

export async function speak(text:string,voice:string,signal:AbortSignal,notify:Notify,speed=1){
 if(!text.trim()||text.length>400)throw Error('Enter up to 400 characters.');
 const {wav}=await infer({action:'voice',text:text.trim(),voice,speed},signal,notify);
 if(!(wav instanceof Blob)||wav.size<100)throw Error('No speech was produced.');
 return wav;
}

export async function motionClip(image:Blob,line:string,voice:string,seconds:number,signal:AbortSignal,notify:Notify){
 if(!image.size||image.size>10485760||!['image/jpeg','image/png','image/webp'].includes(image.type))throw Error('Choose a JPG, PNG or WebP file up to 10 MB.');
 const voiced=!!line.trim();
 const formats=voiced?['video/webm;codecs=vp8,opus','video/mp4']:['video/webm;codecs=vp8','video/mp4'];
 const mimeType=typeof MediaRecorder!=='undefined'&&formats.find(f=>MediaRecorder.isTypeSupported(f));
 if(!mimeType)throw Error('This browser cannot record video. Try a recent Chrome or Safari version.');
 const audio=voiced?new AudioContext():null;
 let recorder:MediaRecorder|undefined,stream:MediaStream|undefined;
 try{
  await audio?.resume();
  const bitmap=await createImageBitmap(image);
  const scale=768/Math.max(bitmap.width,bitmap.height);
  const w=2*Math.max(1,Math.round(bitmap.width*scale/2)),h=2*Math.max(1,Math.round(bitmap.height*scale/2));
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx){bitmap.close();throw Error('Canvas unavailable.')}
  ctx.drawImage(bitmap,0,0,w,h);bitmap.close();
  const source=new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer);
  const small=await new Promise<Blob>((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(Error('Could not read image.'))));
  const {pixels,width,height}=await infer({action:'depth',image:small},signal,notify);
  if(width!==w||height!==h||pixels?.length!==w*h)throw Error('Depth map is incomplete.');
  const narration=audio?await audio.decodeAudioData(await (await speak(line,voice,signal,notify)).arrayBuffer()):null;
  const duration=Math.max(seconds,(narration?.duration??0)+0.45);
  if(duration>60)throw Error('Shorten the dialogue to fit one minute.');
  const frame=ctx.createImageData(w,h),out=new Uint32Array(frame.data.buffer);
  // Project camera translation through the estimated inverse depth. Iterate
  // twice to find the source ray and overscan to keep borders covered.
  const draw=(t:number)=>{
   const x=w*0.038*Math.cos(Math.PI*t),zoom=0.915-0.035*t;
   for(let row=0;row<h;row++){
    const base=w*Math.round((row-h/2)*zoom+h/2);
    for(let col=0;col<w;col++){
     const u=(col-w/2)*zoom+w/2;
     let sample=Math.floor(u);
     for(let i=0;i<2;i++)sample=Math.max(0,Math.min(w-1,Math.floor(u+x*(pixels[base+sample]/255-0.25))));
     out[row*w+col]=source[base+sample];
    }
   }
   ctx.putImageData(frame,0,0);
  };
  signal.throwIfAborted();
  draw(0);
  stream=canvas.captureStream(24);
  let speech:AudioBufferSourceNode|undefined;
  if(audio&&narration){
   const dest=audio.createMediaStreamDestination();
   speech=audio.createBufferSource();speech.buffer=narration;speech.connect(dest);
   stream.addTrack(dest.stream.getAudioTracks()[0]);
  }
  const chunks:Blob[]=[];
  const rec=recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:2200000});
  notify('Recording your clip. Keep this tab visible.');
  await new Promise<void>((resolve,reject)=>{
   let raf=0;
   const cleanup=()=>{cancelAnimationFrame(raf);signal.removeEventListener('abort',cancel);document.removeEventListener('visibilitychange',visibility)};
   function cancel(){cleanup();reject(Error('Recording interrupted. Keep this tab visible.'))}
   function visibility(){if(document.hidden)cancel()}
   rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   rec.onerror=cancel;rec.onstop=()=>{cleanup();resolve()};
   rec.start(500);
   signal.addEventListener('abort',cancel,{once:true});document.addEventListener('visibilitychange',visibility);
   const start=performance.now();speech?.start((audio?.currentTime??0)+0.15);
   let last=-Infinity;
   const tick=(now:number)=>{
    const t=Math.max(0,(now-start)/(duration*1000));
    if(t>=1){rec.stop();return}
    if(now-last>=38){draw(t);last=now}
    raf=requestAnimationFrame(tick);
   };
   tick(start);
  });
  if(!chunks.length)throw Error('No video frames recorded.');
  return new Blob(chunks,{type:mimeType.split(';')[0]});
 }finally{
  if(recorder?.state==='recording')recorder.stop();
  stream?.getTracks().forEach(track=>track.stop());
  await audio?.close();
 }
}
