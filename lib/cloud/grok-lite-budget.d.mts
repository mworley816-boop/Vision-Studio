export interface GrokLiteBudgetInput {
 kind: string;
 scenes: ReadonlyArray<{duration: number}>;
 resolution?: string;
 retries?: number;
 extrasCents?: number;
 spentCents?: number;
 reservedCents?: number;
}
interface PreviewSafety {
 generationEnabled: false;
 providerCalled: false;
 jobCreated: false;
 paymentAuthorized: false;
 requiresFreshPricingVerification: true;
}
export type GrokLiteBudgetResult = PreviewSafety & (
 {status: 'blocked'; reason: string} |
 {status: 'reference_only'; model: string; resolution: string; clips: number; attempts: number; generatedSeconds: number; videoCents: number; estimatedCents: number; withinCap: boolean; remainingCents: number}
);
export function previewGrokLiteBudget(input?: GrokLiteBudgetInput): GrokLiteBudgetResult;
