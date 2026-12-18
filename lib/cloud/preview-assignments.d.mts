export function restoreCloudPreviewAssignments(storyboard:unknown,revision:number,assets:{id:string;media_type:string}[]):Record<string,string>|null;
export function saveCloudPreviewAssignments(client:any,args:{projectId:string;productionId:string;revision:number;assignments:Record<string,string>|null}):Promise<{revision:number}>;
