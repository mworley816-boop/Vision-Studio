import {listStudioVoices} from "../../../lib/cloud/elevenlabs.mjs";
import {NextResponse} from 'next/server';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {requireStudioOwner} from '../../../lib/cloud/owner-access.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if(!origin||origin!==new URL(request.url).origin)return NextResponse.json({error:'Origin mismatch'},{status:403,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:'Cloud authentication unavailable'},{status:503,headers});
 const reply=(message:string,clips:any[]=[])=>NextResponse.json({message,clips},{headers});
 try{
  const jar=await cookies();
  const client=createServerClient(url,key,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
  await requireStudioOwner(client);
  const {slot}=await request.json();
  if(!Number.isInteger(slot)||slot<1||slot>21)return reply('Invalid slot');
  const table=()=>client.from('bb02_recordings');
  const prior=await table().select('slot,result').lte('slot',Math.min(4,slot));
  if(prior.error)return reply('Storage unavailable');
  const done=await table().select('slot').eq('slot',slot).maybeSingle();
  if(done.error||done.data)return reply('Check saved results before continuing');
  const cast=['Xy','Mimi','Tully','Lumi'];
  const ids:Record<string,string>={};
  for(const row of prior.data){
    if(!row.result?.voice_id)return reply('Incomplete cast');
    ids[cast[row.slot-1]]=row.result.voice_id;
  }
  if(prior.data.length!==Math.min(4,slot-1))return reply('Save voices in order');
  const {env}=await getCloudflareContext({async:true});
  const apiKey=String((env as Record<string,unknown>).ELEVENLABS_API_KEY||'').trim();
  const auth={'xi-api-key':apiKey};
  const balance=await fetch('https://api.elevenlabs.io/v1/user/subscription',{headers:auth,redirect:'manual'});
  if(!balance.ok)return reply('Balance unavailable');
  const b:any=await balance.json();
  if(b.can_extend_character_limit!==false||b.character_limit!==40000||!Number.isSafeInteger(b.character_count)||b.character_count>8000)return reply('Stopped by included credit check');
  let body:any;
  if(slot<=4){
   const role=cast[slot-1];
   const {data}=await client.from('bb02_voice_trials').select('previews,selected_option').eq('role',role).single();
   if(data?.selected_option!==2||!data.previews[1].id)return reply('Selection changed');
   body={voice_name:'Blooming Burrow - '+role,voice_description:'Original cartoon performance for '+role+' in Blooming Burrow Stories. Selected audition two.',generated_voice_id:data.previews[1].id};
  }else{
   const catalog=await listStudioVoices(apiKey);
   for(const [role,name] of [['Mama','Sarah'],['Ms. Twirlwind','Alice']]){
    const v=catalog.voices?.find((v:any)=>v.name.startsWith(name+' -'));
    if(!v)return reply('Adult cast unavailable');
    ids[role]=v.id;
   }
   const {data}=await client.from('studio_productions').select('storyboard').eq('id','e04ee569-f6b8-4ec5-a28f-39ebdb382ae9').eq('revision',4).single();
   const cues=data?.storyboard.scenes.flatMap((s:any)=>s.dialogueCues||[]);
   if(cues?.length!==95)return reply('Script changed');
   const groups=Array.from(new Set(cues.map((c:any)=>c.direction.group)));
   const inputs=cues.filter((c:any)=>c.direction.group===groups[slot-5]).map((c:any)=>{
    const d=c.direction;
    const tag=d.tag==='whispers'?d.tag:({2:'giggles',12:'giggles',33:'gasps',44:'sighs',64:'laughs',90:'giggles'} as Record<number,string>)[cues.indexOf(c)+1]||d.tag;
    return {voice_id:ids[c.speaker],text:'['+tag+'] '+c.text};
   });
   if(groups.length!==17||inputs.some((v:any)=>!v.voice_id)||inputs.reduce((n:number,v:any)=>n+v.text.length,0)>800)return reply('Check script');
   body={model_id:'eleven_v3',inputs};
  }
  if((await table().insert({slot})).error)return reply('Reservation failed');
  const response=await fetch('https://api.elevenlabs.io/v1/'+(slot<=4?'text-to-voice':'text-to-dialogue/with-timestamps'),{method:'POST',headers:{...auth,'Content-Type':'application/json'},redirect:'manual',body:JSON.stringify(body)});
  const result:any=await response.json().catch(()=>null);
  if(!response.ok){
   const code=String(result?.detail?.status||'');
   return reply('ElevenLabs '+response.status+' '+(/^[a-z_]{1,60}$/.test(code)?code:'')+' · stopped');
  }
  const payload=slot<=4?{voice_id:result.voice_id}:{audio:result.audio_base64,segments:result.voice_segments,inputs:body.inputs};
  const saved=await table().update({result:payload}).eq('slot',slot).select('slot').single();
  if(saved.error)return reply('Storage error');
  if(slot>4&&(!payload.audio||!payload.segments?.length))return reply('Check recording');
  return reply('Saved '+slot);
 }catch{return reply('Unconfirmed. Check history.');}
}
