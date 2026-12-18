import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreCloudPreviewAssignments,saveCloudPreviewAssignments} from '../lib/cloud/preview-assignments.mjs';
const owner='10000000-0000-4000-8000-000000000001',projectId='20000000-0000-4000-8000-000000000002',productionId='30000000-0000-4000-8000-000000000003',asset='40000000-0000-4000-8000-000000000004';
const scenes=[{id:'s1',description:'One',duration:5,approved:true},{id:'s2',description:'Two',duration:5,approved:false}];
const storyboard={scenes,notes:'keep'};
const available=[{id:asset,media_type:'video/mp4'}];
const assignments={s1:asset,s2:asset};
function fixture({revision=7,media=[{id:asset}],conflict=false,enrolled=true}={}) {
 const calls=[],writes=[];
 const client={auth:{getUser:async()=>({data:{user:{id:owner}}})},from(table){
  const filters={},state={};
  const q={select(fields){state.fields=fields;return q},eq(key,value){filters[key]=value;return q},in(key,value){filters[key]=value;return q},update(value){state.update=value;return q},async maybeSingle(){
   calls.push({table,filters:{...filters},...state});
   if(table==='studio_owners')return {data:enrolled?{user_id:owner}:null};
   if(state.update){writes.push(state.update);return {data:conflict?null:{revision:state.update.revision}}}
   return {data:{revision,storyboard}};
  },then(resolve,reject){calls.push({table,filters:{...filters},...state});return Promise.resolve({data:media}).then(resolve,reject)}};
  return q;
 }};
 return {client,calls,writes};
}
test('cloud mapping restores only current validated production videos',()=>{
 assert.equal(restoreCloudPreviewAssignments(storyboard,7,available),null);
 const saved={...storyboard,previewSceneAssignments:{revision:8,assignments:{...assignments,extra:asset}}};
 assert.deepEqual(restoreCloudPreviewAssignments(saved,8,available),assignments);
 assert.deepEqual(restoreCloudPreviewAssignments(saved,9,available),{});
 assert.deepEqual(restoreCloudPreviewAssignments(saved,8,[]),{});
 assert.deepEqual(restoreCloudPreviewAssignments(saved,8,[{id:asset,media_type:'image/png'}]),{});
 assert.deepEqual(restoreCloudPreviewAssignments({...saved,previewSceneAssignments:null},8,available),{});
});
test('cloud save verifies owner, project, production, current revision and video ownership without changing scenes or budget',async()=>{
 const {client,calls,writes}=fixture();
 assert.deepEqual(await saveCloudPreviewAssignments(client,{projectId,productionId,revision:7,assignments}),{revision:8});
 assert.deepEqual(writes,[{revision:8,storyboard:{...storyboard,previewSceneAssignments:{revision:8,assignments}}}]);
 assert.deepEqual(calls.find(c=>c.table==='studio_assets').filters,{owner_id:owner,project_id:projectId,production_id:productionId,media_type:['video/mp4','video/webm'],id:[asset]});
 assert.deepEqual(calls.find(c=>c.update).filters,{id:productionId,project_id:projectId,owner_id:owner,revision:7});
});
test('stale, unauthorized, incomplete or foreign mappings fail closed',async()=>{
 for(const [options,input,pattern] of [
  [{revision:8},assignments,/changed elsewhere/],
  [{enrolled:false},assignments,/owner access/],
  [{},{s1:asset},/Assign every/],
  [{media:[]},assignments,/unavailable/]
 ]){
  const {client,writes}=fixture(options);
  await assert.rejects(saveCloudPreviewAssignments(client,{projectId,productionId,revision:7,assignments:input}),pattern);
  assert.equal(writes.length,0);
 }
 const {client}=fixture({conflict:true});
 await assert.rejects(saveCloudPreviewAssignments(client,{projectId,productionId,revision:7,assignments}),/changed elsewhere/);
});
test('cloud clear writes tombstone to prevent cross-device resurrection of browser cache',async()=>{
 const {client,writes,calls}=fixture();
 await saveCloudPreviewAssignments(client,{projectId,productionId,revision:7,assignments:null});
 assert.deepEqual(writes,[{revision:8,storyboard:{...storyboard,previewSceneAssignments:null}}]);
 assert.equal(calls.some(c=>c.table==='studio_assets'),false);
});
