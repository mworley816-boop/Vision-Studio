/** Server-side request formatter only. Image URI must originate from trusted private asset resolution.
 * Contract: https://docs.dev.runwayml.com/api/ and /assets/inputs/
 * No HTTP transport, credentials, or spending authorization.
 */
export function buildRunwayLiteRequest(clip,imageUri){
 if(!clip||!['480p','720p'].includes(clip.resolution)||!Number.isInteger(clip.durationSeconds)||clip.durationSeconds<1||clip.durationSeconds>15)throw Error('Unsupported clip settings');
 if(typeof clip.prompt!=='string'||!clip.prompt.trim()||clip.prompt.length>1000)throw Error('Prompt must contain 1–1000 characters');
 if(typeof imageUri!=='string'||imageUri.length>2048)throw Error('Trusted image URL required');
 let url;try{url=new URL(imageUri)}catch{throw Error('Invalid image URL')}
 if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('Secure image URL required');
 return {method:'POST',url:'https://api.dev.runwayml.com/v1/image_to_video',headers:{'X-Runway-Version':'2024-11-06','Content-Type':'application/json'},body:{model:'grok_imagine_1_5_lite',promptImage:[{uri:imageUri,position:'first'}],promptText:clip.prompt.trim(),ratio:'auto_'+clip.resolution,duration:clip.durationSeconds},generationEnabled:false};
}
