type Input={title:string;kind:'music'|'episode';budgetCapCents:number;totalSeconds:number;clips:{clipIndex:number;description:string;referenceAssetId:string|null;durationSeconds:number}[];generationEnabled:false;providerCalled:false;jobCreated:false;paymentAuthorized:false};
export type RehearsalClip={clipIndex:number;description:string;referenceAssetId:string|null;durationSeconds:number;startSeconds:number;endSeconds:number};
export type RehearsalPlan={title:string;kind:'music'|'episode';mode:'auto'|'approval';budgetCapCents:number;totalSeconds:number;clips:RehearsalClip[];approved:number[];generationEnabled:false;providerCalled:false;jobCreated:false;paymentAuthorized:false;costCents:0};
export function createRehearsalPlan(input:Input,mode:'auto'|'approval'):RehearsalPlan;
export function approveRehearsalClip(plan:RehearsalPlan,index:number,approved:boolean):RehearsalPlan;
export function assertRehearsalReady(plan:RehearsalPlan):RehearsalPlan;
export function rehearsalClipAt(plan:RehearsalPlan,seconds:number):RehearsalClip|null;
