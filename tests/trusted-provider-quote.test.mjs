import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectTrustedProviderQuote as check} from '../lib/cloud/trusted-provider-quote.mjs';
const providerId='runway',modelId='gen-4-5',nowMs=1500;
const trustedCatalog={runway:{'gen-4-5':{verified:true,sourceUrl:'https://dev.runwayml.com/pricing',verifiedAtMs:1000,validUntilMs:2000,estimatedCostCents:450,currency:'USD',billingUnit:'second',capabilities:['video']}}};
const quote={providerId,modelId,estimatedCostCents:450,currency:'USD',expiresAtMs:2000};
const args={providerId,modelId,nowMs,requestedMaxCents:500,quote,trustedCatalog};
test('trusted in-budget quote is planning-only',()=>{const r=check(args);assert.equal(r.status,'quote_checked_only');assert.equal(r.providerCalled,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.jobCreated,false)});
test('rejects a trusted record whose source host belongs to another provider',()=>{
 const r=check({...args,trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],sourceUrl:'https://fal.ai/pricing'}}}});
 assert.equal(r.status,'blocked');assert.equal(r.paymentAuthorized,false);
});
test('rejects a lookalike official hostname',()=>{
 const r=check({...args,trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],sourceUrl:'https://dev.runwayml.com.attacker.example/pricing'}}}});
 assert.equal(r.status,'blocked');
});
for(const [name,changes] of [
 ['no trusted catalog',{trustedCatalog:null}],
 ['unknown model',{modelId:'other'}],
 ['client verified flag cannot substitute for trusted evidence',{trustedCatalog:{},quote:{...quote,verified:true}}],
 ['expired source',{nowMs:2000}],
 ['mismatched quote',{quote:{...quote,estimatedCostCents:100}}],
 ['over budget',{requestedMaxCents:400}],
 ['unverified source',{trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],verified:false}}}}],
 ['missing source URL',{trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],sourceUrl:''}}}}],
 ['non-USD trusted quote',{trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],currency:'EUR'}}}}],\n ['wrong billing unit',{trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],billingUnit:'minute'}}}}],\n ['missing video capability',{trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],capabilities:['audio']}}}}],\n ['unsupported capability',{trustedCatalog:{runway:{'gen-4-5':{...trustedCatalog.runway['gen-4-5'],capabilities:['video','unknown']}}}}],\n ['invalid provider identifier',{providerId:'../runway'}],\n ['invalid model identifier',{modelId:'../model'}],
])test('fails closed: '+name,()=>{const r=check({...args,...changes});assert.equal(r.status,'blocked');assert.equal(r.paymentAuthorized,false);assert.equal(r.providerCalled,false);assert.equal(r.jobCreated,false)});
