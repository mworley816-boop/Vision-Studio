// Fixed loopback target and allowlisted native ComfyUI graph. No API nodes,
// external assets, credentials, generic workflow imports or paid fallback.
const host='http://127.0.0.1:8188';
const models={
 UNETLoader:['unet_name','wan2.2_ti2v_5B_fp16.safetensors'],
 CLIPLoader:['clip_name','umt5_xxl_fp8_e4m3fn_scaled.safetensors'],
 VAELoader:['vae_name','wan2.2_vae.safetensors']
};
const node=(class_type,inputs)=>({class_type,inputs});
export function wanGraph(text,seconds,seed){
 if(typeof text!=='string'||!text.trim()||text.length>1000||!Number.isInteger(seconds)||seconds<1||seconds>5||
    !Number.isSafeInteger(seed)||seed<0)throw Error('Enter a prompt and select 1–5 seconds.');
 return {
  1:node('UNETLoader',{unet_name:models.UNETLoader[1],weight_dtype:'default'}),
  2:node('CLIPLoader',{clip_name:models.CLIPLoader[1],type:'wan',device:'default'}),
  3:node('VAELoader',{vae_name:models.VAELoader[1]}),
  4:node('ModelSamplingSD3',{model:['1',0],shift:8}),
  5:node('CLIPTextEncode',{clip:['2',0],text:text.trim()}),
  6:node('CLIPTextEncode',{clip:['2',0],text:'blurry, subtitles, still frame, flicker, distorted anatomy'}),
  7:node('Wan22ImageToVideoLatent',{width:832,height:480,length:seconds*24+1,batch_size:1,vae:['3',0]}),
  8:node('KSampler',{model:['4',0],positive:['5',0],negative:['6',0],latent_image:['7',0],
    seed,steps:20,cfg:5,sampler_name:'uni_pc',scheduler:'simple',denoise:1}),
  9:node('VAEDecode',{samples:['8',0],vae:['3',0]}),
  10:node('CreateVideo',{images:['9',0],fps:24,bit_depth:'auto'}),
  11:node('SaveVideo',{video:['10',0],filename_prefix:'VisionStudio',format:'mp4',codec:'h264'})
 };
}
async function local(path,signal,init={}){
 const res=await fetch(host+path,{...init,credentials:'omit',redirect:'error',cache:'no-store',
  referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
 if(!res.ok)throw Error('Local ComfyUI returned HTTP '+res.status);
 return res;
}
export async function checkWan(signal){
 const info=await (await local('/object_info',signal)).json();
 for(const {class_type} of Object.values(wanGraph('check',1,0))){
  if(!info[class_type]||info[class_type].api_node)throw Error('Missing native ComfyUI node: '+class_type);
 }
 for(const [type,[field,name]] of Object.entries(models)){
  const values=info[type].input?.required?.[field];
  const options=Array.isArray(values?.[0])?values[0]:values?.[1]?.options;
  if(!Array.isArray(options)||!options.includes(name))throw Error('Install '+name+' in ComfyUI.');
 }
 return 'Local Wan models found.';
}
export async function generateWan(text,seconds,signal,progress){
 const graph=wanGraph(text,seconds,crypto.getRandomValues(new Uint32Array(1))[0]);
 await checkWan(signal);
 let task;
 try{
  const res=await local('/prompt',signal,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({prompt:graph,client_id:crypto.randomUUID()})});
  task=(await res.json()).prompt_id;
  if(typeof task!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(task))throw Error();
 }catch{throw Error('Submission uncertain. Check the local ComfyUI queue before starting another job.')}
 progress('Rendering in ComfyUI. Your video will also be saved in its output folder.');
 for(let i=0;i<1800;i++){
  signal.throwIfAborted();
  const entry=(await (await local('/history/'+task,signal)).json())[task];
  if(!entry){await new Promise(r=>setTimeout(r,2000));continue}
  if(entry.status?.status_str!=='success'||entry.status?.completed!==true)throw Error('ComfyUI stopped. Check the job in your local queue.');
  const output=entry.outputs?.['11'];
  const files=output?.images??output?.videos??output?.gifs;
  const file=files?.[0];
  if(files?.length!==1||file.type!=='output'||file.subfolder||!/^VisionStudio[_a-zA-Z0-9-]*\.mp4$/i.test(file.filename))
    throw Error('Check your ComfyUI output folder for the finished MP4.');
  const response=await local('/view?'+new URLSearchParams({filename:file.filename,type:'output'}),signal);
  if(Number(response.headers.get('content-length'))>100000000)throw Error('Open the large video directly in ComfyUI.');
  const blob=await response.blob();
  if(blob.size<12||blob.size>100000000||await blob.slice(4,8).text()!=='ftyp')throw Error('Local output is not a valid MP4.');
  return blob.slice(0,blob.size,'video/mp4');
 }
 throw Error('Check ComfyUI for the finished job. No second job was submitted.');
}
