import {eyeContinuity} from './eye-continuity.mjs';
import {sceneLines,localVoices,requireAvailableVoice} from '../voice-library.mjs';
import {storybookVoices} from '../storybook-voices.mjs';

// Return only local rendering instructions, never audition IDs or provider settings.
export function movieScenes(scenes,bible){
 let start=0;
 const cast=Array.isArray(bible?.characters)?bible.characters:[];
 return scenes.map(scene=>{
  const lines=sceneLines(scene,start);
  const actions=[];
  const relative=(time)=>{
   const [minutes,seconds]=time.split(':');
   return Number(minutes)*60+Number(seconds)-start;
  };
  for(const line of String(scene.description??'').split('\n')){
   const match=line.match(/^\s*\d+\.\d+\s+(\d+:\d\d(?:\.\d+)?)\s*[–-]\s*(\d+:\d\d(?:\.\d+)?)\s+(.+)$/);
   if(match)actions.push({from:relative(match[1]),to:relative(match[2]),motion:match[3].trim()});
  }
  start+=scene.duration;
  const actors=cast.filter(c=>scene.characterIds?.includes(c.id));
  const eyeRule=eyeContinuity(actors);
  const look=[eyeRule,bible?.style,...actors.map(c=>[c.name,c.description,c.wardrobe].filter(Boolean).join(', '))]
   .filter(Boolean).join('. ').slice(0,500);
  let end=0;
  const cues=lines.map(line=>{
   const name=String(line.speaker??'').trim().toLowerCase();
   const actor=cast.find(c=>c.name?.trim().toLowerCase()===name);
   const profile=actor?.voiceProfile;
   let voice=actor?.voiceId||storybookVoices.find(v=>v.label.toLowerCase().split(' · ').slice(0,2).includes(name))?.voiceId||'af_heart';
   if(profile){
    try{voice=requireAvailableVoice(profile,localVoices).voiceId}
    catch{voice=null}
   }
   if(!localVoices.some(v=>v.voiceId===voice))voice=null;
   const offset=line.offset??0,seconds=line.window??scene.duration;
   const valid=offset>=end&&seconds>0&&offset+seconds<=scene.duration+0.001;
   end=offset+seconds;
   return {speaker:line.speaker||'Narrator',text:line.text,voice,speed:profile?.speed??1,offset,seconds,valid};
  });
  return {id:scene.id,look,cues,...(eyeRule?{eyeRule}:{}),...(actions.length?{actions}:{})};
 });
}

export function productionShots(clips,scenes,plan){
 return clips.flatMap(clip=>{
  const scene=scenes.find(s=>s.id===clip.sceneId);
  if(!scene)return plan(clip);
  const visual=clip.description.split(/Estimated episode times/i)[0].trim();
  const shots=plan({...clip,description:visual||clip.description});
  let start=clip.sceneOffsetSeconds;
  return shots.map(shot=>{
   const cues=scene.cues.filter(c=>{
    if(!c.valid||!c.voice||!c.text?.trim()||c.text.length>400)
     throw Error('Check timing, line length and local voice for '+c.speaker+' in the storyboard and Voices.');
    return c.offset>=start&&c.offset<start+shot.seconds;
   }).map(c=>({...c,offset:c.offset-start}));
   const motions=scene.actions?.filter(a=>a.from<start+shot.seconds&&a.to>start).map(a=>a.motion);
   if(motions?.length)shot.prompt=[...motions,shot.prompt].join(' ').slice(0,1000);
   start+=shot.seconds;
   return {...shot,referenceAssetId:clip.referenceAssetId,look:scene.look,cues,line:scene.cues.length?'':shot.line};
  });
 });
}
