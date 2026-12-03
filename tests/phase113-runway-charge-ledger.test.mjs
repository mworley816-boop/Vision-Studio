import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectRunwayChargeLedger} from '../lib/cloud/runway-charge-ledger.mjs';

test('flags actual charges above the reservation for manual review',()=>{
 const result=inspectRunwayChargeLedger({maxChargeCents:500,actualChargeCents:501});
 assert.equal(result.status,'over_reservation');
 assert.equal(result.anomaly,true);
});

test('flags actual charges without a reservation',()=>{
 const result=inspectRunwayChargeLedger({maxChargeCents:null,actualChargeCents:100});
 assert.equal(result.status,'missing_reservation');
 assert.equal(result.anomaly,true);
});

test('rejects negative, fractional, and unsafe amount values',()=>{
 for(const amounts of [{maxChargeCents:-1,actualChargeCents:null},{maxChargeCents:10.5,actualChargeCents:1},{maxChargeCents:Number.MAX_SAFE_INTEGER+1,actualChargeCents:null}]){
  assert.equal(inspectRunwayChargeLedger(amounts).status,'invalid_amount');
 }
});

test('recognizes within-reservation, pending, and empty ledger states',()=>{
 assert.equal(inspectRunwayChargeLedger({maxChargeCents:500,actualChargeCents:450}).status,'within_reservation');
 assert.equal(inspectRunwayChargeLedger({maxChargeCents:500,actualChargeCents:null}).status,'reservation_only');
 assert.equal(inspectRunwayChargeLedger({maxChargeCents:null,actualChargeCents:null}).status,'no_charge_data');
});

test('propagates malformed database amount markers into a visible anomaly',()=>{
 const result=inspectRunwayChargeLedger({maxChargeCents:500,actualChargeCents:null,invalidAmount:true});
 assert.equal(result.status,'invalid_amount');
 assert.equal(result.anomaly,true);
});
