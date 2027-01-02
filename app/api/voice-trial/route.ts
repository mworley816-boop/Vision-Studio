import {designs,designRequest} from "../../../lib/cloud/voice-design.mjs";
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
  const {role,action}=await request.json();
  const i=designs.findIndex(d=>d.role===role);
  if(i<0)return reply('Invalid character');
  const table=()=>client.from('bb02_voice_trials');
  const prior=await table().select('previews,selected_option').eq('role',role).maybeSingle();
  if(prior.error)return reply('Private storage unavailable');
  if(prior.data)return reply(prior.data.previews?'Saved previews':'Already requested. Check history.',(prior.data.previews||[]).map((clip:any,index:number)=>({...clip,selected:index+1===prior.data?.selected_option})));
  if(action!=='audition')return reply('No saved previews');
  const {env}=await getCloudflareContext({async:true});
  const secret=String((env as Record<string,unknown>).ELEVENLABS_API_KEY||'').trim();
  if(!secret)return reply('Key unavailable');
  const auth={'xi-api-key':secret};
  const check=await fetch('https://api.elevenlabs.io/v1/user/subscription',{headers:auth,redirect:'manual'});
  if(!check.ok)return reply('Balance check unavailable');
  const b:any=await check.json();
  if(b.can_extend_character_limit!==false||b.character_limit!==40000||!Number.isSafeInteger(b.character_count)||b.character_count<0||b.character_count>1500)
    return reply('Stopped by the included credit check');
  const body=designRequest(role,0);
  if((await table().insert({role})).error)return reply('No request sent. Check reservation.');
  const res=await fetch('https://api.elevenlabs.io/v1/text-to-voice/design',{
    method:'POST',headers:{...auth,'Content-Type':'application/json'},redirect:'manual',body:JSON.stringify(body)
  });
  if(!res.ok){
    const error:any=await res.json().catch(()=>null);
    const reason=String(error?.detail?.status||'');
    return reply('Provider returned '+res.status+' '+(/^[a-z_]{1,55}$/.test(reason)?reason:'')+' · No retry');
  }
  const result:any=await res.json();
  const clips=result.previews.slice(0,3).map((p:any)=>({id:p.generated_voice_id,audio:p.audio_base_64}));
  if(!clips.length||clips.some((p:any)=>typeof p.audio!=='string'||!p.audio)) return reply('Missing samples. Check history.');
  const saved=await table().update({previews:clips}).eq('role',role).select('role').single();
  return reply(saved.error?'Download now. Storage failed.':'Saved previews',clips);
 }catch{return reply('Unable to confirm result. Check history.');}
}
