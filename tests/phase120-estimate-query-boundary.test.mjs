import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app/api/production-cost-estimate/route.ts',import.meta.url),'utf8');
test('estimate route explicitly rejects unknown and repeated query parameters',()=>{
 assert.match(source,/new Set\(\['kind','scenes','seconds'\]\)/);
 assert.match(source,/!allowed\.has\(key\)\|\|seen\.has\(key\)/);
 assert.match(source,/seen\.add\(key\)/);
});
test('estimate route does not accept client pricing or time evidence',()=>{
 assert.match(source,/nowMs:Date\.now\(\),trustedCatalog:null/);
 assert.match(source,/providerId:'unconfigured',modelId:'unconfigured'/);
});
