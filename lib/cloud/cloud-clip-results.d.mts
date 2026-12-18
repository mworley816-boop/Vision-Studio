type Context={projectId:string;productionId:string;revision:number;scenes:{id:string;description:string;duration:number}[];maximumClipSeconds?:number;assets?:{id:string;media_type:string}[]};
export function createCloudClipResultsTemplate(context:Context):unknown;
export function buildCloudClipResultTimeline(document:unknown,context:Context):{entries:{id:string;seconds:number}[];totalSeconds:number;checksumVerified:false;generationEnabled:false;providerCalled:false;paymentAuthorized:false};
