// Candidate comparator only; frozen wire SHA256 148db6c1f2c3cebe68d3f5c7ad72ce456780843fb003c4fed26a72de0264e510 stays unchanged.
import assert from 'node:assert/strict';

// Scripted Reading only; the real decoder/normalizer and Handler remain the oracle.
export const ambiguity=(unclear=false)=>({is_ambiguous:unclear,reasons:unclear?['subject_not_resolvable']:[],clarification_question:null});
export const entity=(entity_ref,name,quantity,unit,kind='service')=>({entity_ref,name,kind,quantity,unit,confidence:.98,attributes:{},constraints:{}});
export const persistent=ref=>({ref,source:'persistent_state',confidence:.98});
export function demand(text,{subjects=[],facts=[],type='unknown',correction=false,unclear=false,constraints={}}={}){
 return {question:text,source_quote:text,subject_refs:subjects,source_type:type,requested_facts:facts,constraints,customer_correction:correction,explicit_negations:[],ambiguity:ambiguity(unclear)};
}
export function reading(text,{operation='ADD_ITEM',intent='customer_requirement',language='en',entities=[],referents=[],facts=[],customerFacts=[],correction=false,relative=false,unclear=false,sourceType='unknown',subjects=entities.map(e=>e.entity_ref),demands=[demand(text,{subjects,facts,type:sourceType,correction,unclear})]}={}){
 assert(typeof text==='string'&&text.length>0);
 return {operation,confidence:.98,language,intent,entities,referents,customer_facts:customerFacts,requested_facts:facts,customer_correction:correction,additive:relative,explicit_negations:[],transaction_state:'none',payment_state:'none',booking_state:'none',fulfillment_state:'none',ambiguity:ambiguity(unclear),demands};
}
const nodeKind=x=>x===null?'null':Array.isArray(x)?'array':typeof x;
export function collections(value){
 assert.equal(nodeKind(value),'object');
 const out={containers:[],strings:[],numbers:[],booleans:[]};
 function visit(v,path){
  const kind=nodeKind(v);
  if(['object','array','null'].includes(kind)){
   out.containers.push({path,kind});
   if(kind!=='null')for(const [key,child] of Object.entries(v))visit(child,[...path,{key,parent_kind:kind}]);
  }else if(kind==='string')out.strings.push({path,text:v});
  else if(kind==='number'){assert(Number.isFinite(v));out.numbers.push({path,number:v});}
  else if(kind==='boolean')out.booleans.push({path,boolean:v});
  else throw Error('Unsupported V8 value kind');
 }
 for(const [key,child] of Object.entries(value))visit(child,[{key,parent_kind:'object'}]);
 return out;
}
export function encodeV8(text,frame){
 const {operation,confidence,demands,...delta}=frame;
 assert(Array.isArray(demands)&&demands.length>0,'missing demands: do not fall back to sparse v2/v5');
 for(const d of demands){assert(d.source_quote&&text.includes(d.source_quote),'unbound source_quote');assert.equal(nodeKind(d.constraints),'object');}
 for(const e of delta.entities??[]){assert(e.entity_ref&&e.name,'missing entity identity');assert(e.quantity===null||Number.isSafeInteger(e.quantity),'bad quantity');assert(e.quantity===null||e.quantity>=0||delta.additive===true,'unsigned negative quantity');}
 return {context_encoding:'semantic_demands_v8',operation,confidence,demands:demands.map(d=>({...d,constraints:collections(d.constraints)})),...collections(delta)};
}
export function assertCanonical(actual,expected){
 assert(actual,'actual canonical decoder rejected Reading');
 for(const k of ['language','intent','additive','customer_correction'])assert.equal(actual[k],expected[k],k);
 assert.equal(actual.operation,expected.ambiguity.is_ambiguous?'NO_STATE_CHANGE':expected.operation);
 assert.deepEqual(actual.demands.map(d=>({source_quote:d.source_quote,subject_refs:d.subject_refs,requested_facts:d.requested_facts,source_type:d.source_type,customer_correction:d.customer_correction,constraints:d.constraints,ambiguous:d.ambiguity.is_ambiguous})),expected.demands.map(d=>({source_quote:d.source_quote.normalize("NFKC").replace(/\s+/gu," ").trim(),subject_refs:d.subject_refs,requested_facts:d.requested_facts,source_type:d.source_type,customer_correction:d.customer_correction,constraints:d.constraints,ambiguous:d.ambiguity.is_ambiguous})));
 assert.deepEqual(actual.entities.map(e=>[e.entity_ref,e.name,e.quantity,e.unit]),expected.entities.map(e=>[e.entity_ref,e.name,e.quantity,e.unit]));
 assert.deepEqual(actual.referents.map(r=>[r.ref,r.source]),expected.referents.map(r=>[r.ref,r.source]));
 assert.deepEqual(actual.customer_facts,expected.customer_facts);
}
