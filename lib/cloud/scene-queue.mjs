const beats = [
 'Wide opening shot. Establish the setting as the main character enters.',
 'Tracking shot. The character moves toward a surprising discovery.',
 'Close-up. Show a decisive reaction and a change of direction.',
 'Wide finale. The action resolves as the camera pulls back.'
];

export function planShots(kind, idea, clips = []) {
 const limit = kind === 'music' ? 180 : kind === 'episode' ? 420 : 0;
 const lines = idea.split('\n').map(s=>s.trim()).filter(Boolean);
 const [premise,...speech]=(lines[0]??'').split('|');
 const scenes = clips.length ? clips : lines.length === 1 ?
  beats.map((beat,i)=>({
   description:premise+' '+beat+(!i&&speech.length?'|'+speech.join('|'):''),
   durationSeconds:5
  })) : lines.map(description=>({description,durationSeconds:5}));
 const total = scenes.reduce((sum,s)=>sum+s.durationSeconds,0);
 if(!total || total>limit || scenes.some(s=>!Number.isInteger(s.durationSeconds)||s.durationSeconds<1))
  throw Error('Choose whole seconds within the '+limit+' second project limit.');
 return scenes.flatMap(({description,durationSeconds,sceneOffsetSeconds})=>{
  const [prompt,...dialogue]=description.split('|');
  const line=dialogue.join('|').trim();
  if(!prompt.trim()||prompt.length>1000||line.length>400)
   throw Error('Each shot needs a prompt up to 1,000 characters and optional dialogue up to 400.');
  return Array.from({length:Math.ceil(durationSeconds/5)},(_,i)=>({
   prompt:prompt.trim(),seconds:Math.min(5,durationSeconds-i*5),line:i||sceneOffsetSeconds?'':line,voice:'af_heart'
  }));
 });
}

export function nextShot(shots, review) {
 if(!shots.length)throw Error('Create a shot list first.');
 for(const [index,shot] of shots.entries()){
  if(shot.cues?.some(c=>!c.audio)||!shot.video || (shot.line.trim()&&!shot.audio))return {action:'generate',index};
  if(review && !shot.approved)return {action:'review',index};
 }
 return {action:'assemble',index:0};
}

// A speaker prefix is metadata, never part of the spoken text.
export function castDialogue(shots,cast){
 const voices=new Map();
 for(const {label,voiceId} of cast){
  for(const name of label.split(' · ').slice(0,2))voices.set(name.toLowerCase(),voiceId);
 }
 return shots.map(shot=>{
  const match=/^([^:]{1,50}):\s*(.+)$/.exec(shot.line);
  const voice=match&&voices.get(match[1].trim().toLowerCase());
  return voice?{...shot,line:match[2],voice}:shot;
 });
}
