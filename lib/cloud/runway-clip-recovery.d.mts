type Asset={id:string;media_type:string};
type Context={projectId:string;productionId:string;revision:number;scenes:{id:string;description:string;duration:number}[];maximumClipSeconds?:number;assets?:Asset[]};
type Slot={clipIndex:number;sceneId:string;sceneOffsetSeconds:number;durationSeconds:number;status:'pending';assetId:null};
type Job={id:string;updatedAt:string|null;actualChargeCents:number;clipBinding:string|null};
export function prepareRunwayClipRecovery(context:Context,history:unknown):{template:unknown;slots:Slot[];jobs:Job[]};
export function recoverRunwayClipTimeline(options:{context:Context;history:unknown;assignments:Record<number,string>;importJob:(jobId:string)=>Promise<unknown>;onProgress?:(done:number,total:number)=>void;isCancelled?:()=>boolean;verifySnapshot?:()=>Promise<void>}):Promise<{entries:{id:string;seconds:number}[];totalSeconds:number;imported:Asset[];manifest:unknown;generationEnabled:false;providerCalled:boolean;jobCreated:false;paymentAuthorized:false}>;
