/** Read-only private image verification. No signed URLs or provider requests. */
export async function readVerifiedPrivateStartingImage(client,asset){
 const {data,error}=await client.storage.from('vision-private').download(asset.storage_path);
 if(error||!data||!Number.isSafeInteger(data.size)||data.size<12||data.size>10*1024*1024)throw Error('Starting image unavailable or exceeds 10 MB');
 const b=new Uint8Array(await data.slice(0,12).arrayBuffer());
 const png=b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10;
 const jpeg=b[0]===255&&b[1]===216&&b[2]===255;
 const webp=String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 if(!((asset.media_type==='image/png'&&png)||(asset.media_type==='image/jpeg'&&jpeg)||(asset.media_type==='image/webp'&&webp)))throw Error('Starting image signature mismatch');
 return data;
}
export async function verifyPrivateStartingImages(client,assets){
 if(!Array.isArray(assets)||assets.length<1||assets.length>100)throw Error('Invalid image set');
 for(const asset of assets)await readVerifiedPrivateStartingImage(client,asset);
 return true;
}
