type Context={projectId:string;productionId:string;revision:number;scenes:{id:string;description:string;duration:number}[];maximumClipSeconds?:number;assets?:{id:string;media_type:string}[]};
type Clip={clipIndex:number;sceneId:string;sceneOffsetSeconds:number;durationSeconds:number;idempotencyKey:string};
export function extractRunwayClipBinding(value:unknown):string|null;
export function buildRunwayClipJobPlan(context:Context):Promise<{format:'vision-runway-clip-job-plan-v1';projectId:string;productionId:string;revision:number;maximumClipSeconds:number;storyboardDigest:string;clips:Clip[];generationEnabled:false;providerCalled:false;jobCreated:false;paymentAuthorized:false}>;
export function verifyRunwayClipJobBinding(context:Context,clipIndex:number,key:unknown):Promise<boolean>;
export function matchRunwayClipJobs(context:Context,jobs:{id:string;clipBinding:string|null}[]):Promise<{assignments:Record<number,string>;slotKeys:Record<number,string>;linkedCount:number;conflicts:number;stale:number}>;
