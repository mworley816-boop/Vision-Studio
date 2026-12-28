import {storybookVoices} from './storybook-voices.mjs';
// Only private asset IDs are persisted. Signed playback links are short-lived.
export function validateProfile(profile) {
  for (const key of ['provider','model','version','voiceId','sampleId']) {
    const value=profile?.[key];
    if(typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>120)
      throw Error('Enter provider, voice ID, model, version and a reference recording.');
  }
  if(profile.provider==='On device'&&!localVoices.some(v=>v.voiceId===profile.voiceId&&v.model===profile.model&&v.version===profile.version&&(!v.pitch||v.pitch===profile.pitch)))throw Error('This local voice is unavailable.');
  if(profile.provider!=='On device'&&!/^[A-Za-z0-9_.:-]{8,120}$/.test(profile.voiceId))
    throw Error('Use an 8–120 character voice ID, never an API key.');
  for(const [key,min,max] of [['speed',0.5,2],['pitch',-12,12],['stability',0,1]]) {
    const value=profile[key];
    if(!Number.isFinite(value)||value<min||value>max) throw Error('Check '+key+' range.');
  }
  for(const key of ['pronunciation','direction']){
    if(typeof profile[key]!=='string'||profile[key].length>500) throw Error('Check voice notes.');
  }
}

export function lockVoice(bible,id,profile,assets,replace=false) {
  validateProfile(profile);
  const actor=bible.characters.find(c=>c.id===id);
  if(!actor) throw Error('Character unavailable.');
  const old=actor.voiceProfile;
  if(old&&!replace) throw Error('Choose Replace voice to change a lock.');
  if(!assets.some(a=>a.id===profile.sampleId&&a.media_type.startsWith('audio/')))
    throw Error('Choose private audio from this project.');
  if(old?.sampleId===profile.sampleId) throw Error('Review a different recording for the replacement.');
  const {available,...settings}=profile;
  const voiceProfile={...settings,locked:true,revision:(old?.revision??0)+1};
  return {...bible,characters:bible.characters.map(c=>c.id!==id?c:{
    ...c,voiceProfile,voiceHistory:old?[...(c.voiceHistory??[]),old]:c.voiceHistory??[]
  })};
}

// A saved ID alone cannot prove a provider still offers this exact version.
export function requireAvailableVoice(profile,catalog) {
  validateProfile(profile);
  if(profile.locked!==true||!Array.isArray(catalog)||!catalog.some(v=>v.available===true&&
    ['provider','voiceId','model','version'].every(k=>v[k]===profile[k])))
    throw Error('Voice unavailable or unverified. Pause for review.');
  return profile;
}

const seconds=t=>Number(t.split(':')[0])*60+Number(t.split(':')[1]);
export function sceneLines(scene,start) {
  if(scene.dialogue?.text) return [{speaker:scene.dialogue.speaker,text:scene.dialogue.text}];
  if(scene.narration) return [{speaker:'Narrator',text:scene.narration}];
  const lines=[];
  for(const line of String(scene.description??'').split('\n')){
    const m=line.match(/^\s*(\d+:\d\d(?:\.\d+)?)\s*[–-]\s*(\d+:\d\d(?:\.\d+)?)\s+(.+?)\s+\((Speak|Sing|Inner voice|Narration)\)\s+“(.+)”\s*$/u);
    if(m) lines.push({speaker:m[3],text:m[5],delivery:m[4],offset:seconds(m[1])-start,window:seconds(m[2])-seconds(m[1])});
  }
  return lines;
}

const revision='1939ad2a8e416c0acfeecc08a694d14ef25f2231';
export const localVoices=[
  ...['af_heart','am_michael','bf_emma','bm_george'].map(voiceId=>({voiceId,label:voiceId,pitch:0,version:'1.0-q8@'+revision})),
  ...storybookVoices.map(v=>({...v,version:'1.0-q8-story-v1@'+revision}))
].map(v=>({...v,provider:'On device',model:'Kokoro-82M',available:true}));
