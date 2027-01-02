export async function listStudioVoices(secret, send = fetch) {
  if (typeof secret !== 'string' || !secret.trim()) return {error:'ElevenLabs secret missing on this deployment.'};
  if (/[^\x21-\x7e]/ .test(secret.trim())) return {error:'Check the secret for spaces or non-ASCII characters.'};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),9000);
  try {
    const response = await send('https://api.elevenlabs.io/v2/voices?page_size=30', {
      method:'GET', headers:{'xi-api-key':secret.trim()}, redirect:'manual',
      signal:controller.signal
    });
    if ([401,403].includes(response.status)) {
      const detail = (await response.json().catch(()=>null))?.detail;
      return {error:detail?.status==='missing_permissions'
        ? 'Enable Voices Read on the restricted ElevenLabs key.'
        : 'ElevenLabs denied access. Check the key and Voices Read permission.'};
    }
    if (!response.ok) return {error:'ElevenLabs returned HTTP '+response.status+'. Check voice catalog access.'};
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data.voices)) return {
        voices:data.voices.filter(v=>typeof v?.name==='string' && typeof v.voice_id==='string')
          .map(v=>({name:v.name,id:v.voice_id,...previewFields(v.preview_url)})), more:data.has_more===true
      };
    }
  } catch (err) { return {error:controller.signal.aborted?'Voice catalog timed out.':'Voice service request failed.'}; }
  finally { clearTimeout(timer); }
  return {error:'Voice catalog unavailable. Try again later.'};
}

function previewFields(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        ['storage.googleapis.com','cdn.elevenlabs.io','elevenlabs.io','api.elevenlabs.io'].includes(url.hostname)
        && url.pathname.endsWith('.mp3')) return {preview:url.href};
  } catch { /* A voice can have no preview. */ }
  return {};
}

// Server-only adapter. No public route or default transport for billable requests.
export async function renderAudition({secret,inputs,reserve,send}) {
  if (!secret || typeof reserve!=='function' || typeof send!=='function' ||
      !Array.isArray(inputs) || inputs.length!==6 ||
      inputs.some(i=>!i || !/^[a-zA-Z0-9]{20}$/.test(i.voice_id) ||
        typeof i.text!=='string'||!i.text.trim()||i.text.length>100) ||
      new Set(inputs.map(i=>i.voice_id)).size!==6) throw Error('Invalid audition');
  const body=JSON.stringify({model_id:'eleven_v3',inputs:inputs.map(({voice_id,text})=>({voice_id,text}))});
  if(await reserve(body)!==true) throw Error('Approval and budget reservation required');
  const response=await send('https://api.elevenlabs.io/v1/text-to-dialogue',{
    method:'POST',redirect:'manual',headers:{'xi-api-key':secret,'Content-Type':'application/json'},body
  });
  if(!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) throw Error('Check provider history before retrying');
  return response.arrayBuffer();
}

// Read-only. Never expose invoices, account identifiers or raw provider responses.
export async function auditionBalance(secret,send=fetch){
  if(typeof secret!=='string'||!secret.trim()) return 'No API key available.';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),9000);
  try{
    const response=await send('https://api.elevenlabs.io/v1/user/subscription',{
      method:'GET',headers:{'xi-api-key':secret.trim()},redirect:'manual',signal:controller.signal
    });
    if([401,403].includes(response.status)) return 'Subscription access denied. Check the included balance and overages in ElevenLabs.';
    if(response.ok){
      const s=await response.json();
      if(Number.isSafeInteger(s.character_limit)&&Number.isSafeInteger(s.character_count)&&s.character_count>=0&&s.character_limit>=0){
        const remaining=Math.max(0,s.character_limit-s.character_count);
        const over=s.can_extend_character_limit;
        return remaining+' included credits remaining · '+(over===false?'Limit cannot be extended':over===true?'Limit can be extended':'Extension status unknown');
      }
    }
  }catch{}
  finally {clearTimeout(timer);}
  return 'Credit balance unavailable.';
}
