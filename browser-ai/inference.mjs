import {env,pipeline,RawImage} from '@huggingface/transformers';
import {KokoroTTS} from 'kokoro-js';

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
   const audio=await speech.generate(data.text,{voice:data.voice});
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
