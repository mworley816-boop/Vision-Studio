import {localVoices} from '../lib/voice-library.mjs';
import {env,pipeline,RawImage} from '@huggingface/transformers';
import {KokoroTTS} from 'kokoro-js';

import models from './models.json';

// Intercept the libraries' fixed model URLs inside this worker only. Fetch
// same-origin static files. Neither prompts nor private images leave the device.
const read=self.fetch.bind(self);
self.fetch=async (request,init)=>{
 const url=new URL(request instanceof Request?request.url:request,self.location.href);
 if(url.origin===self.location.origin)return read(request,init);
 const model=models[url.href];
 if(!model)throw Error('Unrecognized model file');
 const {sha,size}=model;
 const bytes=new Uint8Array(size);
 for(let offset=0,index=0;offset<size;index++){
  const res=await read(new URL('./'+sha+'-'+index+'.bin',self.location.href),{credentials:'omit',redirect:'error'});
  if(!res.ok)throw Error('Model unavailable');
  const data=new Uint8Array(await res.arrayBuffer());
  if(data.length!==Math.min(16*1024*1024,size-offset))throw Error('Incomplete model');
  bytes.set(data,offset);offset+=data.length;
  self.postMessage({loading:Math.round(100*offset/size)});
 }
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==sha)throw Error('Model integrity check failed');
 return new Response(bytes,{headers:{'Content-Length':String(size),'Content-Type':url.pathname.endsWith('.json')?'application/json':'application/octet-stream'}});
};
env.allowLocalModels=false;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.wasmPaths=new URL('./',self.location.href).href;
let speech,depth;
const progress_callback=event=>{
 if(event.status==='progress'&&event.total>500000&&Number.isFinite(event.progress))
  self.postMessage({loading:Math.round(event.progress)});
};
self.onmessage=async({data})=>{
 try{
  if(data.action==='voice'){
   speech??=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm',progress_callback});
   const preset=localVoices.find(v=>v.voiceId===data.voice);
   if(!preset)throw Error('Unavailable local voice');
   // Compensate for faster playback so the requested dialogue pace stays stable.
   const ratio=2**(preset.pitch/12);
   const audio=await speech.generate(data.text,{voice:data.voice,speed:(data.speed??1)/ratio});
   audio.sampling_rate=Math.round(audio.sampling_rate*ratio);
   const wav=audio.toBlob();
   self.postMessage({wav});
  }else if(data.action==='depth'){
   depth??=await pipeline('depth-estimation','onnx-community/depth-anything-v2-small',{dtype:'q8',device:'wasm',progress_callback});
   const img=await RawImage.fromBlob(data.image);
   const result=await depth(img);
   const map=result.depth;
   self.postMessage({width:map.width,height:map.height,pixels:map.data});
  }else throw Error('Unknown generation mode');
 }catch(e){
  console.warn('Local inference failed',e.message);
  self.postMessage({error:true});
 }
};
