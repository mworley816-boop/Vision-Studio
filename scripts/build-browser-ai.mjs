import {build} from 'esbuild';
import {copyFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const dir='public/studio-ai';
mkdirSync(dir,{recursive:true});
const dist=resolve('node_modules/@huggingface/transformers/dist');
await build({entryPoints:['browser-ai/inference.mjs'],bundle:true,format:'esm',platform:'browser',
 minify:true,outfile:dir+'/inference.js',legalComments:'eof',
 alias:{'@huggingface/transformers':dist+'/transformers.min.js'}});
for(const ext of ['mjs','wasm']){
 const file='ort-wasm-simd-threaded.jsep.'+ext;
 copyFileSync(dist+'/'+file,dir+'/'+file);
}
copyFileSync('node_modules/@huggingface/transformers/LICENSE',dir+'/Apache-2.0.txt');

// Cloudflare's per-asset limit is 25 MiB. Publish only fixed, verified
// public model revisions, in chunks that can be cached independently.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const models=JSON.parse(readFileSync('browser-ai/models.json','utf8'));
const digest=b=>createHash('sha256').update(b).digest('hex');
for(const [key,{revision,size,sha}] of Object.entries(models)){
 const url=key.replace('/resolve/main/','/resolve/'+revision+'/');
 const chunkSize=16*1024*1024;
 const parts=Array.from({length:Math.ceil(size/chunkSize)},(_,i)=>dir+'/'+sha+'-'+i+'.bin');
 if(parts.every(p=>existsSync(p))&&digest(Buffer.concat(parts.map(p=>readFileSync(p))))===sha)continue;
 const voice=key.match(/\/voices\/([a-z_]+\.bin)$/)?.[1];
 const path=voice&&'node_modules/kokoro-js/voices/'+voice;
 const bundled=path&&existsSync(path)&&readFileSync(path);
 const bytes=bundled&&digest(bundled)===sha?bundled:execFileSync('curl',['--retry','2','--max-time','120','--proto','=https','--proto-redir','=https','-fsSL',url],{maxBuffer:size+1024});
 if(bytes.length!==size||digest(bytes)!==sha)throw Error('Model integrity check failed: '+key);
 parts.forEach((p,i)=>writeFileSync(p,bytes.subarray(i*chunkSize,(i+1)*chunkSize)));
}
