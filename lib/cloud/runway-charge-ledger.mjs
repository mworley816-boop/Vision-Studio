/**
 * Read-only validation of stored charge amounts. Never changes reservations or charges.
 * @param {{maxChargeCents?: number|null, actualChargeCents?: number|null, invalidAmount?: boolean}} amounts
 */
export function inspectRunwayChargeLedger({maxChargeCents,actualChargeCents,invalidAmount=false}={}) {
 const valid=(value)=>value===null||value===undefined||(Number.isSafeInteger(value)&&value>=0);
 if(invalidAmount||!valid(maxChargeCents)||!valid(actualChargeCents))return {status:'invalid_amount',message:'Charge data invalid · manual review required',anomaly:true};
 if(actualChargeCents!==null&&actualChargeCents!==undefined&&(maxChargeCents===null||maxChargeCents===undefined))return {status:'missing_reservation',message:'Actual charge has no recorded maximum reservation · manual review required',anomaly:true};
 if(actualChargeCents!==null&&actualChargeCents!==undefined&&actualChargeCents>maxChargeCents)return {status:'over_reservation',message:'Actual charge exceeds the recorded maximum reservation · manual review required',anomaly:true};
 if(actualChargeCents!==null&&actualChargeCents!==undefined)return {status:'within_reservation',message:'Actual charge is within the recorded reservation',anomaly:false};
 if(maxChargeCents!==null&&maxChargeCents!==undefined)return {status:'reservation_only',message:'Reservation recorded · actual charge not yet recorded',anomaly:false};
 return {status:'no_charge_data',message:'No charge amounts recorded',anomaly:false};
}
