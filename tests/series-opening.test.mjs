import test from 'node:test';
import assert from 'node:assert/strict';
import {seriesOpening,storyClips} from '../lib/cloud/series-opening.mjs';
const assetId='12345678-1234-4567-8123-123456789abc';
const bible={seriesOpening:{assetId,productionId:'current',sceneId:'first'}};
const session={kind:'episode',productionId:'current',clips:['first','first','second'].map(sceneId=>({sceneId}))};
test('replace only the designated lead scene, keeping the original plan intact',()=>{
 const opening=seriesOpening(session,bible);
 assert.equal(opening.assetId,assetId);
 assert.deepEqual(storyClips({...session,opening}),[{sceneId:'second'}]);
 assert.equal(session.clips.length,3);
});
test('future episodes inherit the intro without losing their first scene',()=>{
 const opening=seriesOpening({...session,productionId:'next'},bible);
 assert.deepEqual(opening,{assetId,skipScene:null});
 assert.equal(storyClips({...session,opening}).length,3);
});
test('no music-video changes or untrusted paths',()=>{
 assert.equal(seriesOpening({...session,kind:'music'},bible),null);
 assert.equal(seriesOpening(session,{}),null);
 assert.throws(()=>seriesOpening(session,{seriesOpening:{assetId:'../path'}}));
});
