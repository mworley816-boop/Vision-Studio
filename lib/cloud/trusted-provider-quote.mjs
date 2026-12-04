import {inspectProviderQuote} from './provider-quote-check.mjs';
import {isOfficialProviderPricingSource} from './provider-catalog-validation.mjs';

const PROVIDER_ID=/^[-a-z0-9_]{2,64}$/;
const MODEL_ID=/^[-a-z0-9_.]{2,100}$/;

/**
 * Validate a quote against a server-controlled, independently reviewed catalog.
 * The "verified" flag alone is never sufficient: source, billing unit,
 * capability, timestamps, currency, and estimate must all be valid.
 * Planning only: no network calls, provider jobs, or payment authorization.
 */
export function inspectTrustedProviderQuote({providerId,modelId,quote,requestedMaxCents,nowMs,trustedCatalog}={}){
 const block=(reason)=>Object.freeze({status:'blocked',reason,providerCalled:false,jobCreated:false,paymentAuthorized:false,generationEnabled:false});
 if(typeof providerId!=='string'||!PROVIDER_ID.test(providerId)||typeof modelId!=='string'||!MODEL_ID.test(modelId))return block('Invalid provider or model identifier');
 if(!trustedCatalog||typeof trustedCatalog!=='object'||Array.isArray(trustedCatalog))return block('Trusted provider catalog is not configured');
 const entry=Object.hasOwn(trustedCatalog,providerId)?trustedCatalog[providerId]:null;
 if(!entry||typeof entry!=='object'||Array.isArray(entry)||!Object.hasOwn(entry,modelId))return block('Provider and model not verified in trusted catalog');
 const trusted=entry[modelId];
 if(!trusted||typeof trusted!=='object'||Array.isArray(trusted)||trusted.verified!==true||!isOfficialProviderPricingSource(providerId,trusted.sourceUrl)||!Number.isSafeInteger(trusted.verifiedAtMs)||trusted.verifiedAtMs<=0)return block('Provider pricing source has not been verified');
 if(!Number.isSafeInteger(nowMs)||nowMs<trusted.verifiedAtMs)return block('Current time is invalid');
 if(!Number.isSafeInteger(trusted.validUntilMs)||trusted.validUntilMs<=trusted.verifiedAtMs||nowMs>=trusted.validUntilMs)return block('Provider pricing evidence is stale');
 if(trusted.currency!=='USD'||trusted.billingUnit!=='second'||!Array.isArray(trusted.capabilities)||!trusted.capabilities.includes('video')||trusted.capabilities.some(c=>!['video','image','audio'].includes(c)))return block('Trusted USD per-second video pricing metadata missing');
 if(!Number.isSafeInteger(trusted.estimatedCostCents)||trusted.estimatedCostCents<1)return block('Trusted USD estimate missing');
 if(!quote||quote.providerId!==providerId||quote.modelId!==modelId||quote.estimatedCostCents!==trusted.estimatedCostCents||quote.currency!==trusted.currency||quote.expiresAtMs!==trusted.validUntilMs)return block('Quote does not match trusted provider pricing');
 return inspectProviderQuote({providerId,modelId,requestedMaxCents,generationEnabled:false,quote:{verified:true,providerId,modelId,estimatedCostCents:trusted.estimatedCostCents,currency:'USD',checkedAtMs:trusted.verifiedAtMs,currentTimeMs:nowMs,expiresAtMs:trusted.validUntilMs}});
}
