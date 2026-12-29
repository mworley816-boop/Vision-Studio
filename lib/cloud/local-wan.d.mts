export function checkWan(signal:AbortSignal):Promise<string>;
export function generateWan(text:string,seconds:number,signal:AbortSignal,progress:(text:string)=>void):Promise<Blob>;
export function wanGraph(text:string,seconds:number,seed:number):Record<string,unknown>;
export function generateStill(prompt:string,identity:string,signal:AbortSignal,progress:(text:string)=>void):Promise<Blob>;
