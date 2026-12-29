export type Cue={speaker:string;text:string;voice:string;speed:number;offset:number;seconds:number;audio?:Blob};
export type Shot={prompt:string;look?:string;referenceAssetId?:string|null;cues?:Cue[];seconds:number;line:string;voice:string;still?:Blob;video?:Blob;audio?:Blob;approved?:boolean};
export function planShots(kind:string,idea:string,clips?:{description:string;durationSeconds:number}[]):Shot[];
export function nextShot(shots:Shot[],review:boolean):{action:'generate'|'review'|'assemble';index:number};
export function castDialogue(shots:Shot[],cast:ReadonlyArray<{label:string;voiceId:string}>):Shot[];
