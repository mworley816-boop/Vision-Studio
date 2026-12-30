export function importSettledRunwayVideo(client:any,args:{productionId:string;jobId:string;env?:{RUNWAYML_API_SECRET?:string;RUNWAY_OUTPUT_HOSTS?:string};fetchImpl?:typeof fetch;timeoutMs?:number}):Promise<{productionId:string;jobId:string;assetId:string;mediaType:'video/mp4';bytes:number;reused:boolean;sha256:string;archiveVerified:boolean;providerCalled:boolean;generationEnabled:false;jobCreated:false;paymentAuthorized:false;sceneAssignmentVerified:false}>;

export function fetchCompletedVideo(taskId:string,options:{env:unknown;fetchImpl:typeof fetch;timeoutMs:number}):Promise<Uint8Array>;
