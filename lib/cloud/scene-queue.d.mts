export type Shot={prompt:string;seconds:number;line:string;voice:string;video?:Blob;audio?:Blob;approved?:boolean};
export function planShots(kind:string,idea:string,clips?:{description:string;durationSeconds:number}[]):Shot[];
export function nextShot(shots:Shot[],review:boolean):{action:'generate'|'review'|'assemble';index:number};
