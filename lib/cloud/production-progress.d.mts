import type {ProductionSession} from './production-session.mjs';
export type ProductionProgress={spent:number;held:number;remaining:number;clips:string[];next:number;state:'reconcile'|'waiting'|'archive_required'|'verify_outputs'|'budget_exhausted'|'review_storyboard'|'production_permission'|'clip_approval'};
export function readProductionProgress(client:unknown,session:ProductionSession):Promise<ProductionProgress>;
