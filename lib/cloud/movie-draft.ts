import type {Shot} from './scene-queue.mjs';

export type MovieDraft={
 shots:Shot[]; kind:'episode'|'music'; engine:string; review:boolean; identity:string;
 image?:File; photos:Record<number,File>; music?:File; output?:Blob;
};

let opening:Promise<IDBDatabase>|undefined;
function database(){
 return opening??=new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('vision-local-movies',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>resolve(request.result);
 });
}

// A single structured clone keeps the blobs and approval state at the same revision.
export async function movieDraft(key:string,value?:MovieDraft|null){
 const db=await database();
 return new Promise<MovieDraft|undefined>((resolve,reject)=>{
  const tx=db.transaction('drafts',value===undefined?'readonly':'readwrite');
  const store=tx.objectStore('drafts');
  const read=value===undefined?store.get(key):undefined;
  if(value===null)store.delete(key);
  else if(value)store.put(value,key);
  tx.oncomplete=()=>resolve(read?.result);
  tx.onabort=()=>reject(tx.error);
 });
}
