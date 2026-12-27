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
