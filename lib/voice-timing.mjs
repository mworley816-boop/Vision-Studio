import {sceneLines,requireAvailableVoice} from './voice-library.mjs';
/** Offline voice casting and dialogue timing; no synthetic audio is produced. */
const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
export function buildVoiceCast(bible={}) {
 const cast=new Map();
 for(const character of bible.characters??[]){
  if(!character?.id||!clean(character.name))continue;
  const key=clean(character.name).toLocaleLowerCase();
  if(cast.has(key))throw new Error(`Duplicate character name: ${character.name}`);
  cast.set(key,{characterId:character.id,name:clean(character.name),voiceDescription:clean(character.voice),profile:character.voiceProfile,voiceId:character.voiceProfile ? (character.voiceProfile.locked===true?character.voiceProfile.voiceId:null) : clean(character.voiceId,120)||null});
 }
 return cast;
}
export function estimateSpeechSeconds(words,{wordsPerMinute=135,pauseSeconds=0.35}={}){
 if(!Number.isFinite(wordsPerMinute)||wordsPerMinute<60||wordsPerMinute>240)throw new Error('Speech rate must be 60–240 WPM');
 if(!Number.isFinite(pauseSeconds)||pauseSeconds<0||pauseSeconds>10)throw new Error('Invalid pause');
 const count=clean(words,8000).split(/\s+/).filter(Boolean).length;
 return count?Math.round((count*60/wordsPerMinute+pauseSeconds)*100)/100:0;
}
/** @param {{storyboard?: {scenes: any[]}, bible?: any, voiceCatalog?: any[], wordsPerMinute?: number}} options */
export function planDialogueTiming({storyboard,bible={},voiceCatalog,wordsPerMinute=135}={}){
 if(!Array.isArray(storyboard?.scenes))throw new Error('Storyboard scenes required');
 const cast=buildVoiceCast(bible),warnings=[],cues=[];
 let start=0;
 storyboard.scenes.forEach((scene,index)=>{
  const duration=Number(scene.duration);
  if(!Number.isFinite(duration)||duration<=0)throw new Error(`Invalid scene duration at ${index+1}`);
  let previousEnd=0;
  const lines=sceneLines(scene,start);
  if(!scene.dialogue?.text&&!scene.narration&&scene.description?.includes('Estimated episode times')&&
    (!lines.length||lines.length!==(scene.description.match(/“/g)??[]).length)) warnings.push('Check timed dialogue in scene '+(index+1));
  for(const [lineIndex,line] of lines.entries()){
   const speech=clean(line.text,8000),speaker=clean(line.speaker);
   const offset=line.offset??0,window=line.window??duration;
   if(offset<previousEnd-0.001||window<=0||offset+window>duration+0.001)warnings.push('Check cue timing in scene '+(index+1));
   previousEnd=offset+window;
   const actor=cast.get(speaker.toLocaleLowerCase());
   const profile=actor?.profile;
   if(profile){
    try{requireAvailableVoice(profile,voiceCatalog)}
    catch{warnings.push(speaker+' voice unavailable or unverified. Pause for review.')}
   }
   const rate=Number.isFinite(profile?.speed)?profile.speed:1;
   const estimatedSeconds=estimateSpeechSeconds(speech,{wordsPerMinute:Math.min(240,Math.max(60,wordsPerMinute*rate))});
   const cue={lineIndex,delivery:line.delivery,profile,sceneId:scene.id,sceneIndex:index,speaker,text:speech,characterId:actor?.characterId??null,voiceId:actor?.voiceId??null,startSeconds:Math.round((start+offset)*100)/100,estimatedSeconds,sceneSeconds:duration,overrunSeconds:Math.max(0,Math.round((estimatedSeconds-window)*100)/100)};
   cues.push(cue);
   if(!actor)warnings.push(`Scene ${index+1}: ${speaker} has no voice assignment in the Visual Bible`);
   else if(!actor.voiceId)warnings.push(`Scene ${index+1}: ${speaker} needs a provider voice ID before synthesis`);
   if(cue.overrunSeconds>0)warnings.push(`Scene ${index+1}: speech exceeds scene duration by ${cue.overrunSeconds}s`);
  }
  start+=duration;
 });
 return {runtimeSeconds:Math.round(start*100)/100,cues,warnings,readyForSynthesis:warnings.length===0};
}
