export async function listStudioVoices(secret, send = fetch) {
  if (typeof secret !== 'string' || !secret.trim()) return {error:'ElevenLabs secret missing on this deployment.'};
  try {
    const response = await send('https://api.elevenlabs.io/v2/voices?page_size=30', {
      method:'GET', headers:{'xi-api-key':secret.trim()}, redirect:'error',
      signal:AbortSignal.timeout(9000), cache:'no-store'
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
          .map(v=>({name:v.name,id:v.voice_id})), more:data.has_more===true
      };
    }
  } catch (err) { return {error:err instanceof Error && err.name==='TimeoutError'?'Voice catalog timed out.':'Voice service request failed.'}; }
  return {error:'Voice catalog unavailable. Try again later.'};
}
