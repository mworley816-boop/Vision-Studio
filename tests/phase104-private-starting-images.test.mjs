import test from 'node:test';import assert from 'node:assert/strict';import {verifyPrivateStartingImages as verify} from '../lib/cloud/private-starting-images.mjs';
const asset={storage_path:'owner/project/image.png',media_type:'image/png'};
const client=data=>({storage:{from(bucket){assert.equal(bucket,'vision-private');return {async download(path){assert.equal(path,asset.storage_path);return {data,error:null}}}}}});
test('accessible matching PNG signature passes',async()=>assert.equal(await verify(client(new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])])),[asset]),true));
test('missing or mismatched images block',async()=>{await assert.rejects(verify(client(null),[asset]));await assert.rejects(verify(client(new Blob(['not an image'])),[asset]));});
