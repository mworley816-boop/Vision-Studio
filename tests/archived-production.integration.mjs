import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sha256} from '../lib/cloud/asset-registry.mjs';
import {buildRunwayClipJobPlan} from '../lib/cloud/runway-clip-job-binding.mjs';
import {renderArchivedProduction} from '../scripts/render-archived-production.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('assemble archived clips by exact binding in both modes and reject corrupted outputs',async t=>{
 const root=mkdtempSync(join(tmpdir(),'studio-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const projectId=id(1),productionId=id(2),owner_id=id(3),input={projectId,productionId,maximumClipSeconds:5};
 const scenes=[{id:'opening',description:'Opening scene',duration:6}];
 const plan=await buildRunwayClipJobPlan({...input,revision:3,scenes});
 const production={id:productionId,project_id:projectId,owner_id,revision:3,title:'Film',kind:'music',budget_cents:500,storyboard:{scenes}};
 const tables={studio_owners:[{user_id:owner_id}],studio_projects:[{id:projectId,owner_id,revision:1,kind:'music',visual_bible:{}}],
  studio_productions:[production],studio_assets:[],studio_paid_jobs:[]};
 const files=new Map();
 for(const clip of plan.clips){
  const i=clip.clipIndex,file=join(root,i+'.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color='+(i?'blue':'red')+':s=160x90:r=30:d='+clip.durationSeconds,'-c:v','libx264',file]);
  const bytes=readFileSync(file),digest=sha256(bytes),jobId=id(10+i);
  const storage_path=owner_id+'/'+projectId+'/runway-'+jobId+'-'+digest+'.mp4';
  files.set(storage_path,new Blob([bytes]));
  tables.studio_assets.push({id:id(20+i),project_id:projectId,production_id:productionId,owner_id,storage_path,media_type:'video/mp4'});
  tables.studio_paid_jobs.unshift({id:jobId,owner_id,production_id:productionId,provider:'runway',status:'completed',
   actual_charge_cents:10,max_charge_cents:20,runway_output_sha256:digest,idempotency_key:clip.idempotencyKey});
 }
 const client={auth:{getUser:async()=>({data:{user:{id:owner_id}}})},storage:{from:()=>({download:async path=>({data:files.get(path)})})},
  from(name){
   let rows=tables[name];
   const q={select(){return q},eq(k,v){rows=rows.filter(x=>x[k]===v);return q},
    single:async()=>({data:rows.length===1?rows[0]:null}),maybeSingle:async()=>q.single(),
    then(resolve){resolve({data:rows,count:rows.length})}};
   return q;
  }};
 for(const mode of ['auto','approval']){
  production.mode=mode;
  const output=join(root,mode+'.mp4');
  const result=await renderArchivedProduction({client,input,output});
  assert.equal(result.durationSeconds,6);
  for(const at of [1,5.5]){
   const rgb=execFileSync('ffmpeg',['-v','error','-ss',String(at),'-i',output,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-']);
   assert.ok(at===1?rgb[0]>rgb[2]+100:rgb[2]>rgb[0]+100);
  }
 }
 const path=tables.studio_assets[0].storage_path;
 files.set(path,files.get(tables.studio_assets[1].storage_path));
 const output=join(root,'bad.mp4');
 await assert.rejects(renderArchivedProduction({client,input,output}),/checksum/);
 assert.equal(existsSync(output),false);
});
