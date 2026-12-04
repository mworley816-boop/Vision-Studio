import {buildVideoAssemblyPlan} from './video-assembly-plan.mjs';
/** Millisecond audio placement plan only; no media probing or rendering. */
export function buildAudioTimelinePlan(input={}){
 const safe={generationEnabled:false,providerCalled:false,jobCreated:false,paymentAuthorized:false,exportAuthorized:false};
 const block=reason=>Object.freeze({status:'blocked',reason,...safe});
 const video=buildVideoAssemblyPlan(input);
 if(video.status!=='assembly_plan_only')return block(video.reason);
 const durationMs=video.totalDurationSeconds*1000;
 const tracks=input.audioTracks;
 if(!Array.isArray(tracks)||tracks.length<1||tracks.length>500)return block('Provide 1 to 500 audio placements');
 const ids=new Set(),placements=[];
 for(const track of tracks){
  if(!track||typeof track.id!=='string'||!track.id.trim()||ids.has(track.id)||typeof track.assetId!=='string'||!track.assetId.trim()||track.assetId.length>256)return block('Unique audio placement and asset references required');
  if(!['music','dialogue','effects'].includes(track.role))return block('Invalid audio role');
  const {startMs,sourceOffsetMs,sourceDurationMs,lengthMs}=track;
  if(![startMs,sourceOffsetMs,sourceDurationMs,lengthMs].every(Number.isSafeInteger)||startMs<0||sourceOffsetMs<0||sourceDurationMs<1||lengthMs<1||lengthMs>durationMs-startMs||lengthMs>sourceDurationMs-sourceOffsetMs)return block('Audio placement exceeds video or declared source duration');
  const gain=track.gain??1;
  if(typeof gain!=='number'||!Number.isFinite(gain)||gain<0||gain>1)return block('Audio gain must be between zero and one');
  ids.add(track.id);
  placements.push(Object.freeze({id:track.id,assetId:track.assetId,role:track.role,startMs,endMs:startMs+lengthMs,sourceOffsetMs,lengthMs,gain}));
 }
 placements.sort((a,b)=>a.startMs-b.startMs);
 return Object.freeze({status:'audio_timeline_plan_only',video,placements:Object.freeze(placements),durationMs,requiresMediaVerification:true,requiresAudioMixing:true,...safe});
}
